import { createPortal } from 'react-dom'
import { Film, Gauge, Trash2, X } from 'lucide-react'
import { cancelPreview, clearPreview, removePreview, eraseLocalPreviews, keepLocalPreviews, MAX_PREVIEW_SECONDS, renderPreview, useLocalPreviews, usePreviewCache } from '../lib/previewCache'
import { usePerformanceSettings } from '../lib/performanceSettings'
import { useEditor } from '../store'
import { formatTimecode } from '../lib/time'
import type { Clip } from '../types'

export function PreviewCacheMenu({ clip, close, onSlowMotion }: { clip: Clip; close: () => void; onSlowMotion: (clip: Clip) => void }) {
  const { ranges, progress } = usePreviewCache()
  const blocked = usePerformanceSettings(s => s.exporting)
  const full = useEditor(s => s.previewQuality === 'full')
  const is3D = useEditor(s => s.is3DMode)
  const camera = useEditor(s => s.activeBlenderMode === 'camera')
  const marks = useEditor(s => s.exportRange)
  const visual = useEditor(s => s.tracks.some(t => t.id === clip.trackId && t.type === 'video' && !t.hidden))
  if ((is3D && !camera) || !visual) return null
  const end = clip.start + clip.duration
  const replace = ranges.some(r => r.start >= clip.start && r.end <= Math.min(end, clip.start + MAX_PREVIEW_SECONDS))
  const { playhead, projectFps } = useEditor.getState()
  const visible = ranges.filter(r => r.marked ? r.start < end && r.end > clip.start : r.clipId === clip.id)
  const target = visible.find(r => r.start <= playhead && playhead < r.end) ?? visible[0]
  const canMark = marks && (marks.in !== clip.start || marks.out !== clip.start + clip.duration)
  const style = 'flex h-9 items-center gap-2.5 w-full font-medium px-2.5 rounded-lg hover:bg-brand/20 hover:text-brand-200 text-left disabled:opacity-50'
  return <>
    <button type="button" role="menuitem" data-testid="ctx-render-preview" className={style}
      disabled={blocked || progress !== null || full}
      title={full ? 'Choose a lower preview quality to use rendered previews.' :
        'Cache all visible layers over this clip for playback. Edits clear the cache. Exports use original media.'}
      onClick={() => { close(); void renderPreview(clip.id) }}>
      <Film size={14} />
      {replace ? 'Replace preview' : is3D ? 'Render camera preview' : 'Render preview'}{clip.duration > MAX_PREVIEW_SECONDS && ' (first 60s)'}
    </button>
    {canMark && <button type="button" role="menuitem" data-testid="ctx-render-marked" className={style}
      disabled={blocked || progress !== null || full}
      title="Render the marked In/Out range across all visible tracks for playback."
      onClick={() => { close(); void renderPreview(clip.id, true) }}>
      <Film size={14} />Render In/Out preview{marks.out - marks.in > MAX_PREVIEW_SECONDS && ' (first 60s)'}
    </button>}
    {!is3D && clip.kind === 'video' && <button type="button" role="menuitem" data-testid="ctx-slow-motion" className={style}
      disabled={blocked || progress !== null} onClick={() => { onSlowMotion(clip); close() }}>
      <Gauge size={14} />Slow motion…
    </button>}
    {target && <button type="button" role="menuitem" data-testid="ctx-clear-preview" className={style}
      disabled={progress !== null}
      title={formatTimecode(target.start, projectFps) + ' – ' + formatTimecode(target.end, projectFps)}
      onClick={() => { removePreview(target); close() }}>
      <Trash2 size={14} />Clear preview{visible.length > 1 && ' at ' + formatTimecode(target.start, projectFps)}
    </button>}
  </>
}

export function PreviewLine({ clip }: { clip: Clip }) {
  const ranges = usePreviewCache(s => s.enabled ? s.ranges : null)
  if (!ranges?.length || clip.hidden || clip.kind === 'audio' || clip.duration <= 0) return null
  return <>{ranges.map(range => {
    if (!range.marked && range.clipId !== clip.id) return null
    const start = Math.max(0, range.start - clip.start)
    const end = Math.min(clip.duration, range.end - clip.start)
    if (end <= start) return null
    return <span key={range.start + '/' + range.end} role="img" aria-label="Rendered preview" data-testid="preview-range"
      style={{ left: (start / clip.duration * 100) + '%', width: ((end - start) / clip.duration * 100) + '%' }}
      className="pointer-events-none absolute bottom-0 left-0 z-10 h-0.5 bg-emerald-400" />
  })}</>
}

