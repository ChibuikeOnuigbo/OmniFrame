import { create } from 'zustand'
import { onProjectFile, useEditor } from '../store'
import { usePerformanceSettings } from './performanceSettings'
import { previewDimensions } from './previewPerformance'
import { beginThreeExport, type ThreeExportSession } from './threeExportBridge'

type State = ReturnType<typeof useEditor.getState>
export type PreviewRange = {
  clipId: string; start: number; end: number; width: number; height: number
  fps: number; bytes: number; count: number; scene: boolean; marked: boolean
}

export const MAX_PREVIEW_SECONDS = 60
const byteLimit = 96 * 1024 * 1024
const lookAhead = 6
export const usePreviewCache = create<{
  range: PreviewRange | null; progress: number | null; error: string; enabled: boolean
}>(() => ({ range: null, progress: null, error: '', enabled: true }))

// Keep one active range in memory. The decoded window follows the
// playhead in either direction, with at most seven bitmaps in steady state.
let frames: Blob[] = []
let generation = 0
const decoded = new Map<number, ImageBitmap>()
const pending = new Map<number, Promise<void>>()
let wanted = new Set<number>()
let lastIndex = -1, lastDirection = 0

export function clearPreview() {
  const hash = revision
  releasePreview()
  if (hash && useLocalPreviews.getState().keep) {
    enqueue(disk => disk.deleteStoredPreviews(hash), 'deleteFailed')
  }
}

function releasePreview() {
  operation++
  status('idle')
  generation++
  frames = []
  decoded.forEach(bitmap => bitmap.close())
  decoded.clear()
  pending.clear()
  wanted.clear()
  lastIndex = -1
  usePreviewCache.setState({ range: null, progress: null, error: '' })
}

function prefetch(index: number, direction: number) {
  // The audio clock and 3D viewport can ask for the same frame on each tick.
  if (index === lastIndex && direction === lastDirection && decoded.size === wanted.size) return
  lastIndex = index
  lastDirection = direction
  const job = generation
  const next = new Set<number>()
  for (let i = 0; i <= lookAhead; i++) {
    const key = index + direction * i
    if (frames[key]) next.add(key)
  }
  wanted = next
  for (const [key, bitmap] of decoded) {
    if (!next.has(key)) {
      bitmap.close()
      decoded.delete(key)
    }
  }
  for (const key of next) {
    if (pending.size >= lookAhead + 1) break
    if (decoded.has(key) || pending.has(key)) continue
    pending.set(key, createImageBitmap(frames[key]).then(bitmap => {
      if (job === generation && wanted.has(key)) decoded.set(key, bitmap)
      else bitmap.close()
    }).catch(() => {
      if (job !== generation) return
      clearPreview()
      usePreviewCache.setState({ error: 'Preview decoding failed. Using original media.' })
    }).finally(() => { if (job === generation) pending.delete(key) }))
  }
}

export function previewBitmap(time: number, state: State) {
  const { enabled, range } = usePreviewCache.getState()
  if (!range || !enabled || !state.playing || state.scrubbing || state.visualPreview ||
    state.is3DMode !== range.scene || (range.scene && state.activeBlenderMode !== 'camera') ||
    state.previewQuality === 'full' || time < range.start || time >= range.end) return
  const perf = usePerformanceSettings.getState()
  if (perf.exporting || perf.fullSizeStill) return
  const index = Math.floor((time - range.start) * range.fps + 1e-7)
  prefetch(index, state.speed < 0 ? -1 : 1)
  // A cold seek or slow decoder falls back to the live renderer for this frame.
  return decoded.get(index)
}

