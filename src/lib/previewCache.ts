import { create } from 'zustand'
import { onProjectFile, useEditor } from '../store'
import { usePerformanceSettings } from './performanceSettings'
import { previewDimensions } from './previewPerformance'
import { beginThreeExport, type ThreeExportSession } from './threeExportBridge'
import { addPreview, frameAt, MAX_PREVIEW_BYTES, MAX_PREVIEW_SECONDS, MAX_PREVIEWS, shotAt, withinBudget,
  type PreviewRange, type Shot } from './previewRanges'

export { MAX_PREVIEW_SECONDS, type PreviewRange } from './previewRanges'
type State = ReturnType<typeof useEditor.getState>
const lookAhead = 6
export const usePreviewCache = create<{
  range: PreviewRange | null; ranges: PreviewRange[]; progress: number | null; error: string; enabled: boolean
}>(() => ({ range: null, ranges: [], progress: null, error: '', enabled: true }))

// Every section shares one decoded window. Blob identity distinguishes frame
// zero of different shots, even when their dimensions and frame rates match.
let shots: Shot[] = []
let generation = 0
let windowId = 0
const decoded = new Map<Blob, ImageBitmap>()
const pending = new Map<Blob, Promise<void>>()
let wanted = new Set<Blob>()
let lastFrame: Blob | undefined, lastDirection = 0
let seekTimer: ReturnType<typeof setTimeout> | undefined

function replaceShots(next: Shot[], warm = new Map<Blob, ImageBitmap>()) {
  clearTimeout(seekTimer)
  windowId++
  decoded.forEach(bitmap => bitmap.close())
  decoded.clear()
  pending.clear()
  wanted.clear()
  lastFrame = undefined
  shots = next
  warm.forEach((bitmap, frame) => decoded.set(frame, bitmap))
  usePreviewCache.setState({ range: shots[0]?.range ?? null, ranges: shots.map(s => s.range) })
}

export function cancelPreview() {
  generation++
  usePreviewCache.setState({ progress: null, error: '' })
}

export function clearPreview() {
  const hash = revision
  releasePreview()
  if (hash && useLocalPreviews.getState().keep) {
    enqueue(disk => disk.deleteStoredPreviews(hash), 'deleteFailed')
  }
}

export function removePreview(range: PreviewRange) {
  const rest = shots.filter(s => s.range !== range)
  if (rest.length === shots.length) return
  if (!rest.length) { clearPreview(); return }
  replaceShots(rest)
  // Removing one in-memory range after a disk purge must not recreate the others.
  const { status } = useLocalPreviews.getState()
  if (status === 'saved' || status === 'saving') persist()
}

function releasePreview() {
  operation++
  status('idle')
  cancelPreview()
  replaceShots([])
}

// Prepare the first frame before committing a replacement. A cancelled or
// failed render leaves the old playback window and disk entry intact.
async function activate(next: Shot[], current: () => boolean) {
  const first = next[0].frames[0]
  const bitmap = await createImageBitmap(first)
  if (!current()) { bitmap.close(); return false }
  replaceShots(next, new Map([[first, bitmap]]))
  prefetch(next[0], 0, 1)
  return true
}

function prefetch(shot: Shot, index: number, direction: number) {
  const frame = shot.frames[index]
  if (frame === lastFrame && direction === lastDirection && decoded.size === wanted.size) return
  lastFrame = frame
  lastDirection = direction
  const next = new Set<Blob>([frame])
  const { start, fps } = shot.range
  for (let i = 1; i <= lookAhead; i++) {
    const time = start + (index + direction * i) / fps
    const target = shotAt(shots, time)
    if (target) next.add(target.frames[frameAt(target, time)])
  }
  wanted = next
  for (const [key, bitmap] of decoded) {
    if (!next.has(key)) {
      bitmap.close()
      decoded.delete(key)
    }
  }
  decodeWanted()
}

function decodeWanted() {
  const job = windowId
  for (const key of wanted) {
    if (pending.size >= lookAhead + 1) break
    if (decoded.has(key) || pending.has(key)) continue
    pending.set(key, createImageBitmap(key).then(bitmap => {
      if (job === windowId && wanted.has(key)) decoded.set(key, bitmap)
      else bitmap.close()
    }).catch(() => {
      if (job !== windowId) return
      const failed = shots.find(s => s.frames.includes(key))
      if (failed) removePreview(failed.range)
      usePreviewCache.setState({ error: 'Preview decoding failed. Using original media.' })
    }).finally(() => {
      if (job !== windowId) return
      pending.delete(key)
      // A seek can replace the window while all decoder slots are full.
      if (!wanted.has(key)) decodeWanted()
    }))
  }
}

