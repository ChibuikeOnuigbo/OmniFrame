import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Layers, Lock, X } from 'lucide-react'
import { useEditor } from '../store'
import { trackShortCode } from '../lib/trackLabels'
import { DEPTHS, isTrackDepth, spreadDepths } from '../lib/trackDepth'
import { usePerformanceSettings } from '../lib/performanceSettings'

export function DepthControls({ button }: { button: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const tracks = useEditor(s => s.tracks)
  const clips = useEditor(s => s.clips)
  const time = useEditor(s => open ? s.playhead : 0)
  const keyed = useEditor(s => !!s.sceneCamera?.keys.length)
  const exporting = usePerformanceSettings(s => s.exporting)
  const set = useEditor(s => s.setTrackDepths)
  const move = useEditor(s => s.addCameraMove)
  const layers = useMemo(() => {
    if (!open) return []
    const populated = new Set(clips.filter(c => !c.hidden).map(c => c.trackId))
    return tracks.filter(t => t.type === 'video' && !t.hidden && populated.has(t.id))
  }, [open, tracks, clips])
  const active = tracks.some(t => t.sceneDepth && t.type === 'video')
  const dismiss = () => { setOpen(false); trigger.current?.focus() }
  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const outside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])
  const action = 'min-h-8 rounded-md border border-ink-600 px-2 hover:bg-ink-700 disabled:opacity-40'
  return <>
    <button type="button" aria-label="Layer depth" aria-expanded={open} aria-controls={open ? id : undefined}
      ref={trigger} className={button + (active || open ? ' text-brand-300' : '')}
      onClick={() => setOpen(!open)} title="Layer depth and camera moves">
      <Layers size={15} />
    </button>
    {open && <div id={id} ref={panel} role="dialog" aria-label="Layer depth" tabIndex={-1}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') dismiss() }}
      className="scene-depth-panel absolute top-full mt-1 w-72 overflow-auto rounded-xl border border-ink-600 bg-ink-900 p-3 text-xs shadow-2xl outline-none">
      <header className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold text-white">Layer depth</h3>
        <button className={button} title="Close" aria-label="Close layer depth" onClick={dismiss}><X size={15} /></button>
      </header>
      {!layers.length ? <p>Add a clip to a visible video track.</p> : <fieldset disabled={exporting} className="min-w-0 space-y-2">
        {layers.map(t => {
          const code = trackShortCode(tracks, t.id)
          const clip = clips.find(c => c.trackId === t.id && !c.hidden && c.start <= time && c.start + c.duration > time)
          return <label key={t.id} className="flex items-center gap-2">
            {t.locked && <Lock size={12} />}
            <span className="min-w-0 flex-1 truncate" title={clip?.name ?? t.name}>
              <span className="mr-2 text-ink-300">{code}</span>{clip?.name ?? t.name}
            </span>
            <select disabled={t.locked} aria-label={code + ' depth'} title="Distance from the background towards the camera"
              className="h-8 rounded border border-ink-600 bg-ink-850 px-2 text-white disabled:opacity-50"
              value={t.sceneDepth ?? 0} onChange={e => {
                const depth = Number(e.target.value)
                if (isTrackDepth(depth)) set([{ id: t.id, depth }])
              }}>
              {DEPTHS.map(depth => <option key={depth} value={depth}>{depth ? depth + '%' : 'Base'}</option>)}
            </select>
          </label>
        })}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={action} disabled={layers.length < 2 || layers.some(t => t.locked)}
            onClick={() => set(spreadDepths(layers))}>Spread layers</button>
          <button type="button" className={action} disabled={!layers.some(t => !t.locked && t.sceneDepth)}
            onClick={() => set(layers.map(t => ({id: t.id, depth: 0})))}>Reset depth</button>
        </div>
        {!keyed && <div className="border-t border-ink-700 pt-3">
          <h4 className="mb-2 text-ink-300">Camera move</h4>
          <div className="grid grid-cols-3 gap-1">
            {(['left', 'push', 'right'] as const).map((item, i) => <button type="button" className={action} key={item}
              onClick={() => { move(item); dismiss() }}>{['Slide left', 'Push in', 'Slide right'][i]}</button>)}
          </div>
        </div>}
      </fieldset>}
    </div>}
  </>
}
