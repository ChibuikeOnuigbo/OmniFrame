import {
  ALL_FORMATS, AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget,
  CanvasSink, CanvasSource, Input, Output, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
  type InputAudioTrack, type InputVideoTrack,
} from 'mediabunny'
import { motionPair } from './motionInterpolation'
import { aacDecoderOffset } from './aacTiming'
import { slowMotionPlan, slowMotionSize, type SlowMotionRequest, type SlowMotionMessage } from './slowMotion'

const worker = self as unknown as Worker
const post = (message: SlowMotionMessage) => worker.postMessage(message)

// Retiming the audio sample clock lowers pitch with speed. Feed the resampler
// only the source window, with timestamps relative to this render.
async function writeAudio(track: InputAudioTrack, dest: AudioSampleSource, start: number, end: number, factor: number) {
  const sink = new AudioSampleSink(track)
  for await (const src of sink.samples(start, end)) {
    try {
      const first = Math.max(0, Math.round((start - src.timestamp) * src.sampleRate))
      const last = Math.min(src.numberOfFrames, Math.round((end - src.timestamp) * src.sampleRate))
      if (last <= first) continue
      const data = new Float32Array((last - first) * src.numberOfChannels)
      src.copyTo(data, { planeIndex: 0, format: 'f32', frameOffset: first, frameCount: last - first })
      const sample = new AudioSample({
        data, format: 'f32', numberOfChannels: src.numberOfChannels, sampleRate: src.sampleRate / factor,
        timestamp: Math.max(0, (src.timestamp + first / src.sampleRate - start) * factor),
      })
      try { await dest.add(sample) } finally { sample.close() }
    } finally { src.close() }
  }
  dest.close()
}

async function writeVideo(track: InputVideoTrack, dest: CanvasSource, canvas: OffscreenCanvas,
  start: number, frames: number, opts: SlowMotionRequest) {
  const { width, height } = canvas
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Canvas unavailable for slow motion.')
  const sink = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 })
  const pixels = context.createImageData(width, height)
  let previous: ImageData | undefined
  let thumbnail: string | undefined
  let time = 0, index = 0, cuts = 0, interpolated = 0
  const at = () => start + index / (opts.fps * opts.factor)
  const write = async (image: ImageData) => {
    context.putImageData(image, 0, 0)
    await dest.add(index / opts.fps, 1 / opts.fps)
    if (index === Math.floor(frames / 3)) {
      const size = slowMotionSize(width, height, 192)
      const poster = new OffscreenCanvas(size.width, size.height)
      poster.getContext('2d')?.drawImage(canvas, 0, 0, size.width, size.height)
      const blob = await poster.convertToBlob({ type: 'image/jpeg', quality: .8 })
      if (blob.size < 64000) thumbnail = 'data:' + blob.type + ';base64,' + btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))
    }
    index++
    if (index % 3 === 0 || index === frames) post({ type: 'progress', value: index / frames })
  }

  // Decode forward in presentation order. Never quantize source PTS to a
  // nominal fps or read across the out-point into the next edit.
  for await (const { canvas: src, timestamp } of sink.canvases(start, start + opts.duration)) {
    const ctx = (src as OffscreenCanvas).getContext('2d')
    if (!ctx) throw new Error('Cannot read decoded pixels.')
    const current = ctx.getImageData(0, 0, width, height)
    let pair: ReturnType<typeof motionPair> | undefined
    while (index < frames && at() < timestamp - 1e-7) {
      if (!previous || at() <= time + 1e-7) {
        await write(previous ?? current)
      } else {
        if (!pair) {
          pair = motionPair(previous.data, current.data, width, height, opts.method)
          if (pair.cut) cuts++
        }
        const fraction = (at() - time) / (timestamp - time)
        pair.render(fraction, pixels.data)
        if (!pair.cut) interpolated++
        await write(pixels)
      }
    }
    previous = current
    time = timestamp
    if (index === frames) break
  }
  if (!previous) throw new Error('No video frames found in this trim.')
  while (index < frames) await write(previous)
  dest.close()
  return { interpolated, cuts, thumbnail }
}

async function render(opts: SlowMotionRequest) {
  if (typeof OffscreenCanvas === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    throw new Error('Slow motion needs a browser with WebCodecs and OffscreenCanvas.')
  }
  const plan = slowMotionPlan(opts.duration, opts.factor, opts.fps)
  if (!plan.valid) throw new Error('Choose a shorter clip for slow motion.')
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(opts.source) })
  const target = new BufferTarget()
  target.onwrite = (_, end) => {
    if (end > 96 * 1024 * 1024) throw new Error('The result exceeds 96 MB. Reduce resolution or trim the clip.')
  }
  const output = new Output({ format: new WebMOutputFormat(), target })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !await track.canDecode()) throw new Error('This browser cannot decode the source video.')
    if (await track.canBeTransparent()) throw new Error('Choose an opaque source. Slow motion cannot preserve alpha in WebM.')
    const { width, height } = slowMotionSize(await track.getDisplayWidth(), await track.getDisplayHeight(), opts.longEdge)
    const bitrate = Math.max(1800000, Math.min(12000000, Math.round(width * height * opts.fps * .26)))
    const codec = await canEncodeVideo('vp9', { width, height, bitrate }) ? 'vp9' : 'vp8'
    if (codec === 'vp8' && !await canEncodeVideo(codec, { width, height, bitrate })) {
      throw new Error('This browser has no compatible WebM encoder.')
    }
    const canvas = new OffscreenCanvas(width, height)
    const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: .5 })
    output.addVideoTrack(video, { frameRate: opts.fps })
    const audioTrack = opts.audio ? await input.getPrimaryAudioTrack() : null
    let audio: AudioSampleSource | undefined
    if (audioTrack) {
      const numberOfChannels = Math.min(2, await audioTrack.getNumberOfChannels())
      if (!await audioTrack.canDecode() || !await canEncodeAudio('opus', { numberOfChannels, sampleRate: 48000, bitrate: 128000 })) {
        throw new Error('Cannot process this audio. Turn off audio to render a silent copy.')
      }
      audio = new AudioSampleSource({ codec: 'opus', bitrate: 128000, transform: { sampleRate: 48000, numberOfChannels } })
      output.addAudioTrack(audio)
    }
    // Ignore negative decoder priming packets when locating the visible trim.
    const start = Math.max(0, await input.getFirstTimestamp()) + opts.start
    const audioStart = audioTrack ? start - await aacDecoderOffset(audioTrack) : start
    await output.start()
    const [stats] = await Promise.all([
      writeVideo(track, video, canvas, start, plan.frames, opts),
      audioTrack && audio && writeAudio(audioTrack, audio, audioStart, audioStart + opts.duration, opts.factor),
    ])
    await output.finalize()
    if (!target.buffer) throw new Error('Video encoding failed.')
    return { blob: new Blob([target.buffer], { type: 'video/webm' }), width, height, frames: plan.frames,
      duration: plan.seconds, audio: !!audio, ...stats }
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw error
  } finally {
    input.dispose()
  }
}

worker.onmessage = ({ data }: MessageEvent<SlowMotionRequest>) => {
  render(data).then(result => post({ type: 'ready', result }))
    .catch(e => post({ type: 'error', message: e instanceof Error ? e.message : 'Could not render slow motion.' }))
}