function preparePlayback(time: number, state: State) {
  const { enabled } = usePreviewCache.getState()
  if (!shots.length || !enabled || state.scrubbing || state.visualPreview ||
    state.previewQuality === 'full' || (state.is3DMode && state.activeBlenderMode !== 'camera')) return
  const perf = usePerformanceSettings.getState()
  if (perf.exporting || perf.fullSizeStill) return
  const shot = shotAt(shots, time)
  if (!shot || shot.range.scene !== state.is3DMode) return
  const index = frameAt(shot, time)
  prefetch(shot, index, state.speed < 0 ? -1 : 1)
  // A cold seek or slow decoder falls back to the live renderer for this frame.
  return decoded.get(shot.frames[index])
}

export function previewBitmap(time: number, state: State) {
  if (state.playing) return preparePlayback(time, state)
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
  const [latest, ...earlier] = shots
  const shot = earlier.length ? { ...latest, earlier } : latest
  status('saving')
  const request = enqueue(async disk => {
    if (!useLocalPreviews.getState().keep || !wantsStorage()) return
    await disk.storePreview(hash, shot)
    if (request === operation) status('saved')
  }, 'unavailable')
}

function validShot(shot: Shot) {
  if (!shot) return false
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
    r.bytes <= MAX_PREVIEW_BYTES && images.reduce((n, image) => n + image.size, 0) === r.bytes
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
    const { range, frames, earlier = [] } = shot
    const records = Array.isArray(earlier) && earlier.length < MAX_PREVIEWS
      ? [{ range, frames }, ...earlier] : []
    const saved = records.filter(validShot)
    if (!saved.length || !withinBudget(saved) || typeof createImageBitmap !== 'function') {
      status('unavailable')
      await disk.deleteStoredPreviews(hash)
      return
    }
    const next: Shot[] = []
    for (const section of saved) {
      if (!current()) return
      try {
        const images = await disk.detachFrames(section.frames, current)
        if (!images || !current()) return
        next.push({ range: section.range, frames: images })
      } catch {
        // A missing file in one section must not disable the other sections.
      }
    }
    while (current() && next.length) {
      try {
        if (!await activate(next, current) || !current()) return
      } catch {
        next.shift()
        continue
      }
      usePreviewCache.setState({ enabled: true })
      if (next.length < records.length) persist()
      else status('saved')
      return
    }
    if (current()) {
      status('unavailable')
      await disk.deleteStoredPreviews(hash)
    }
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
  } else if (range && !state.playing && (state.playhead !== previous.playhead ||
    previous.playing || state.scrubbing !== previous.scrubbing || state.speed !== previous.speed)) {
    // After rewinding, a slow live 3D draw can advance past the entire decode
    // window. Warm the new position once the pointer stops moving. The paused
    // monitor still shows the original, full-detail frame.
    clearTimeout(seekTimer)
    if (!state.scrubbing) seekTimer = setTimeout(() => {
      const current = useEditor.getState()
      if (!current.playing) preparePlayback(current.playhead >= current.duration - .001 ? 0 : current.playhead, current)
    }, 80)
  } else if (range && state.playing && !previous.playing) {
    clearTimeout(seekTimer)
    preparePlayback(state.playhead, state)
  }
})
usePerformanceSettings.subscribe(({ exporting }) => {
  if (exporting && usePreviewCache.getState().progress !== null) cancelPreview()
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
  if (usePreviewCache.getState().progress !== null) return
  if (useLocalPreviews.getState().status === 'restoring') {
    operation++
    status('idle')
  }
  const job = ++generation
  const frames: Blob[] = []
  const fps = Math.max(1, Math.min(state.projectFps, perf.previewFps, 30))
  const count = Math.ceil((end - start) * fps - 1e-7)
  const { width, height } = previewDimensions(state.sequenceSettings.width, state.sequenceSettings.height,
    state.previewQuality === 'low' || (state.is3DMode && perf.draft3D) ? 'low' : 'medium')
  usePreviewCache.setState({ progress: 0, error: '' })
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
      if (bytes > MAX_PREVIEW_BYTES) throw new Error('Preview exceeded 96 MiB. Split the clip or use Low quality.')
      frames.push(blob)
      if (i % 4 === 0) usePreviewCache.setState({ progress: (i + 1) / count })
    }
    const range = { clipId, start, end, width, height, fps, bytes, count, scene: state.is3DMode, marked }
    const next = addPreview(shots, { range, frames })
    if (!await activate(next, () => generation === job) || generation !== job) return
    usePreviewCache.setState({ enabled: true, progress: null })
    persist()
  } catch (error) {
    if (generation !== job) return
    usePreviewCache.setState({ progress: null, error: error instanceof Error ? error.message : 'Preview render failed.' })
  } finally {
    camera?.dispose()
    sampler?.dispose()
  }
}
