import {
  AudioBufferSource, CanvasSource, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo, type StreamTargetChunk,
} from 'mediabunny'
import { renderProgramFrames } from './frameSequence'
import { audioRate, mixAudio } from './fixedAudio'
import { MovieChunks, checkDownloadSize, pageSize } from './movieChunks'
import type { ExportOptions } from './export'

type Options = Omit<ExportOptions, 'format'>
type FixedFormat = 'webm' | 'mp4'

async function audioSource(format: FixedFormat) {
  const codec = format === 'mp4' ? 'aac' : 'opus'
  const options = { numberOfChannels: 2, sampleRate: audioRate, bitrate: 160000 }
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

export async function exportFixedVideo(format: FixedFormat, opts: Options = {}) {
  const chunks = new MovieChunks()
  const target = movieTarget(({ position, data }) => chunks.write(position, data))
  target.onwrite = (_, end) => checkDownloadSize(end)
  await encodeMovie(format, opts, target)
  const blob = chunks.finish('video/' + format)
  opts.onStatus?.(format === 'mp4' ? 'MP4 ready' : 'WebM ready')
  return blob
}

function movieTarget(write: (chunk: StreamTargetChunk) => void | Promise<void>) {
  return new StreamTarget(new WritableStream<StreamTargetChunk>({ write }), {
    chunked: true, chunkSize: pageSize,
  })
}

// Mediabunny closes its stream even on cancellation. Forward writes only
// and commit the user's chosen file after the last transport check succeeds.
export async function exportFixedVideoToFile(format: FixedFormat, file: FileSystemFileHandle, opts: Options = {}) {
  let destination: FileSystemWritableFileStream | undefined
  // The stream serializes these calls. Open the transaction on first write,
  // after renderProgramFrames has claimed the original sequence.
  const target = movieTarget(async chunk => {
    opts.signal?.throwIfAborted()
    destination ??= await file.createWritable()
    opts.signal?.throwIfAborted()
    await destination.write(chunk)
  })
  try {
    await encodeMovie(format, opts, target)
    opts.signal?.throwIfAborted()
    if (!destination) throw new Error('No video data received.')
    await destination.close()
  } catch (error) {
    await destination?.abort().catch(() => {})
    throw error
  }
  opts.onStatus?.(format === 'mp4' ? 'MP4 saved' : 'WebM saved')
}

async function encodeMovie(format: FixedFormat, opts: Options, target: StreamTarget) {
  const mp4 = format === 'mp4'
  const label = mp4 ? 'MP4' : 'WebM'
  const container = mp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat()
  const output = new Output({ format: container, target })
  let video: CanvasSource | undefined
  let audio: AudioBufferSource | undefined
  let source: HTMLCanvasElement | undefined
  let mix: ReturnType<typeof mixAudio> | undefined
  let mixedThrough = 0
  try {
    return await renderProgramFrames(opts, async (canvas, index, range) => {
      const { fps, check } = range
      if (!video) {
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
        mix = mixAudio(range, opts.signal)
        const first = await mix.next()
        check()
        source = canvas
        video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 1 })
        output.addVideoTrack(video, { frameRate: fps })
        if (!first.done) {
          audio = await audioSource(format)
          check()
          output.addAudioTrack(audio)
        }
        await output.start()
        if (audio && !first.done) {
          await audio.add(first.value.buffer)
          mixedThrough = first.value.end
          if (first.value.last) audio.close()
        }
        check()
      }
      if (canvas !== source) throw new Error('The program monitor changed. Please export again.')
      // Keep the muxer fed on both tracks. A partial last frame can extend
      // beyond Out, but audio must end at the marked sample.
      const until = index + 1 === range.count ? range.recordTo - range.recordFrom : (index + 1) / fps
      while (audio && mix && mixedThrough < until) {
        const next = await mix.next()
        if (next.done) break
        check()
        await audio.add(next.value.buffer)
        mixedThrough = next.value.end
        if (next.value.last) audio.close()
        check()
      }
      await video.add(index / fps, 1 / fps)
    }, async () => {
      opts.onStatus?.('Finishing ' + label + '…')
      await output.finalize()
    })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw error
  } finally {
    await mix?.return()
  }
}
