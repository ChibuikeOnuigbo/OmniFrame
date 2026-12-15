import { cleanupAll } from './cleanup'
import { usePerformanceSettings } from './performanceSettings'
import { nextExportFrameTime } from './exportFrameBudget'
import { beginThreeExport, type ThreeExportSession } from './threeExportBridge'
import { attachAudioElements, createRecordingAudioStream } from './audioBus'
// Real export: record the live preview canvas (driven by PreviewEngine) with
// MediaRecorder, mixing in audio from active media elements where possible.
// Footage never leaves the browser.

import { useEditor } from '../store'
import { allMediaElements, isPreviewFrameReady } from './playback'

export interface ExportOptions {
  signal?: AbortSignal
  format?: 'auto' | 'webm'
  onProgress?: (fraction: number) => void
  onStatus?: (status: string) => void
}

function pickMime(forceWebm = false): string {
  const candidates = [
    ...(forceWebm ? [] : ['video/mp4;codecs=avc1.42E01E', 'video/mp4']),
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c
  }
  return ''
}


function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser a beat to actually start the download: revoking the blob
  // URL on the next task can cancel it before it commits, which silently
  // produces no file at all.
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export async function waitForProgramFrame(checkActive: () => void, fullSize: boolean, three = false): Promise<HTMLCanvasElement> {
  // The program canvas can still hold an earlier frame while media decodes.
  // Three's video plane uses this same canvas. Poll by timer so a suspended
  // animation loop cannot also prevent cancellation or timeout.
  const deadline = performance.now() + 10_000
  for (;;) {
    checkActive()
    const program = document.getElementById('of-canvas')
    if (program instanceof HTMLCanvasElement && isPreviewFrameReady(program, fullSize) &&
        (!three || document.getElementById('of-three-canvas'))) {
      return program
    }
    if (performance.now() >= deadline) throw new Error('Timed out preparing the first frame. Check the media at the export start.')
    await new Promise(resolve => setTimeout(resolve, 16))
  }
}

export async function exportVideo(opts: ExportOptions = {}): Promise<void> {
  if (opts.signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError')
  if (usePerformanceSettings.getState().exporting) throw new Error('An export is already running.')
  usePerformanceSettings.setState({ exporting: true })
  try { await recordVideo(opts) } finally { usePerformanceSettings.setState({ exporting: false }) }
}

export function exportWindow(st: ReturnType<typeof useEditor.getState>) {
  // In/Out range export: record only the marked slice (CapCut behaviour).
  const range = st.exportRange && st.exportRange.out > st.exportRange.in ? st.exportRange : null
  const recordFrom = range ? range.in : 0
  // The timeline keeps a five-second editing floor; it is not rendered content.
  const contentEnd = st.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0)
  // An old Out marker can extend beyond the timeline after deleting a clip.
  const recordTo = Math.min(st.duration, range ? range.out : contentEnd)
  if (!Number.isFinite(recordFrom) || recordFrom < 0 || !Number.isFinite(recordTo) || recordTo <= recordFrom) {
    throw new Error('No timeline duration to export.')
  }

  return { range, recordFrom, recordTo }
}

