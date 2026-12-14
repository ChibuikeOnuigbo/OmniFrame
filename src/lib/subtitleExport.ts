import type { Clip, Track } from '../types'

export type SubtitleFormat = 'srt' | 'vtt'

interface TimedText {
  startMs: number
  endMs: number
  text: string
}

// A track is a potential language/version. Keep titles on other tracks separate.
export function subtitleTracks(tracks: Track[], clips: Clip[]) {
  const byId = new Map<string, { name: string; id: string; cues: TimedText[] }>()
  for (const { id, name, type, hidden } of tracks) {
    if (type === 'video' && !hidden) byId.set(id, { name, id, cues: [] })
  }
  for (const clip of clips) {
    if (clip.kind !== 'text' || clip.hidden || !(clip.duration > 0)) continue
    const track = byId.get(clip.trackId)
    if (!track || typeof clip.textStyle?.text !== 'string') continue
    const text = clip.textStyle.text.trim()
    if (!text || clip.start < 0) continue
    const startMs = Math.round(clip.start * 1000)
    const endMs = Math.round((clip.start + clip.duration) * 1000)
    if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs)) continue
    track.cues.push({ startMs, endMs: Math.max(startMs + 1, endMs), text })
  }
  return [...byId.values()].filter(track => track.cues.length)
}

function timestamp(ms: number, separator: string) {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return `${two(ms / 3600000)}:${two(ms / 60000 % 60)}:${two(ms / 1000 % 60)}${separator}${String(ms % 1000).padStart(3, '0')}`
}

export function serializeSubtitles(cues: TimedText[], format: SubtitleFormat) {
  const srt = format === 'srt'
  const time = (ms: number) => timestamp(ms, srt ? ',' : '.')
  const blocks = [...cues].sort((a, b) => a.startMs - b.startMs).map(({ startMs, endMs, text }, i) => {
    // Blank lines delimit cues. SRT readers such as FFmpeg don't decode HTML
    // entities, so guard literal tags and empty lines with a zero-width space.
    const lines = text.replace(/\r\n?/g, '\n')
    const body = srt
      ? lines.replace(/<(?=\/?[a-z])/gi, '<\u200b').replace(/^[ \t]*$/gm, '\u200b')
      : lines.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/^[ \t]*$/gm, '&nbsp;')
    return `${srt ? i + 1 + '\n' : ''}${time(startMs)} --> ${time(endMs)}\n${body}`
  })
  return (srt ? '' : 'WEBVTT\n\n') + blocks.join('\n\n') + '\n'
}
