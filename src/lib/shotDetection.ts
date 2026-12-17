import { getCpuRuntime } from './cpuInference'
import type { InferenceSession } from 'onnxruntime-web'
import type { Clip } from '../types'
import { withModelLoadProgress } from './modelLoadStore'
import { remapClipLocal } from './speedCurves'
import { frameDifference, shotFeatures, SHOT_FEATURE_COUNT, SHOT_HEIGHT, SHOT_WIDTH } from './shotFeatures'

const MAX_SECONDS = 120
const SAMPLE_RATE = 8
let model: Promise<InferenceSession> | undefined

// The cached WASM session can finish loading for the next scan after cancellation.
// Release the current decoder and return control immediately even during compilation.
function untilAbort<T>(task: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    task.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

async function classify(rows: Float32Array, signal: AbortSignal) {
  const ort = await getCpuRuntime()
  signal.throwIfAborted()
  if (!model) {
    model = withModelLoadProgress(
      '/models/omni-cuts-v1.onnx', { id: 'omni-cuts', label: 'Hard cut detector' },
      bytes => ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] }),
    ).catch(error => { model = undefined; throw error })
  }
  const session = await model
  signal.throwIfAborted()
  const features = new ort.Tensor('float32', rows, [rows.length / SHOT_FEATURE_COUNT, SHOT_FEATURE_COUNT])
  const { probability } = await session.run({ features })
  return probability.data as Float32Array
}

function waitForVideo(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      video.removeEventListener(event, done)
      video.removeEventListener('error', done)
      if (signal.aborted) reject(signal.reason)
      else if (video.error || video.readyState < 2 || video.seeking) reject(new Error('Cannot decode this video.'))
      else resolve()
    }
    const timer = setTimeout(done, 10000)
    video.addEventListener(event, done)
    video.addEventListener('error', done)
    signal.addEventListener('abort', done)
  })
}

/** Read a trimmed clip with its own decoder. Never seek or play editor-owned media. */
export async function findHardCuts(
  clip: Clip, url: string, fps: number, signal: AbortSignal, progress: (message: string) => void,
): Promise<number[]> {
  if (!(clip.duration > 0 && clip.duration <= MAX_SECONDS)) throw new Error('Trim to two minutes or less to scan.')
  if (!Number.isFinite(fps) || fps < 1 || fps > 240) throw new Error('Invalid project frame rate.')
  const canvas = document.createElement('canvas')
  canvas.width = SHOT_WIDTH
  canvas.height = SHOT_HEIGHT
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Cannot read video frames.')
  const ctx = context
  ctx.imageSmoothingQuality = 'high'
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.crossOrigin = 'anonymous'
  try {
    signal.throwIfAborted()
    video.src = url
    await waitForVideo(video, 'loadeddata', signal)
    if (!Number.isFinite(video.duration)) throw new Error('Requires a seekable video file.')
    async function sample(frame: number) {
      signal.throwIfAborted()
      // Probe just inside the frame to avoid landing on the preceding
      // picture when the source time base rounds a boundary up.
      const local = Math.min(clip.duration, frame / fps + Math.min(.002, .1 / fps))
      const target = clip.inPoint + remapClipLocal(clip, local)
      const time = Math.max(0, Math.min(target, video.duration - .001))
      if (Math.abs(video.currentTime - time) > .00001) {
        video.currentTime = time
        await waitForVideo(video, 'seeked', signal)
      }
      ctx.drawImage(video, 0, 0, SHOT_WIDTH, SHOT_HEIGHT)
      return ctx.getImageData(0, 0, SHOT_WIDTH, SHOT_HEIGHT).data
    }

    // At most 961 thumbnails (~721 KiB) regardless of the source resolution.
    const last = Math.ceil(clip.duration * fps) - 1
    if (last < 1) return []
    const count = Math.min(last, Math.ceil(clip.duration * SAMPLE_RATE))
    const positions = Array.from({ length: count + 1 }, (_, i) => Math.round(i * last / count))
    const frames: Uint8ClampedArray[] = []
    for (const frame of positions) {
      if (frames.length % 8 === 0) progress(`Scanning ${Math.floor(100 * frames.length / count)}%`)
      frames.push(await sample(frame))
    }
    const rows = new Float32Array(count * SHOT_FEATURE_COUNT)
    for (let i = 0; i < count; i++) {
      rows.set(shotFeatures(frames[i - 1] ?? frames[i], frames[i], frames[i + 1], frames[i + 2] ?? frames[i + 1]),
        i * SHOT_FEATURE_COUNT)
    }
    progress('Finding cuts…')
    const scores = await untilAbort(classify(rows, signal), signal)
    const offsets: number[] = []
    for (let i = 0; i < count; i++) {
      if (!(scores[i] >= .8)) continue
      // Refine only likely boundaries. Locate the first project frame closer
      // to the incoming shot, avoiding frame-by-frame decoding of long takes.
      let low = positions[i], high = positions[i + 1]
      while (high - low > 1) {
        const mid = (low + high) >> 1
        const probe = await sample(mid)
        if (frameDifference(frames[i], probe)[0] > frameDifference(probe, frames[i + 1])[0]) high = mid
        else low = mid
      }
      offsets.push(high / fps)
    }
    return offsets
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}
