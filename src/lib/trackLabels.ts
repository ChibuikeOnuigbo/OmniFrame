import type { Track } from '../types'

/** Short code for a track (V1, A1, V2...) matching the header target buttons. */
export function trackShortCode(tracks: Track[], trackId: string): string {
  const idx = tracks.findIndex((t) => t.id === trackId)
  if (idx < 0) return '?'
  const t = tracks[idx]
  const prefix = t.type === 'audio' ? 'A' : 'V'
  const nth = tracks.slice(0, idx + 1).filter((x) => x.type === t.type).length
  return `${prefix}${nth}`
}
