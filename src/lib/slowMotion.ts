import type { Clip, LinkSet, Track, Transition } from '../types'

export type SlowMotionOptions = {
  factor: 2 | 4
  method: 'motion' | 'blend'
  longEdge: 640 | 960 | 1280 | 1920
  audio: boolean
}
export type SlowMotionRequest = SlowMotionOptions & {
  source: Blob; start: number; duration: number; fps: number
}
export type SlowMotionResult = {
  blob: Blob; duration: number; width: number; height: number
  thumbnail?: string
  frames: number; interpolated: number; cuts: number; audio: boolean
}
export type SlowMotionMessage =
  | { type: 'ready'; result: SlowMotionResult }
  | { type: 'progress'; value: number }
  | { type: 'error'; message: string }

export function slowMotionSize(w: number, h: number, longEdge: number) {
  const scale = Math.min(1, longEdge / Math.max(w, h))
  const even = (value: number) => Math.max(2, Math.round(value * scale / 2) * 2)
  return { width: even(w), height: even(h) }
}

export function slowMotionPlan(duration: number, factor: number, fps: number) {
  const frames = Math.ceil(duration * factor * fps - 1e-7)
  const limit = Math.min(60, 1800 / fps)
  return { frames, seconds: frames / fps, maxInput: limit / factor,
    valid: fps > 0 && Number.isFinite(frames) && frames > 0 && frames <= 1800 && frames / fps <= 60 }
}

export function markedSource(clip: Clip, range: { in: number; out: number } | null) {
  if (!range || (clip.speedCurve && clip.speedCurve !== 'linear')) return null
  const from = Math.max(range.in, clip.start)
  const to = Math.min(range.out, clip.start + clip.duration)
  const duration = to - from
  if (duration <= 0 || duration >= clip.duration - 1e-7) return null
  return { start: clip.inPoint + (from - clip.start), duration }
}

type Timeline = { clips: Clip[]; tracks: Track[]; transitions: Transition[]; linkSets: LinkSet[] }

// A new asset is always safe. In-place replacement must never push, overlap or
// desynchronize an adjacent edit. Timing-dependent cuts need manual placement.
export function replacementConflict(s: Timeline, clip: Clip, seconds: number) {
  const track = s.tracks.find(t => t.id === clip.trackId)
  if (!track || track.locked) return 'Track locked'
  if (clip.speedCurve && clip.speedCurve !== 'linear') return 'Speed curve applied'
  if (s.linkSets.some(set => set.memberIds.includes(clip.id))) return 'Linked clip'
  if (s.transitions.some(t => t.fromClipId === clip.id || t.toClipId === clip.id)) return 'Transition attached'
  if (s.clips.some(c => c.id !== clip.id && c.trackId === clip.trackId &&
    c.start < clip.start + seconds - 1e-7 && c.start + c.duration > clip.start + 1e-7)) return 'Insufficient track space'
  return ''
}