async function recordVideo(opts: ExportOptions): Promise<void> {
  const st = useEditor.getState()
  if (st.clips.length === 0) throw new Error('Add a clip to the timeline before exporting.')

  const generation = st.projectGeneration
  const checkActive = () => {
    if (opts.signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError')
    if (useEditor.getState().projectGeneration !== generation) throw new Error('Project changed during export. Please export again.')
  }

  const { range, recordFrom, recordTo } = exportWindow(st)
  const mime = pickMime(opts.format === 'webm')
  if (!mime) throw new Error('MediaRecorder is not supported in this browser.')

  const previousQuality = st.previewQuality
  const previousSpeed = st.speed
  let cleanup = () => {}
  let threeExport: ThreeExportSession | null = null
  let exportFailed = false
  try {
  // The range preview owns the original playhead and switches Source to Program.
  // Pause synchronously so the transport cannot advance during mounting, resize
  // or the first seek. Keep the saved quality preference unchanged.
  useEditor.setState({ previewQuality: 'full' })
  st.startVisualPreview({ kind: 'range-playback', label: 'Export range', startTime: recordFrom, endTime: recordTo })
  st.pause()
  const preview = useEditor.getState().visualPreview
  opts.onStatus?.('Preparing first frame…')

  const checkPreparing = () => {
    checkActive()
    const live = useEditor.getState()
    if (live.visualPreview !== preview || live.playhead !== recordFrom || live.playing || live.scrubbing ||
        live.previewQuality !== 'full' || live.monitorMode !== 'program' || live.is3DMode !== st.is3DMode ||
        live.sequenceSettings !== st.sequenceSettings) {
      throw new Error('Preview changed while preparing export. Please export again.')
    }
  }

  let canvas = await waitForProgramFrame(checkPreparing, true, st.is3DMode)
  const targetW = st.sequenceSettings?.width || 1920
  const targetH = st.sequenceSettings?.height || 1080
  if (st.is3DMode) {
    threeExport = beginThreeExport(targetW, targetH)
    canvas = threeExport.canvas
  }
  // Record from a scaler canvas, NOT by resizing the live preview canvas:
  // the PreviewEngine caches its render size, so mutating the live canvas
  // behind its back used to bake the (smaller, quality-scaled) preview into
  // the top-left of the export with black bars right/bottom. The scaler
  // preserves the live canvas aspect ratio within the sequence each frame.
  const scaler = document.createElement('canvas')
  scaler.width = targetW
  scaler.height = targetH
  const scalerCtx = scaler.getContext('2d')
  if (!scalerCtx) throw new Error('Cannot create the export canvas.')
  let scalerRunning = true
  let renderError: Error | null = null
  cleanup = () => { scalerRunning = false }
  let lastScalerFrame = -Infinity
  const pumpScaler = (now = performance.now()) => {
    if (!scalerRunning) return
    // The transport pauses on Out, which can already show the next clip.
    // Hold the last in-range picture while MediaRecorder flushes.
    if (useEditor.getState().playhead >= recordTo) return
    const nextFrame = nextExportFrameTime(now, lastScalerFrame)
    if (nextFrame === null) { requestAnimationFrame(pumpScaler); return }
    lastScalerFrame = nextFrame
    try {
      threeExport?.render()
      attachAudioElements(allMediaElements())
      if (scalerCtx && canvas.width > 0 && canvas.height > 0) {
        const scale = Math.min(targetW / canvas.width, targetH / canvas.height)
        const w = canvas.width * scale, h = canvas.height * scale
        scalerCtx.fillStyle = '#000000'
        scalerCtx.fillRect(0, 0, targetW, targetH)
        scalerCtx.drawImage(canvas, (targetW - w) / 2, (targetH - h) / 2, w, h)
      }
    } catch (error) { renderError = error instanceof Error ? error : new Error('Export rendering failed.') }
    requestAnimationFrame(pumpScaler)
  }
  pumpScaler()
  if (renderError) throw renderError

  opts.onStatus?.('Preparing recorder…')
  checkPreparing()
  const stream = scaler.captureStream(30)
  cleanup = () => { scalerRunning = false; cleanupAll(...stream.getTracks().map(track => () => track.stop())) }
  const audio = createRecordingAudioStream()
  // Own the destination before adding tracks: addTrack itself can fail.
  cleanup = () => {
    scalerRunning = false
    cleanupAll(...stream.getTracks().map(track => () => track.stop()), () => audio.dispose())
  }
  audio.stream.getAudioTracks().forEach(track => stream.addTrack(track))
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: 8_000_000,
  })
  cleanup = () => {
    scalerRunning = false
    cleanupAll(
      () => { if (recorder.state !== 'inactive') recorder.stop() },
      ...stream.getTracks().map(track => () => track.stop()),
      () => audio.dispose(),
    )
  }
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data)
  }

  let recorderStopped = false
  let recorderError: Error | null = null
  recorder.onstop = () => { recorderStopped = true }
  recorder.onerror = () => { recorderError = new Error('Video encoder failed. Try WebM or a lower export resolution.') }
  const checkRecorder = () => { checkActive(); if (recorderError) throw recorderError; if (renderError) throw renderError }

  checkRecorder()
  recorder.start(100)
  st.play()
  opts.onStatus?.(range ? 'Recording selected range…' : 'Recording timeline…')

  // Wait for playback to finish (engine pauses itself at duration).
  const start = performance.now()
  while (true) {
    checkRecorder()
    const s = useEditor.getState()
    const frac = recordTo > recordFrom ? (s.playhead - recordFrom) / (recordTo - recordFrom) : 1
    opts.onProgress?.(Math.min(1, Math.max(0, frac)))
    if (s.playhead >= recordTo - 0.02) break
    if (!s.playing) throw new Error('Playback stopped before export finished. Please export again.')
    if (recorderStopped) throw new Error('Video encoder stopped before export finished.')
    if (performance.now() - start > Math.max(30_000, (recordTo - recordFrom) * 1500 + 10_000)) {
      throw new Error('Export timed out before the timeline finished.')
    }
    await new Promise((r) => setTimeout(r, 100))
  }

  // Stop promptly: the engine renders an empty (black) frame once the
  // playhead passes the last clip, so lingering here bakes a black tail
  // into every export. MediaRecorder flushes pending data on stop().
  await new Promise((r) => setTimeout(r, 50))
  if (recorder.state !== 'inactive') recorder.stop()
  const stopDeadline = performance.now() + 10_000
  while (!recorderStopped) {
    checkRecorder()
    if (performance.now() >= stopDeadline) throw new Error('Video encoder did not finish saving.')
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  checkRecorder()
  scalerRunning = false

  const ext = mime.includes('mp4') ? 'mp4' : 'webm'
  // Each recording owns its initialization segment. Prepending a chunk from
  // an earlier export corrupts independent MP4/WebM streams.
  const blob = new Blob(chunks, { type: mime })
  if (blob.size === 0) throw new Error('Video encoder returned an empty file.')
  st.setSpeed(previousSpeed)
  download(blob, `omniframe-export.${ext}`)
  opts.onStatus?.('Export complete')
  opts.onProgress?.(1)
  } catch (error) {
    exportFailed = true
    throw error
  } finally {
    try {
      cleanupAll(
        () => cleanup(),
        () => threeExport?.dispose(),
        () => {
          // A replacement project owns its own transport/settings.
          if (useEditor.getState().projectGeneration !== generation) return
          cleanupAll(
            () => st.stopVisualPreview(),
            () => st.pause(),
            () => st.setSpeed(previousSpeed),
            () => useEditor.setState({ previewQuality: previousQuality }),
          )
        },
      )
    } catch (error) {
      // Do not replace cancellation/encoder errors with a secondary teardown failure.
      if (!exportFailed) throw error
      console.warn('Export cleanup also failed:', error)
    }
  }
}
