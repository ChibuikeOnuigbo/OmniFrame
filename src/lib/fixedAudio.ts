import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from 'mediabunny'
import { aacDecoderOffset } from './aacTiming'
import type { FrameRange } from './frameSequence'
import type { Clip, MediaAsset, Track } from '../types'

export const audioRate = 48000
// 180 AAC packets or 192 20-ms Opus packets. Only the last block is short.
const blockSamples = 180 * 1024

interface Part {
  asset: MediaAsset
  clip: Clip
  start: number
  end: number
  origin: number
}

interface Span {
  buffer: AudioBuffer
  time: number
  begin: number
  stop: number
}

function audioParts({ state, recordFrom, recordTo }: FrameRange) {
  const parts: Part[] = []
  function collect(tracks: Track[], clips: Clip[], offset: number, from: number, to: number, depth: number) {
    if (depth > 16) throw new Error('Too many nested sequences. Choose Video for live export.')
    for (const track of tracks) {
      if (track.muted || (track.type === 'video' && track.hidden)) continue
      for (const clip of clips) {
        if (clip.trackId !== track.id || clip.hidden) continue
        const start = Math.max(from, offset + clip.start)
        const end = Math.min(to, offset + clip.start + clip.duration)
        if (start >= end) continue
        const origin = offset + clip.start - clip.inPoint
        if (clip.kind === 'compound') {
          if (clip.speedCurve && clip.speedCurve !== 'linear') {
            throw new Error('For retimed compounds, choose Video for live export.')
          }
          const sequence = state.sequences.find(s => s.id === clip.sourceSequenceId)
          collect(sequence?.tracks ?? clip.originalChildTracks ?? [], sequence?.clips ?? clip.originalChildClips ?? [],
            origin, start, end, depth + 1)
          continue
        }
        const asset = state.assets.find(a => a.id === clip.assetId)
        if (asset && asset.kind !== 'image' && clip.volume) parts.push({ asset, clip, start, end, origin })
      }
    }
  }
  collect(state.tracks, state.clips, 0, recordFrom, recordTo, 0)
  return parts.sort((a, b) => a.start - b.start)
}

// Keep one decoder cursor per active clip. Restarting at every block would
// consume AAC preroll again and could split a packet across two seeks.
export async function* mixAudio(range: FrameRange, signal?: AbortSignal) {
  const { recordFrom, recordTo, check } = range
  const parts = audioParts(range)
  const offsets = new Map<string, number>()
  async function* decode({ asset, clip, start, end, origin }: Part): AsyncGenerator<Span, void> {
    check()
    const response = await fetch(asset.url, { signal })
    if (!response.ok) throw new Error('Cannot read ' + asset.name)
    const input = new Input({ source: new BlobSource(await response.blob()), formats: ALL_FORMATS })
    try {
      check()
      const track = await input.getPrimaryAudioTrack()
      if (!track) return
      if (clip.speedCurve && clip.speedCurve !== 'linear') {
        throw new Error('Mute retimed audio or choose Video for live export.')
      }
      if (!await track.canDecode()) throw new Error('Cannot decode audio in ' + asset.name + '. Choose Video for live export.')
      let correction = offsets.get(asset.id)
      if (correction === undefined) {
        correction = await aacDecoderOffset(track)
        offsets.set(asset.id, correction)
      }
      // Negative timestamps belong to decoder priming, before presentation.
      origin += correction - Math.max(0, await input.getFirstTimestamp())
      check()
      const sink = new AudioBufferSink(track)
      for await (const { buffer, timestamp } of sink.buffers(start - origin, end - origin)) {
        check()
        const time = origin + timestamp
        const begin = Math.max(start, time)
        const stop = Math.min(end, time + buffer.duration)
        if (stop > begin) yield { buffer, time, begin, stop }
      }
    } finally {
      input.dispose()
    }
  }

  const active = new Set<{
    source: AsyncGenerator<Span, void>
    next: IteratorResult<Span, void>
    volume: number
    end: number
  }>()
  let index = 0
  async function openNext() {
    const part = parts[index++]
    const source = decode(part)
    const next = await source.next()
    if (!next.done) active.add({ source, next, volume: part.clip.volume, end: part.end })
  }

  try {
    // Probe only up to the first playable sample. A completely silent project
    // omits the track and encoder. A later first clip needs leading silence.
    while (!active.size && index < parts.length) await openNext()
    if (!active.size) return
    const samples = Math.ceil((recordTo - recordFrom) * audioRate - 1e-8)
    for (let first = 0; first < samples; first += blockSamples) {
      check()
      const length = Math.min(blockSamples, samples - first)
      const from = recordFrom + first / audioRate
      const to = recordFrom + (first + length) / audioRate
      while (index < parts.length && parts[index].start < to) await openNext()
      let context: OfflineAudioContext | undefined
      let bytes = 0
      for (const part of active) {
        let block: AudioBuffer | undefined
        let base = 0, start = 0
        const end = Math.min(part.end, to)
        while (!part.next.done && part.next.value.begin < to) {
          const { buffer, time, begin, stop } = part.next.value
          const { sampleRate, numberOfChannels } = buffer
          // Web Audio rounds the boundaries of separate source nodes. At
          // 32 or 44.1 kHz this can drop one sample at a packet boundary.
          // Join on the source sample clock, then resample once per block.
          if (!block) {
            start = Math.max(from, begin)
            base = time + Math.floor((start - time) * sampleRate) / sampleRate
            const frames = Math.ceil((end - base) * sampleRate) + 1
            bytes += frames * numberOfChannels * 4
            if (bytes > 96 * 1024 * 1024) throw new Error('Too many overlapping audio tracks. Mute some tracks or use live export.')
            block = new AudioBuffer({ length: frames, numberOfChannels, sampleRate })
          } else if (block.sampleRate !== sampleRate || block.numberOfChannels !== numberOfChannels) {
            throw new Error('Audio format changed within a clip. Choose Video for live export.')
          }
          const offset = Math.round((time - base) * sampleRate)
          for (let channel = 0; channel < numberOfChannels; channel++) {
            const samples = buffer.getChannelData(channel).subarray(Math.max(0, -offset))
            block.copyToChannel(samples, channel, Math.max(0, offset))
          }
          // Preserve any unconsumed part of the same decoded packet.
          if (stop > to) break
          part.next = await part.source.next()
        }
        if (block) {
          context ??= new OfflineAudioContext(2, length, audioRate)
          const gain = context.createGain()
          gain.gain.value = part.volume
          gain.connect(context.destination)
          const node = context.createBufferSource()
          node.buffer = block
          node.connect(gain)
          node.start(start - from, Math.max(0, start - base), end - start)
        }
        if (part.next.done) active.delete(part)
      }
      check()
      const buffer = context ? await context.startRendering()
        : new AudioBuffer({ numberOfChannels: 2, length, sampleRate: audioRate })
      check()
      yield { buffer, end: (first + length) / audioRate, last: first + length === samples }
    }
  } finally {
    await Promise.allSettled([...active].map(part => part.source.return()))
  }
}