export function PreviewProgress() {
  const progress = usePreviewCache(s => s.progress)
  const error = usePreviewCache(s => s.error)
  if (progress === null && !error) return null
  return createPortal(
    <div className="fixed z-[130] bottom-4 right-4 max-w-[90vw] flex items-center gap-3 rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-xs text-ink-100 shadow-xl">
      <span role="status">{error || 'Rendering preview ' + Math.round((progress ?? 0) * 100) + '%'}</span>
      <button type="button" className="p-1 hover:text-brand-200" data-testid="preview-cancel"
        aria-label={error ? 'Dismiss preview error' : 'Cancel preview render'} onClick={cancelPreview}><X size={16} /></button>
    </div>, document.body)
}

export function PreviewCacheSettings() {
  const { range, ranges, enabled, progress } = usePreviewCache()
  const fps = useEditor(s => s.projectFps)
  const full = useEditor(s => s.previewQuality === 'full')
  const { keep, status } = useLocalPreviews()
  const notice = {
    idle: '', saving: 'Saving preview…', saved: 'Saved on this device', restoring: 'Loading preview…',
    unsaved: 'Save the project to keep its preview.', unavailable: 'Preview storage unavailable. You can still edit and play.',
    cleared: 'Saved previews removed.', deleteFailed: 'Could not remove saved previews. Try again.',
  }[status]
  const bytes = ranges.reduce((sum, r) => sum + r.bytes, 0)
  const size = bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KiB' : (bytes / 1048576).toFixed(1) + ' MiB'
  return <>
    <label className="flex cursor-pointer items-center justify-between gap-2 text-ink-100"
      title="Keep up to eight sections per project and eight saved versions on this device (256 MiB total). Turning this off deletes them.">
      Keep previews on this device
      <input type="checkbox" data-testid="keep-local-previews" checked={keep}
        onChange={e => keepLocalPreviews(e.target.checked)} className="h-4 w-4 shrink-0 accent-brand" />
    </label>
    {(keep || notice) && <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span role="status" className="text-ink-300">{notice || 'Up to 256 MiB'}</span>
      {(keep || status === 'deleteFailed') && <button type="button" data-testid="erase-stored-previews"
        className="h-8 rounded border border-ink-600 px-2 hover:bg-ink-700" onClick={eraseLocalPreviews}>Clear saved previews</button>}
    </div>}
    {range && <div className="flex flex-wrap items-center gap-2 text-xs">
      <label className="inline-flex items-center gap-2">
        <input type="checkbox" disabled={full} checked={!full && enabled} data-testid="use-preview-cache"
          onChange={e => usePreviewCache.setState({ enabled: e.target.checked })} />
        {full ? 'Preview paused at full quality' : 'Use rendered preview'}
      </label>
      <span className="text-ink-300">{ranges.length === 1
        ? range.width + '×' + range.height + ' · ' + range.fps + ' fps' : ranges.length + ' sections'} · {size}</span>
      <button type="button" className="ml-auto rounded border border-ink-600 px-2 py-1 hover:bg-ink-700"
        disabled={progress !== null} onClick={clearPreview}>{ranges.length === 1 ? 'Clear' : 'Clear all'}</button>
      {ranges.length > 1 && <div className="w-full max-h-36 overflow-y-auto" data-testid="preview-sections">
        {ranges.slice().sort((a, b) => a.start - b.start).map(section => {
          const interval = formatTimecode(section.start, fps) + ' – ' + formatTimecode(section.end, fps)
          return <div className="flex flex-wrap items-center justify-between gap-1 border-t border-ink-700 py-1"
            key={section.start + '/' + section.end}>
            <button type="button" className="h-8 tabular-nums hover:text-brand-200" title="Go to start"
              onClick={() => { const s = useEditor.getState(); s.pause(); s.setPlayhead(section.start) }}>{interval}</button>
            <span className="text-ink-300">{section.width}×{section.height} · {section.fps} fps</span>
            <button type="button" className="rounded p-2 hover:bg-ink-700" aria-label={'Clear preview ' + interval}
              disabled={progress !== null} onClick={() => removePreview(section)}><Trash2 size={14} /></button>
          </div>
        })}
      </div>}
    </div>}
  </>
}
