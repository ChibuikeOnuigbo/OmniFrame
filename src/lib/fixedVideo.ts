import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSource,
  Input, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from 'mediabunny'
import { renderProgramFrames, type FrameRange } from './frameSequence'
import { aacDecoderOffset } from './aacTiming'
import type { ExportOptions } from './export'
import type { Clip, Track } from '../types'

const rate = 48000
const maxBytes = 192 * 1024 * 1024

// Decode just the contributing ranges. The offline clock keeps audio independent
// of decoder stalls, encoder speed, the live audio bus and the machine's speakers.
async function mixAudio({ state, recordFrom, recordTo, check }: FrameRange, signal?: AbortSignal) {
  const context = new OfflineAudioContext(2, Math.ceil((recordTo - recordFrom) * rate), rate)
  const decoderOffsets = new Map<string, number>()
  let decodedBytes = 0
  const mix = async (tracks: Track[], clips: Clip[], offset: number, from: number, to: number, depth: number) => {
    if (depth > 16) throw new Error('Too many nested sequences. Choose Video for live export.')
    for (const track of tracks) {
      if (track.muted || (track.type === 'video' && track.hidden)) continue
      for (const clip of clips) {
        if (clip.trackId !== track.id || clip.hidden) continue
        const start = Math.max(from, offset + clip.start)
        const end = Math.min(to, offset + clip.start + clip.duration)
        if (start >= end) continue
        const sourceOrigin = offset + clip.start - clip.inPoint
        const ramp = clip.speedCurve && clip.speedCurve !== 'linear'
        if (clip.kind === 'compound') {
          if (ramp) throw new Error('For retimed compounds, choose Video for live export.')
          const sequence = state.sequences.find(s => s.id === clip.sourceSequenceId)
          await mix(sequence?.tracks ?? clip.originalChildTracks ?? [], sequence?.clips ?? clip.originalChildClips ?? [],
            sourceOrigin, start, end, depth + 1)
          continue
        }
        const asset = state.assets.find(a => a.id === clip.assetId)
        if (!asset || asset.kind === 'image' || !clip.volume) continue
        check()
        const response = await fetch(asset.url, { signal })
        if (!response.ok) throw new Error('Cannot read ' + asset.name)
        const input = new Input({source: new BlobSource(await response.blob()), formats: ALL_FORMATS})
        try {
          const track = await input.getPrimaryAudioTrack()
          if (!track) continue
          if (ramp) throw new Error('Mute retimed audio or choose Video for live export.')
          if (!await track.canDecode()) throw new Error('Cannot decode audio in ' + asset.name + '. Choose Video for live export.')
          const gain = context.createGain()
          gain.gain.value = clip.volume
          gain.connect(context.destination)
          const sink = new AudioBufferSink(track)
          // Negative packet timestamps carry decoder priming, before the
          // presentation clock starts. Including them delays the whole mix.
          let correction = decoderOffsets.get(asset.id)
          if (correction === undefined) {
            correction = await aacDecoderOffset(track)
            decoderOffsets.set(asset.id, correction)
            check()
          }
          const origin = sourceOrigin - Math.max(0, await input.getFirstTimestamp()) + correction
          for await (const chunk of sink.buffers(start - origin, end - origin)) {
            check()
            const time = origin + chunk.timestamp
            const begin = Math.max(start, time)
            const stop = Math.min(end, time + chunk.buffer.duration)
            if (stop <= begin) continue
            decodedBytes += chunk.buffer.length * chunk.buffer.numberOfChannels * 4
            if (decodedBytes > 96 * 1024 * 1024) throw new Error('Too much audio to mix. Choose a shorter In/Out range.')
            const node = context.createBufferSource()
            node.buffer = chunk.buffer
            node.connect(gain)
            node.start(begin - recordFrom, begin - time, stop - begin)
          }
        } finally {
          input.dispose()
        }
      }
    }
  }
  await mix(state.tracks, state.clips, 0, recordFrom, recordTo, 0)
  check()
  return decodedBytes ? context.startRendering() : null
}

type FixedFormat = 'webm' | 'mp4'

async function audioSource(format: FixedFormat) {
  const codec = format === 'mp4' ? 'aac' : 'opus'
  const options = { numberOfChannels: 2, sampleRate: rate, bitrate: 160000 }
  if (codec === 'aac') {
    // WebKitGTK can report AAC support and then emit batches of packets
    // with identical timestamps. Always use the same sample clock for MP4.
    // Silent exports never enter this function or load the worker.
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
    registerAacEncoder()
  }
  if (!await canEncodeAudio(codec, options)) {
    throw new Error(codec === 'aac' ? 'AAC audio is unavailable. Choose fixed-rate WebM.'
      : 'Opus audio is unavailable. Choose Video for live export.')
  }
  return new AudioBufferSource({ codec, bitrate: options.bitrate })
}

export async function exportFixedVideo(format: FixedFormat, opts: Omit<ExportOptions, 'format'> = {}) {
  const mp4 = format === 'mp4'
  const label = mp4 ? 'MP4' : 'WebM'
  const target = new BufferTarget()
  target.onwrite = (_, end) => {
    if (end > maxBytes) throw new Error(label + ' exceeds 192 MB. Choose a shorter In/Out range.')
  }
  // Write samples as they arrive. In-memory fast start holds a second copy
  // of every encoded packet until finalization.
  const container = mp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat()
  const output = new Output({ format: container, target })
  let video: CanvasSource | undefined
  let audio: AudioBufferSource | undefined
  let source: HTMLCanvasElement | undefined
  try {
    return await renderProgramFrames(opts, async (canvas, index, range) => {
      const { fps, check } = range
      if (!video) {
        if (range.recordTo - range.recordFrom > 60) throw new Error('Mark an In/Out range up to 60 seconds for fixed frame rate.')
        const { width, height } = canvas
        const bitrate = Math.min(16_000_000, Math.max(2_500_000, Math.round(width * height * fps * .28)))
        const settings = { width, height, bitrate, frameRate: fps }
        const codec = mp4 ? 'avc' : await canEncodeVideo('vp9', settings) ? 'vp9' : 'vp8'
        if (mp4 && (width % 2 || height % 2)) {
          throw new Error('MP4 needs even pixel dimensions. Choose fixed-rate WebM or change the sequence size.')
        }
        if (codec !== 'vp9' && !await canEncodeVideo(codec, settings)) {
          throw new Error(mp4 ? 'H.264 is unavailable at this size and frame rate. Choose fixed-rate WebM.'
            : 'This device cannot encode fixed-rate WebM. Choose Video or PNG sequence.')
        }
        check()
        opts.onStatus?.('Mixing audio…')
        const mix = await mixAudio(range, opts.signal)
        check()
        source = canvas
        video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 1 })
        output.addVideoTrack(video, { frameRate: fps })
        if (mix) {
          audio = await audioSource(format)
          check()
          output.addAudioTrack(audio)
        }
        await output.start()
        if (audio && mix) {
          await audio.add(mix)
          audio.close()
        }
        check()
      }
      if (canvas !== source) throw new Error('The program monitor changed. Please export again.')
      await video.add(index / fps, 1 / fps)
    }, async () => {
      opts.onStatus?.('Finishing ' + label + '…')
      await output.finalize()
      if (!target.buffer) throw new Error('No video data received.')
      opts.onStatus?.(label + ' ready')
      return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' })
    })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw error
  }
}
