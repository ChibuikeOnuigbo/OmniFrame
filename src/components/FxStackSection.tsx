import { useEffect, useState } from 'react'
import { ArrowUp, ArrowDown, ChevronDown, ChevronRight, Copy, Diamond, Eye, EyeOff, Plus, Shapes, TimerReset, Trash2 } from 'lucide-react'
import { useEditor } from '../store'
import type { Clip } from '../types'
import { PanelSection } from './PanelSection'
import { paramsForPatch, fxCatalogById } from '../lib/effectCatalog'
import { FX_MIN_DUR } from '../lib/fxInstances'
import { DEFAULT_EFFECT_MASK } from '../lib/effectMask'

/**
 * Effect Stack — the CapCut-style list of effect instances dropped ONTO the
 * selected clip. The dropdown shows ALL of them; expanding any row exposes
 * every property: all editable, all numeric properties keyframeable (◆ sets
 * a key at the playhead, again removes it). Deleting here, from the timeline
 * bar's context menu or with Del/Backspace all flow through one undo stack.
 */
export function FxStackSection({ clip }: { clip: Clip }) {
  const playhead = useEditor((s) => s.playhead)
  const activeFx = useEditor((s) => s.activeFx)
  const setActiveFx = useEditor((s) => s.setActiveFx)
  const updateFxParams = useEditor((s) => s.updateFxParams)
  const setFxKey = useEditor((s) => s.setFxKey)
  const removeFxKey = useEditor((s) => s.removeFxKey)
  const toggleFxEnabled = useEditor((s) => s.toggleFxEnabled)
  const duplicateFxInstance = useEditor((s) => s.duplicateFxInstance)
  const removeFxInstance = useEditor((s) => s.removeFxInstance)
  const beginHistory = useEditor((s) => s.beginHistory)
  const endHistory = useEditor((s) => s.endHistory)
  const setLeftTab = useEditor((s) => s.setLeftTab)
  const setClipProp = useEditor((s) => s.setClipProp)
  const requestRightSection = useEditor((s) => s.requestRightSection)
  const [openId, setOpenId] = useState<string | null>(activeFx?.clipId === clip.id ? activeFx.fxId : null)

  useEffect(() => { if (activeFx?.clipId === clip.id) setOpenId(activeFx.fxId) }, [activeFx?.clipId, activeFx?.fxId, clip.id])
  const insts = clip.fxInstances || []
  const allowed = clip.kind === 'compound' || clip.kind === 'image' || clip.kind === 'video'
  const localT = playhead - clip.start
  if (!allowed && !insts.length) return null

  return (
    <PanelSection
      title="FX Stack"
      testId="fxstack"
      defaultOpen={insts.length > 0}
    >
      <div className="space-y-1.5" data-testid="fxstack-list">
        {!allowed && (
          <p className="text-[11px] text-ink-300" data-testid="fxstack-not-allowed">
            Select a video, image or compound clip to add effects.
          </p>
        )}
        {insts.map((inst, index) => {
          const open = openId === inst.id
          const isActive = activeFx?.fxId === inst.id && activeFx?.clipId === clip.id
          const inside = localT >= inst.inP && localT < inst.inP + inst.duration
          const keyT = Math.max(0, Math.min(inst.duration - 1e-4, localT - inst.inP))
          const params = paramsForPatch(inst.params)
          return (
            <div
              key={inst.id}
              data-testid={`fxstack-item-${inst.id}`}
              className={`border-b pb-1 ${isActive ? 'border-brand' : 'border-ink-700'}`}
            >
              <button
                type="button"
                data-testid={`fxstack-toggleopen-${inst.id}`}
                aria-expanded={open}
                aria-label={open ? `Collapse ${inst.name}` : `Expand ${inst.name}`}
                title={open ? `${inst.name} — ${fxCatalogById(inst.catalogId)?.trace || 'OmniFrame engine'}` : inst.name}
                onClick={() => {
                  setOpenId(open ? null : inst.id)
                  setActiveFx({ clipId: clip.id, fxId: inst.id })
                }}
                className="flex min-h-8 w-full items-center gap-1 rounded text-left text-xs font-medium text-ink-100 hover:bg-ink-800"
              >
                {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
                <span className="min-w-0 break-words">{inst.name}</span>
              </button>
              <div className="flex flex-wrap items-center justify-end">
                <span className="mr-auto text-[11px] tabular-nums text-ink-400" data-testid={`fxstack-range-${inst.id}`}>
                  {inst.inP.toFixed(1)}–{(inst.inP + inst.duration).toFixed(1)}s
                </span>
                <div className="flex shrink-0">
                  {insts.length > 1 && ([-1, 1] as const).map(direction => (
                    <button key={direction} type="button" aria-label={`Move ${inst.name} ${direction < 0 ? 'up' : 'down'}`}
                      disabled={direction < 0 ? index === 0 : index === insts.length - 1}
                      onClick={() => useEditor.getState().moveFxInstance(clip.id, inst.id, direction)}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded text-ink-300 hover:bg-ink-800 disabled:opacity-25">
                      {direction < 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid={`fxstack-enable-${inst.id}`}
                    aria-label={inst.enabled ? `Disable ${inst.name}` : `Enable ${inst.name}`}
                    onClick={() => toggleFxEnabled(clip.id, inst.id)}
                    className="grid h-7 w-7 place-items-center rounded text-ink-300 hover:bg-ink-800"
                  >
                    {inst.enabled ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button
                    type="button"
                    data-testid={`fxstack-dup-${inst.id}`}
                    aria-label={`Duplicate ${inst.name}`}
                    onClick={() => duplicateFxInstance(clip.id, inst.id)}
                    className="grid h-7 w-7 place-items-center rounded text-ink-300 hover:bg-ink-800"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    data-testid={`fxstack-del-${inst.id}`}
                    aria-label={`Delete ${inst.name}`}
                    onClick={() => removeFxInstance(clip.id, inst.id)}
                    className="grid h-7 w-7 place-items-center rounded text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {open && (
                <div className="space-y-2.5 py-2" data-testid={`fxstack-params-${inst.id}`}>
                  {!inside && (
                    <p role="status" className="text-[11px] text-amber-300">
                      Playhead outside effect. New keys snap to the nearest edge.
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-ink-300" data-testid={`fxstack-range-inputs-${inst.id}`}>
                    <label className="min-w-0">
                      In (s)
                      <input
                        type="number" min={0} max={Math.max(0, clip.duration - FX_MIN_DUR)} step={0.05}
                        value={Number(inst.inP.toFixed(2))}
                        aria-label="Effect in point (seconds into the clip)"
                        onFocus={() => beginHistory()}
                        onBlur={() => endHistory()}
                        onChange={(e) => useEditor.getState().setFxRange(clip.id, inst.id, Number(e.target.value), undefined)}
                        className="mt-1 h-7 w-full rounded border border-ink-700 bg-ink-900 px-1 tabular-nums text-ink-100"
                      />
                    </label>
                    <label className="min-w-0">
                      Length (s)
                      <input
                        type="number" min={FX_MIN_DUR} max={clip.duration} step={0.05}
                        value={Number(inst.duration.toFixed(2))}
                        aria-label="Effect length (seconds)"
                        onFocus={() => beginHistory()}
                        onBlur={() => endHistory()}
                        onChange={(e) => useEditor.getState().setFxRange(clip.id, inst.id, undefined, Number(e.target.value))}
                        className="mt-1 h-7 w-full rounded border border-ink-700 bg-ink-900 px-1 tabular-nums text-ink-100"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" data-testid={`fxstack-actions-${inst.id}`}>
                    <button
                      type="button"
                      data-testid={`fxstack-region-${inst.id}`}
                      title="Limit the combined effect stack to shape, text, or drawn regions"
                      onClick={() => {
                        if (!clip.adjustmentMask) setClipProp(clip.id, { adjustmentMask: { ...DEFAULT_EFFECT_MASK, regions: DEFAULT_EFFECT_MASK.regions?.map((region) => ({ ...region })) } })
                        requestRightSection('effect-mask')
                      }}
                      className={`flex h-7 flex-auto items-center justify-center gap-1 rounded border px-1 text-[11px] ${clip.adjustmentMask ? 'border-cyan-600 bg-cyan-950/40 text-cyan-200' : 'border-ink-700 text-ink-300 hover:border-cyan-600'}`}
                    >
                      <Shapes size={14} /> Region
                    </button>
                    {typeof inst.params.burstFx === 'string' && (
                      <button
                        type="button"
                        data-testid={`fxstack-fit-cycle-${inst.id}`}
                        title="Fit the effect length to one active cycle"
                        onClick={() => {
                          const cycle = typeof inst.params.burstCycle === 'number' ? inst.params.burstCycle : 1
                          const speed = typeof inst.params.burstSpeed === 'number' ? inst.params.burstSpeed : 1
                          useEditor.getState().setFxRange(clip.id, inst.id, undefined, Math.max(FX_MIN_DUR, cycle / Math.max(0.1, speed)))
                        }}
                        className="flex h-7 flex-auto items-center justify-center gap-1 rounded border border-ink-700 px-1 text-[11px] text-ink-300 hover:border-amber-500 hover:text-amber-200"
                      >
                        <TimerReset size={14} /> Fit 1×
                      </button>
                    )}
                  </div>
                  {params.map((pd) => {
                    const raw = inst.params[pd.key]
                    const keys = inst.keys?.[pd.key] || []
                    const hasKeyHere = keys.some((k) => Math.abs(k.t - keyT) < 1e-4)
                    if (pd.kind === 'color') {
                      return (
                        <label key={pd.key} className="flex items-center justify-between gap-2 text-xs text-ink-300">
                          <span className="min-w-0 break-words">{pd.label}</span>
                          <input
                            type="color"
                            data-testid={`fxstack-color-${inst.id}-${pd.key}`}
                            value={String(raw ?? '#ffffff')}
                            onChange={(e) => updateFxParams(clip.id, inst.id, { [pd.key]: e.target.value })}
                            className="h-7 w-16 shrink-0 cursor-pointer rounded border border-ink-700 bg-transparent"
                          />
                        </label>
                      )
                    }
                    if (pd.kind === 'select') {
                      return (
                        <label key={pd.key} className="block text-xs text-ink-300">
                          {pd.label}
                          <select
                            data-testid={`fxstack-select-${inst.id}-${pd.key}`}
                            value={String(raw ?? pd.options?.[0] ?? '')}
                            onChange={(e) => updateFxParams(clip.id, inst.id, { [pd.key]: e.target.value })}
                            className="mt-1 h-8 w-full rounded border border-ink-700 bg-ink-900 px-1 text-xs text-ink-100"
                          >
                            {(pd.options || []).map((o) => (
                              <option key={o} value={o}>{o}</option>
                            ))}
                          </select>
                        </label>
                      )
                    }
                    const v = typeof raw === 'number' ? raw : Number(raw) || 0
                    return (
                      <div key={pd.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2" data-testid={`fxstack-param-${inst.id}-${pd.key}`}>
                        <span className="min-w-0 break-words text-xs text-ink-300">{pd.label}</span>
                        <button
                          type="button"
                          aria-pressed={hasKeyHere}
                          data-testid={`fxstack-key-${inst.id}-${pd.key}`}
                          aria-label={hasKeyHere ? `Remove ${pd.label} keyframe here` : `Keyframe ${pd.label} at playhead`}
                          title={hasKeyHere ? 'Remove keyframe at playhead' : `Keyframe at playhead (${keys.length} keys)`}
                          onClick={() => {
                            if (hasKeyHere) removeFxKey(clip.id, inst.id, pd.key, keyT)
                            else setFxKey(clip.id, inst.id, pd.key, keyT, v)
                          }}
                          className={`grid h-7 w-7 place-items-center justify-self-end rounded hover:bg-ink-800 ${keys.length ? 'text-brand-300' : 'text-ink-400 hover:text-white'}`}
                        >
                          <Diamond size={13} fill={hasKeyHere ? 'currentColor' : 'none'} />
                        </button>
                        <input
                          type="range"
                          min={pd.min ?? 0}
                          max={pd.max ?? 1}
                          step={pd.step ?? 0.01}
                          value={v}
                          aria-label={pd.label}
                          onPointerDown={() => beginHistory()}
                          onPointerUp={() => endHistory()}
                          onChange={(e) => updateFxParams(clip.id, inst.id, { [pd.key]: Number(e.target.value) })}
                          className="of-range w-full min-w-0"
                        />
                        <input
                          type="number"
                          min={pd.min ?? 0}
                          max={pd.max ?? 1}
                          step={pd.step ?? 0.01}
                          value={Number(v.toFixed(3))}
                          aria-label={`${pd.label} value`}
                          onChange={(e) => updateFxParams(clip.id, inst.id, { [pd.key]: Number(e.target.value) })}
                          className="h-7 w-[4.5rem] rounded border border-ink-700 bg-ink-900 px-1 text-right text-[11px] tabular-nums text-ink-100"
                        />
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
        {allowed && (
          <button
            type="button"
            data-testid="fxstack-add"
            onClick={() => setLeftTab('effects')}
            className="flex h-8 w-full items-center justify-center gap-1 rounded-md border border-ink-700 bg-ink-800 text-xs text-ink-100 hover:bg-ink-700"
          >
            <Plus size={14} />
            <span data-testid={!insts.length ? 'fxstack-empty' : undefined}>Add effect</span>
          </button>
        )}
      </div>
    </PanelSection>
  )
}
