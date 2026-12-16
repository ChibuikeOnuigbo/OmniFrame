import { createPortal } from 'react-dom'
import { Film, Gauge, Trash2, X } from 'lucide-react'
import { clearPreview, eraseLocalPreviews, keepLocalPreviews, MAX_PREVIEW_SECONDS, renderPreview, useLocalPreviews, usePreviewCache } from '../lib/previewCache'
import { usePerformanceSettings } from '../lib/performanceSettings'
import { useEditor } from '../store'
import type { Clip } from '../types'

export function PreviewCacheMenu({ clip, close, onSlowMotion }: { clip: Clip; close: () => void; onSlowMotion: (clip: Clip) => void }) {
  const { range, progress } = usePreviewCache()
  const blocked = usePerformanceSettings(s => s.exporting)
  const full = useEditor(s => s.previewQuality === 'full')
  const is3D = useEditor(s => s.is3DMode)
  const camera = useEditor(s => s.activeBlenderMode === 'camera')
  const marks = useEditor(s => s.exportRange)
  const visual = useEditor(s => s.tracks.some(t => t.id === clip.trackId && t.type === 'video' && !t.hidden))
  if ((is3D && !camera) || !visual) return null
  const canMark = marks && (marks.in !== clip.start || marks.out !== clip.start + clip.duration)
  const style = 'flex h-9 items-center gap-2.5 w-full font-medium px-2.5 rounded-lg hover:bg-brand/20 hover:text-brand-200 text-left disabled:opacity-50'
  return <>
    <button type="button" role="menuitem" data-testid="ctx-render-preview" className={style}
      disabled={blocked || progress !== null || full}
      title={full ? 'Choose a lower preview quality to use rendered previews.' :
        'Cache all visible layers over this clip for playback. Edits clear the cache. Exports use original media.'}
      onClick={() => { close(); void renderPreview(clip.id) }}>
      <Film size={14} />
      {range ? 'Replace preview' : is3D ? 'Render camera preview' : 'Render preview'}{clip.duration > MAX_PREVIEW_SECONDS && ' (first 60s)'}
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
    {range && <button type="button" role="menuitem" data-testid="ctx-clear-preview" className={style}
      onClick={() => { clearPreview(); close() }}>
      <Trash2 size={14} />Clear preview
    </button>}
  </>
}

export function PreviewLine({ clip }: { clip: Clip }) {
  const range = usePreviewCache(s => s.enabled ? s.range : null)
  if (!range || clip.hidden || clip.kind === 'audio' || (!range.marked && range.clipId !== clip.id) || clip.duration <= 0) return null
  const start = Math.max(0, range.start - clip.start)
  const end = Math.min(clip.duration, range.end - clip.start)
  if (end <= start) return null
  return <span role="img" aria-label="Rendered preview" data-testid="preview-range"
    style={{ left: (start / clip.duration * 100) + '%', width: ((end - start) / clip.duration * 100) + '%' }}
    className="pointer-events-none absolute bottom-0 left-0 z-10 h-0.5 bg-emerald-400" />
}

export function PreviewProgress() {
  const progress = usePreviewCache(s => s.progress)
  const error = usePreviewCache(s => s.error)
  if (progress === null && !error) return null
  return createPortal(
    <div className="fixed z-[130] bottom-4 right-4 max-w-[90vw] flex items-center gap-3 rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-xs text-ink-100 shadow-xl">
      <span role="status">{error || 'Rendering preview ' + Math.round((progress ?? 0) * 100) + '%'}</span>
      <button type="button" className="p-1 hover:text-brand-200" data-testid="preview-cancel"
        aria-label={error ? 'Dismiss preview error' : 'Cancel preview render'} onClick={clearPreview}><X size={16} /></button>
    </div>, document.body)
}

export function PreviewCacheSettings() {
  const { range, enabled } = usePreviewCache()
  const full = useEditor(s => s.previewQuality === 'full')
  const { keep, status } = useLocalPreviews()
  const notice = {
    idle: '', saving: 'Saving preview…', saved: 'Saved on this device', restoring: 'Loading preview…',
    unsaved: 'Save the project to keep its preview.', unavailable: 'Preview storage unavailable. You can still edit and play.',
    cleared: 'Saved previews removed.', deleteFailed: 'Could not remove saved previews. Try again.',
  }[status]
  const size = range && (range.bytes < 1048576
    ? Math.ceil(range.bytes / 1024) + ' KiB' : (range.bytes / 1048576).toFixed(1) + ' MiB')
  return <>
    <label className="flex cursor-pointer items-center justify-between gap-2 text-ink-100"
      title="Store up to eight saved project previews on this device (256 MiB total). Turning this off deletes them.">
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
      <span className="text-ink-300">{range.width}×{range.height} · {range.fps} fps · {size}</span>
      <button type="button" className="ml-auto rounded border border-ink-600 px-2 py-1 hover:bg-ink-700" onClick={clearPreview}>Clear</button>
    </div>}
  </>
}