function changed(a: State, b: State) {
  if (a.is3DMode !== b.is3DMode) return true
  if (a.is3DMode && (a.activeBlenderMode !== b.activeBlenderMode ||
    a.sceneCamera !== b.sceneCamera || a.scene3DObjects !== b.scene3DObjects ||
    a.selected3DObjectId !== b.selected3DObjectId ||
    (a.scene3DObjects.length && a.selectedClipId !== b.selectedClipId))) return true
  return a.projectGeneration !== b.projectGeneration || a.activeSequenceId !== b.activeSequenceId ||
    a.sequences !== b.sequences || a.assets !== b.assets || a.clips !== b.clips ||
    a.tracks !== b.tracks || a.transitions !== b.transitions || a.drawingStrokes !== b.drawingStrokes ||
    a.paintLayers !== b.paintLayers || a.viewVideosAsLayers !== b.viewVideosAsLayers ||
    a.sequenceSettings !== b.sequenceSettings || a.sequenceBackground !== b.sequenceBackground ||
    a.rigs !== b.rigs || a.activeRigId !== b.activeRigId || a.omniframeCharacters !== b.omniframeCharacters ||
    a.customFonts !== b.customFonts || a.sourceDocuments !== b.sourceDocuments || a.projectFps !== b.projectFps
}
const KEEP = 'omniframe.keepPreviews'
const wantsStorage = () => {
  try { return localStorage.getItem(KEEP) === 'true' }
  catch { return false }
}
type LocalState = {
  keep: boolean
  status: 'idle' | 'restoring' | 'saved' | 'saving' | 'unsaved' | 'unavailable' | 'cleared' | 'deleteFailed'
}
export const useLocalPreviews = create<LocalState>(() => ({ keep: wantsStorage(), status: 'idle' }))
const status = (status: LocalState['status']) => useLocalPreviews.setState({ status })

// Another tab can withdraw permission while this one is still editing.
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key !== KEEP && event.key !== null) return
  const keep = wantsStorage()
  if (keep === useLocalPreviews.getState().keep) return
  operation++
  useLocalPreviews.setState({ keep, status: 'idle' })
})

// Identity comes from a verified file operation, never from user-supplied
// editor fields. Any visual edit detaches the live scene from that revision.
let revision: string | undefined
let operation = 0
let writes = Promise.resolve()
type StorageApi = typeof import('./previewStorage')
function enqueue(work: (disk: StorageApi) => Promise<void>, failure: LocalState['status']) {
  const request = ++operation
  writes = writes.then(async () => {
    const disk = await import('./previewStorage')
    await work(disk)
  }).catch(() => { if (request === operation) status(failure) })
  return request
}

function persist() {
  const { range } = usePreviewCache.getState()
  if (!useLocalPreviews.getState().keep || !range) return
  const hash = revision
  if (!hash) { status('unsaved'); return }
  const shot = { range, frames }
  status('saving')
  const request = enqueue(async disk => {
    if (!useLocalPreviews.getState().keep || !wantsStorage()) return
    await disk.storePreview(hash, shot)
    if (request === operation) status('saved')
  }, 'unavailable')
}

function validShot(shot: import('./previewStorage').Shot) {
  const { range: r, frames: images } = shot
  const state = useEditor.getState()
  return r && typeof r.marked === 'boolean' && r.scene === state.is3DMode &&
    (!r.scene || state.activeBlenderMode === 'camera') && state.clips.some(c => c.id === r.clipId) &&
    Number.isInteger(r.width) && r.width > 0 && r.width <= 854 &&
    Number.isInteger(r.height) && r.height > 0 && r.height <= 854 &&
    Number.isFinite(r.start) && r.start >= 0 && Number.isFinite(r.end) && r.end > r.start &&
    r.end - r.start <= MAX_PREVIEW_SECONDS + 1e-7 && Number.isFinite(r.fps) && r.fps >= 1 && r.fps <= 30 &&
    Array.isArray(images) && images.length > 0 && images.length <= MAX_PREVIEW_SECONDS * 30 &&
    images.length === r.count && r.count === Math.ceil((r.end - r.start) * r.fps - 1e-7) &&
    images.every(image => image instanceof Blob && image.type === 'image/jpeg' && image.size > 0) &&
    r.bytes <= byteLimit && images.reduce((n, image) => n + image.size, 0) === r.bytes
}

function restore() {
  const hash = revision
  if (!hash || !useLocalPreviews.getState().keep || usePreviewCache.getState().progress !== null) return
  const job = generation
  status('restoring')
  const request = enqueue(async disk => {
    const current = () => request === operation && job === generation && revision === hash
    if (!current()) return
    const shot = await disk.storedPreview(hash)
    if (!current()) return
    if (!shot) { status('idle'); return }
    if (!validShot(shot) || typeof createImageBitmap !== 'function') {
      status('unavailable')
      await disk.deleteStoredPreviews(hash)
      return
    }
    const detached = await disk.detachFrames(shot.frames, current)
    if (!detached || !current()) return
    frames = detached
    prefetch(0, 1)
    await Promise.all(pending.values())
    if (!current()) return
    usePreviewCache.setState({ range: shot.range, enabled: true })
    status('saved')
  }, 'unavailable')
}

