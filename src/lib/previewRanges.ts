export type PreviewRange = {
  clipId: string; start: number; end: number; width: number; height: number
  fps: number; bytes: number; count: number; scene: boolean; marked: boolean
}

export type Shot = { range: PreviewRange; frames: Blob[] }
export const MAX_PREVIEW_SECONDS = 60
export const MAX_PREVIEWS = 8
export const MAX_PREVIEW_BYTES = 96 * 1024 * 1024
const MAX_FRAMES = 3600

export function withinBudget(shots: Shot[]) {
  return shots.length <= MAX_PREVIEWS &&
    shots.reduce((total, shot) => total + shot.range.count, 0) <= MAX_FRAMES &&
    shots.reduce((total, shot) => total + shot.range.bytes, 0) <= MAX_PREVIEW_BYTES
}

// Newest first. A partial overlap keeps the old frame grid intact on both
// sides. A full replacement doesn't need any of the covered frames.
export function addPreview(shots: Shot[], shot: Shot) {
  const { start, end } = shot.range
  const next = [shot, ...shots.filter(({ range }) => range.start < start || range.end > end)]
  while (next.length > 1 && !withinBudget(next)) next.pop()
  return next
}

export function shotAt(shots: Shot[], time: number) {
  return shots.find(({ range }) => time >= range.start && time < range.end)
}

export function frameAt(shot: Shot, time: number) {
  const { start, count, fps } = shot.range
  return Math.min(count - 1, Math.floor((time - start) * fps + 1e-7))
}
