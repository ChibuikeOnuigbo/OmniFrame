/**
 * clipFilmstrip — true frame-accurate timeline thumbnails.
 *
 * Every section of a clip on the timeline shows the frame the project will
 * actually show at that moment:
 *   • video clips: real decoded source frames, sampled across the clip's
 *     [inPoint, inPoint + duration] span (with the clip's transform/effects
 *     applied),
 *   • compound clips: the RENDERED composite of the nested sequence at each
 *     sample time — nested video/image/text layers, transforms and effects
 *     composited exactly like the preview draws them ("smart layer"),
 *   • image clips: the still frame.
 *
 * Rendering goes through a sampling-mode PreviewEngine (dedicated muted
 * media pool, never the live preview's elements). Jobs are serialized on a
 * small queue so dozens of clips don't fight over seeks, and results are
 * LRU-cached per (clip identity, span, tile count, content hash).
 */

import { PreviewEngine } from './playback'
import { usePerformanceSettings } from './performanceSettings'
import { useEditor } from '../store'
import type { Clip } from '../types'

export interface FilmstripTile {
  /** JPEG dataURL of the rendered frame. */
  dataUrl: string
  /** Timeline time the tile represents (tile centre). */
  t: number
  /** Left edge of the tile, as a percentage of the clip's width. */
  leftPct: number
  /** Tile width as a percentage of the clip's width. */
  widthPct: number
}

const TILE_W = 96
const TILE_H = 54
const MAX_TILES = 20
const TILE_TARGET_PX = 56
const CACHE_CAP = 160
// Cold decoders can take several hundred milliseconds on a busy laptop.
// One deadline covers metadata, the actual seek and any lazy grade load.
const SEEK_BUDGET_MS = 1500

let sampleEngine: PreviewEngine | null = null

function engine(): PreviewEngine {
  if (!sampleEngine) {
    const canvas = document.createElement('canvas')
    sampleEngine = new PreviewEngine(canvas, TILE_W, TILE_H, { sampling: true })
  }
  return sampleEngine
}

// ---- caches --------------------------------------------------------------

const tileCache = new Map<string, FilmstripTile[]>()

function cachePut(key: string, tiles: FilmstripTile[]) {
  if (tileCache.size >= CACHE_CAP) {
    const oldest = tileCache.keys().next().value
    if (oldest !== undefined) tileCache.delete(oldest)
  }
  tileCache.set(key, tiles)
}

// Store updates replace clips and nested sequence arrays. Key their revisions
// by identity so changes to masks, LUTs, speed or the 41st child all invalidate
// the picture, without hashing full project data or retaining it in the cache.
const revisions = new WeakMap<object, number>()
let nextRevision = 1

function revision(value: object | undefined): number {
  if (!value) return 0
  let id = revisions.get(value)
  if (id === undefined) {
    id = nextRevision++
    revisions.set(value, id)
  }
  return id
}

export function compoundContentKey(clip: Clip, st = useEditor.getState()): string {
  const seq = st.sequences?.find(item => item.id === clip.sourceSequenceId)
  return [revision(seq?.clips ?? clip.originalChildClips), revision(seq?.tracks ?? clip.originalChildTracks),
    revision(st.sequences)].join('|')
}

function jobKey(clip: Clip, tiles: number): string {
  const base = clip.kind === 'compound' ? `cmp|${clip.id}|${compoundContentKey(clip)}` : 'clip'
  return `${base}|${revision(clip)}|${tiles}`
}

// ---- seek settling --------------------------------------------------------

async function settleSeeks(eng: PreviewEngine, isCurrent: () => boolean, deadline: number): Promise<boolean> {
  for (;;) {
    if (!isCurrent() || performance.now() >= deadline) return false
    const els = eng.sampleElements()
    if (eng.sampleVisualsReady()) {
      if (!els.length) return true
      // One extra frame so the decoded picture is actually blittable.
      await new Promise((r) => requestAnimationFrame(() => r(null)))
      return isCurrent()
    }
    if (els.some(el => el.error)) return false
    await new Promise((r) => setTimeout(r, 24))
  }
}

// ---- serialized job queue --------------------------------------------------

let queueTail: Promise<unknown> = Promise.resolve()
let samplerGeneration = 0

function releaseSampler() {
  samplerGeneration++
  tileCache.clear()
  sampleEngine?.dispose()
  sampleEngine = null
  // New requests need not wait behind obsolete seeks. Each job checks
  // its generation before touching the disposed engine or publishing.
  queueTail = Promise.resolve()
}

useEditor.subscribe((state, previous) => {
  if (state.projectGeneration !== previous.projectGeneration) releaseSampler()
})
usePerformanceSettings.subscribe((state, previous) => {
  if (previous.showFilmstrips && !state.showFilmstrips) releaseSampler()
})

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queueTail.then(job, job)
  queueTail = run.catch(() => {})
  return run
}

// ---- tile rendering ---------------------------------------------------------

function tileFromCanvas(c: HTMLCanvasElement): string {
  try {
    return c.toDataURL('image/jpeg', 0.72)
  } catch {
    return ''
  }
}

/**
 * Render the filmstrip tiles for one clip. `widthPx` is the clip's current
 * on-screen width — the tile count adapts to it (roughly one frame per 56px).
 */
export async function renderClipFilmstrip(clip: Clip, widthPx: number, signal?: AbortSignal): Promise<FilmstripTile[]> {
  if (signal?.aborted || !usePerformanceSettings.getState().showFilmstrips) return []
  const generation = samplerGeneration
  const isCurrent = () => !signal?.aborted && generation === samplerGeneration
  const duration = Math.max(0.05, clip.duration)
  const tiles = Math.max(1, Math.min(MAX_TILES, Math.round(widthPx / TILE_TARGET_PX)))
  const key = jobKey(clip, tiles)

  const cached = tileCache.get(key)
  if (cached) {
    tileCache.delete(key)
    tileCache.set(key, cached)
    return cached
  }

  // Each caller can cancel independently. Serial execution and the second
  // cache lookup coalesce requests without tying them to another clip's signal.
  return enqueue(async (): Promise<FilmstripTile[]> => {
    if (!isCurrent()) return []
    // Another worker may have filled the cache while we waited in the queue.
    const again = tileCache.get(key)
    if (again) return again

    const st = useEditor.getState()
    const eng = engine()
    const out: FilmstripTile[] = []
    const step = duration / tiles

    for (let i = 0; i < tiles; i++) {
      const t = clip.start + step * (i + 0.5)
      // A new decoder may need metadata before it can issue a seek. The
      // first actual draw can also start a LUT download. Wait for both.
      const deadline = performance.now() + SEEK_BUDGET_MS
      eng.renderClipTile(clip, t, st)
      for (;;) {
        if (!await settleSeeks(eng, isCurrent, deadline) || !isCurrent()) return []
        const drew = eng.renderClipTile(clip, t, st)
        if (!eng.sampleVisualsReady()) continue
        if (!drew) return []
        break
      }
      const url = tileFromCanvas(eng.sampleCanvas())
      out.push({
        dataUrl: url,
        t,
        leftPct: (i * step * 100) / duration,
        widthPct: (step * 100) / duration,
      })
    }

    if (out.every((tile) => tile.dataUrl)) cachePut(key, out)
    return out
  })
}

/** Drop cached tiles (e.g. a compound clip's nested content changed). */
export function invalidateFilmstrip(clip: Clip): void {
  for (const k of [...tileCache.keys()]) {
    if (k.startsWith(`cmp|${clip.id}|`)) tileCache.delete(k)
  }
}