export function eraseLocalPreviews() {
  status('idle')
  const request = enqueue(async disk => {
    await disk.deleteStoredPreviews()
    if (request === operation) status('cleared')
  }, 'deleteFailed')
}

export function keepLocalPreviews(keep: boolean) {
  try { localStorage.setItem(KEEP, String(keep)) }
  catch { if (keep) { status('unavailable'); return } }
  useLocalPreviews.setState({ keep, status: 'idle' })
  if (!keep) eraseLocalPreviews()
  else if (usePreviewCache.getState().range) persist()
  else restore()
}

onProjectFile((state, hash, action) => {
  if (changed(state, useEditor.getState())) return
  const embedded = (url?: string) => !url || /^(blob:|data:)/i.test(url)
  // External paths can change without changing the project manifest.
  if (!state.assets.every(asset => embedded(asset.url)) ||
    !state.scene3DObjects.every(obj => embedded(obj.modelUrl))) return
  revision = 'v1-' + hash
  if (action === 'open') restore()
  else persist()
})

useEditor.subscribe((state, previous) => {
  const { range, progress, error } = usePreviewCache.getState()
  if ((revision || range || progress !== null || error) && changed(state, previous)) {
    revision = undefined
    releasePreview()
  }
})
usePerformanceSettings.subscribe(({ exporting }) => {
  if (exporting && usePreviewCache.getState().progress !== null) releasePreview()
})

function compress(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode preview.')), 'image/jpeg', 0.92))
}

export async function renderPreview(clipId: string, marked = false) {
  const state = useEditor.getState()
  const clip = state.clips.find(c => c.id === clipId)
  const perf = usePerformanceSettings.getState()
  if (!clip || perf.exporting || (state.is3DMode && state.activeBlenderMode !== 'camera') || clip.duration <= 0) return
  const marks = marked ? state.exportRange : null
  if (marked && !marks) return
  const start = marks?.in ?? clip.start
  const end = Math.min(start + MAX_PREVIEW_SECONDS, marks?.out ?? (clip.start + clip.duration))
  if (!(end > start)) return
  releasePreview()
  const job = generation
  const fps = Math.max(1, Math.min(state.projectFps, perf.previewFps, 30))
  const count = Math.ceil((end - start) * fps - 1e-7)
  const { width, height } = previewDimensions(state.sequenceSettings.width, state.sequenceSettings.height,
    state.previewQuality === 'low' || (state.is3DMode && perf.draft3D) ? 'low' : 'medium')
  usePreviewCache.setState({ progress: 0 })
  let sampler: import('./playback').PreviewEngine | undefined
  let camera: ThreeExportSession | undefined
  try {
    if (typeof createImageBitmap !== 'function') throw new Error('This browser cannot decode rendered previews.')
    const { PreviewEngine } = await import('./playback')
    if (generation !== job) return
    const canvas = document.createElement('canvas')
    sampler = new PreviewEngine(canvas, width, height, { sampling: true })
    if (state.is3DMode) camera = beginThreeExport(width, height)
    const snapshot = { ...state, playing: false, scrubbing: false, visualPreview: null }
    let bytes = 0
    for (let i = 0; i < count; i++) {
      snapshot.playhead = start + i / fps
      const deadline = performance.now() + 12000
      while (!sampler.renderPreviewSample(snapshot)) {
        if (performance.now() > deadline) throw new Error('Preview timed out. Check the source media.')
        await new Promise(resolve => setTimeout(resolve, 12))
        if (generation !== job) return
      }
      camera?.render(snapshot.playhead, canvas)
      const blob = await compress(camera?.canvas ?? canvas)
      if (generation !== job) return
      bytes += blob.size
      if (bytes > byteLimit) throw new Error('Preview exceeded 96 MB. Split the clip or use Low quality.')
      frames.push(blob)
      if (i % 4 === 0) usePreviewCache.setState({ progress: (i + 1) / count })
    }
    prefetch(0, 1)
    await Promise.all(pending.values())
    if (generation === job) usePreviewCache.setState({
      range: { clipId, start, end, width, height, fps, bytes, count, scene: state.is3DMode, marked },
      enabled: true, progress: null,
    })
    if (generation === job) persist()
  } catch (error) {
    if (generation !== job) return
    releasePreview()
    usePreviewCache.setState({ error: error instanceof Error ? error.message : 'Preview render failed.' })
  } finally {
    camera?.dispose()
    sampler?.dispose()
  }
}
