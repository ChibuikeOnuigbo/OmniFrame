import { useMemo } from 'react'
import { FolderOpen } from 'lucide-react'
import { useEditor } from '../store'
import type { Clip } from '../types'

/**
 * Storyboard (Krita Storyboard-docker model + Hyperframes "plan the plan"):
 * one card per timeline shot, in playback order, with a per-shot note saved
 * on the clip itself. Planning surface only — notes never render into output.
 */

function fmt(t: number): string {
  const clamped = Math.max(0, t)
  const m = Math.floor(clamped / 60)
  const s = Math.floor(clamped % 60)
  const d = Math.floor((clamped % 1) * 10)
  return `${m}:${String(s).padStart(2, '0')}.${d}`
}

export function StoryboardPanel() {
  const clips = useEditor((s) => s.clips)
  const tracks = useEditor((s) => s.tracks)
  const selectedClipId = useEditor((s) => s.selectedClipId)
  const selectClip = useEditor((s) => s.selectClip)
  const setPlayhead = useEditor((s) => s.setPlayhead)
  const setClipNotes = useEditor((s) => s.setClipNotes)
  const openSequence = useEditor((s) => s.openSequence)

  const shots = useMemo(() => {
    const order = new Map(tracks.map((t, i) => [t.id, i]))
    return clips
      .filter((c) => c.kind !== 'audio')
      .slice()
      .sort((a, b) => a.start - b.start || (order.get(a.trackId) ?? 99) - (order.get(b.trackId) ?? 99))
  }, [clips, tracks])

  const total = shots.reduce((m, c) => Math.max(m, c.start + c.duration), 0)
  const trackName = (id: string) => tracks.find((t) => t.id === id)?.name ?? 'Track'

  const jumpTo = (clip: Clip) => {
    selectClip(clip.id)
    setPlayhead(clip.start)
  }

  return (
    <div data-testid="storyboard-panel" className="flex h-full flex-col text-xs text-ink-200">
      <p className="px-3 pt-3 text-ink-300 tabular-nums" data-testid="storyboard-summary">
        {shots.length} {shots.length === 1 ? 'shot' : 'shots'}, {fmt(total)} total
      </p>

      <div className="flex-1 space-y-2 overflow-y-auto px-2.5 py-2.5">
        {shots.length === 0 && (
          <div
            className="p-3 text-center text-ink-400"
            data-testid="storyboard-empty"
          >
            Add a visual clip to the timeline.
          </div>
        )}
        {shots.map((clip, i) => {
          const selected = clip.id === selectedClipId
          return (
            <article
              key={clip.id}
              data-testid={`storyboard-card-${clip.id}`}
              className={`border-l-2 transition-colors ${
                selected ? 'border-brand' : 'border-transparent hover:border-ink-600'
              }`}
            >
              <button
                type="button"
                onClick={() => jumpTo(clip)}
                className="flex w-full items-stretch gap-0 text-left"
                aria-pressed={selected}
                title={`Jump to ${clip.name} (${clip.kind}), ${fmt(clip.start)} → ${fmt(clip.start + clip.duration)} (${clip.duration.toFixed(1)}s), ${trackName(clip.trackId)}`}
              >
                <span className="min-w-0 flex-1 px-2 py-1.5">
                  <span className="flex items-center gap-1.5">
                    <span className="tabular-nums text-ink-400">
                      S{i + 1}
                    </span>
                    <span className="sr-only">{clip.kind}</span>
                    <span className="truncate font-medium text-ink-100">{clip.name}</span>
                  </span>
                  <span className="mt-1 block tabular-nums text-ink-400">
                    {fmt(clip.start)} → {fmt(clip.start + clip.duration)}
                    {clip.kind === 'compound' && clip.nestedClipCount != null
                      ? `, ${clip.nestedClipCount} nested`
                      : ''}
                  </span>
                </span>
              </button>
              <div className="px-2 pb-2">
                <textarea
                  data-testid={`storyboard-note-${clip.id}`}
                  value={clip.notes ?? ''}
                  onChange={(e) => setClipNotes(clip.id, e.target.value)}
                  aria-label={`Notes for shot ${i + 1}: ${clip.name}`}
                  placeholder="Shot notes"
                  rows={2}
                  className="w-full resize-none rounded border border-ink-800 bg-ink-900/70 px-1.5 py-1 text-xs leading-snug text-ink-200 placeholder:text-ink-400 focus:border-brand/60 focus:outline-none"
                />
                {clip.kind === 'compound' && clip.sourceSequenceId && (
                  <button
                    type="button"
                    data-testid={`storyboard-open-${clip.id}`}
                    onClick={() => openSequence(clip.sourceSequenceId!)}
                    className="mt-1 flex items-center gap-2 rounded px-2 py-2 text-ink-200 hover:bg-ink-800"
                  >
                    <FolderOpen size={14} /> Open nested sequence
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
