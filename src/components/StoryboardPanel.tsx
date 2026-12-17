import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, ScanLine } from 'lucide-react'
import { useEditor } from '../store'
import type { Clip } from '../types'
import { markerColorHex } from '../lib/markers'
import { findHardCuts } from '../lib/shotDetection'

/**
 * Storyboard (Krita Storyboard-docker model + Hyperframes "plan the plan"):
 * one card per timeline shot, in playback order, with a per-shot note saved
 * on the clip itself. Planning surface only — notes never render into output.
 */

function fmt(t: number): string {
  const tenths = Math.floor(Math.max(0, t) * 10 + 1e-7)
  const m = Math.floor(tenths / 600)
  const s = Math.floor(tenths / 10) % 60
  const d = tenths % 10
  return `${m}:${String(s).padStart(2, '0')}.${d}`
}

function CutMarkers({ clip }: { clip: Clip }) {
  const asset = useEditor(s => s.assets.find(a => a.id === clip.assetId))
  const generation = useEditor(s => s.projectGeneration)
  const sequence = useEditor(s => s.activeSequenceId)
  const fps = useEditor(s => s.projectFps)
  const job = useRef<AbortController | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setBusy(false)
    setMessage('')
    return () => { job.current?.abort() }
  }, [asset, clip.start, clip.duration, clip.inPoint, clip.speedCurve, generation, sequence, fps])

  if (asset?.kind !== 'video' || !asset.url || asset.imageSequence) return null

  async function scan() {
    if (!asset || job.current) return
    const controller = new AbortController()
    job.current = controller
    const { signal } = controller
    const timer = setTimeout(() => controller.abort(new DOMException('Scan timed out. Try a shorter clip.', 'TimeoutError')), 120000)
    setBusy(true)
    setMessage('Opening video…')
    try {
      const offsets = await findHardCuts(clip, asset.url, fps, signal, setMessage)
      signal.throwIfAborted()
      const state = useEditor.getState()
      const current = state.clips.find(c => c.id === clip.id)
      if (state.projectGeneration !== generation || state.activeSequenceId !== sequence ||
          state.selectedClipId !== clip.id || current !== clip || !state.assets.includes(asset) ||
          state.projectFps !== fps || state.inInteraction) {
        setMessage('The edit changed. Scan again.')
        return
      }
      const notes = 'Hard cut detected by OmniFrame'
      // A browser seek may land one frame either side of the cut on
      // successive scans. Match only detector markers, even at the same time.
      const tolerance = Math.max(1 / fps, Math.min(2 / fps, 1 / 12)) + 1e-6
      const markers = offsets.map(offset => clip.start + offset)
        .filter(time => !state.markers.some(m => !m.clipId && m.notes === notes && Math.abs(m.time - time) <= tolerance))
        .map(time => ({ time, label: 'Hard cut', notes, kind: 'section' as const, color: markerColorHex(undefined, 'section') }))
      const added = state.addMarkersBulk(markers).length
      setMessage(added ? `Added ${added} timeline ${added === 1 ? 'marker' : 'markers'}.`
        : offsets.length ? 'Cuts already marked.' : 'No hard cuts found.')
    } catch (error) {
      if (signal.aborted) {
        setMessage(signal.reason.name === 'TimeoutError' ? signal.reason.message : 'Scan canceled.')
      } else {
        setMessage(error instanceof Error && error.message.length < 90 ? error.message : 'Could not scan. Try a local video file.')
      }
    } finally {
      clearTimeout(timer)
      job.current = null
      setBusy(false)
    }
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        data-testid="storyboard-mark-cuts"
        title="Scan the selected source video for hard cuts and add timeline markers. Undo removes the group."
        onClick={() => busy ? job.current?.abort() : void scan()}
        className="flex items-center gap-1.5 rounded bg-ink-800 px-2 py-1.5 text-ink-100 hover:bg-ink-700"
      >
        <ScanLine size={14} /> {busy ? 'Cancel scan' : 'Mark hard cuts'}
      </button>
      <span role="status" data-testid="storyboard-cut-status" className="text-ink-300">{message}</span>
    </div>
  )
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
                {selected && clip.kind === 'video' && <CutMarkers clip={clip} />}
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
