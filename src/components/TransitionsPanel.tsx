import { isMotionTransition } from '../lib/motionTransitions'
import { PreviewSquare } from './PreviewSquare'
import { prepareDeviceModels } from '../lib/device3d'
import {prepareObjectAssets} from '../lib/object3d'
import {transitionThumbnail} from '../lib/transitionAssetCatalog'
import SegmentCarousel from './SegmentCarousel'
import { useEffect, useState } from 'react'
import { AlertCircle, Check, Clock, Play, Trash2 } from 'lucide-react'
import { useEditor } from '../store'
import type { Transition } from '../types'
import { TRANSITION_PRESETS, applyTransitionPreset, findTransitionPair, transitionCutHint, TRANSITION_MIN_DURATION, TRANSITION_MAX_DURATION, type TransitionPresetDef } from '../lib/transitionPresets'

// One tile per pillar (BrandBird-style sub-modes): selecting a pillar shows
// only its variants in an inner-scroll list, keeping the panel short.
// Glitch is NOT a transition anymore — it moved to the Effects tab where
// every property (intensity, style, scanlines, static, seed, rate) is
// editable and keyframeable. The pillar remains for legacy saved projects.
const PILLARS: { key: string; label: string; cats: TransitionPresetDef['category'][] }[] = [
  { key: 'device', label: 'Device 3D', cats: ['Device 3D'] },
  { key:'object',label:'Object 3D',cats:['Object 3D'] },
  { key: 'blur', label: 'Blur', cats: ['Blur'] },
  { key: 'dissolve', label: 'Dissolve', cats: ['Dissolve'] },
  { key: 'light', label: 'Light', cats: ['Light'] },
  { key: 'flicker', label: 'Flicker', cats: ['Flicker'] },
  { key: 'tv', label: 'TV', cats: ['TV'] },
  { key: 'overlay', label: 'Overlay', cats: ['Overlay'] },
  { key: 'scene', label: 'Scene', cats: ['Scene'] },
  { key: 'classic', label: 'Classic', cats: ['Wipe', 'Slide', 'Shapes', 'Zoom & Motion', 'Special'] },
]

export function TransitionsPanel() {
  const transitions = useEditor((s) => s.transitions || [])
  const removeTransition = useEditor((s) => s.removeTransition)
  const startVisualPreview = useEditor((s) => s.startVisualPreview)
  const [duration, setDuration] = useState(1.0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pillar, setPillar] = useState('blur')
  useEffect(() => {
    if (pillar === 'device') void prepareDeviceModels().catch(error => console.warn('Device model preload failed', error))
    if (pillar === 'object') void prepareObjectAssets().catch(error => console.warn('3D object assets could not load', error))
  }, [pillar])
  const [notice, setNotice] = useState<string | null>(null)
  const [placedMsg, setPlacedMsg] = useState<string | null>(null)

  const categories = PILLARS.find(pl => pl.key === pillar)!.cats
  const presets = TRANSITION_PRESETS.filter(p => categories.includes(p.category))
  const selectedPreset = presets.find(p => p.id === selectedId)

  const clampDuration = (d: number) => Math.min(TRANSITION_MAX_DURATION, Math.max(TRANSITION_MIN_DURATION, Math.round(d * 10) / 10))

  const previewTransition = (preset: TransitionPresetDef, durOverride?: number) => {
    const dur = durOverride ?? duration
    setPlacedMsg(null)
    const candidate = findTransitionPair(dur)
    if (!candidate) {
      setNotice(transitionCutHint(dur))
      return
    }
    setNotice(null)
    const startTime = Math.max(candidate.fromClip.start, candidate.cut - dur / 2)
    const transition: Transition = {
      id: 'visual-preview-transition',
      type: preset.id,
      fromClipId: candidate.fromClip.id,
      toClipId: candidate.toClip.id,
      trackId: candidate.fromClip.trackId,
      startTime,
      duration: dur,
      alignment: 'centered',
      enabled: true,
    }
    startVisualPreview({
      kind: 'transition',
      transition,
      label: `${preset.name}, ${candidate.fromClip.name} → ${candidate.toClip.name}`,
      startTime,
      endTime: startTime + dur,
    })
  }

  // Selecting a preset loads its BASE seconds into the duration control;
  // the user then raises/lowers it inside the 0.1–5s cap.
  const selectPreset = (preset: TransitionPresetDef) => {
    setSelectedId(preset.id)
    const base = clampDuration(preset.baseDuration)
    setDuration(base)
    previewTransition(preset, base)
  }

  const placeTransition = (preset: TransitionPresetDef) => {
    const result = applyTransitionPreset(preset.id, duration)
    if (!result.ok) {
      setPlacedMsg(null)
      setNotice(result.error || 'Could not place the transition.')
      return
    }
    setNotice(null)
    setPlacedMsg(`${preset.name} · ${result.from?.name} → ${result.to?.name}`)
  }

  const previewPlacedTransition = (transition: Transition) => {
    setNotice(null)
    startVisualPreview({
      kind: 'range-playback',
      label: `${transition.type.replace(/_/g, ' ')}, placed transition`,
      startTime: transition.startTime,
      endTime: transition.startTime + transition.duration,
    })
  }

  return (
    <div data-testid="transitions-panel" className="of-transition-controls p-3 text-xs text-ink-200 select-none space-y-3">
      <div className="space-y-2 border-b border-ink-800 pb-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="transition-duration" className="flex items-center gap-1.5 font-medium text-ink-200">
            <Clock size={13} aria-hidden="true" /> Duration
          </label>
          <output htmlFor="transition-duration" data-testid="transition-duration-value" className="text-xs tabular-nums text-ink-100">{duration.toFixed(1)}s</output>
        </div>
        <input
          id="transition-duration"
          type="range"
          data-testid="transition-duration-slider"
          min={TRANSITION_MIN_DURATION}
          max={TRANSITION_MAX_DURATION}
          step={0.1}
          value={duration}
          onChange={(e) => setDuration(clampDuration(Number(e.target.value)))}
          className="of-range w-full accent-fuchsia-400"
          aria-label="Transition duration in seconds (0.1 to 5)"
          aria-describedby="transition-duration-description"
          title={`Requires ${(duration / 2).toFixed(2)}s of footage on each side of the cut${selectedPreset ? `. Preset duration: ${selectedPreset.baseDuration}s.` : '.'}`}
        />
        <div className="of-duration-options grid grid-cols-6 gap-1" role="group" aria-label="Duration shortcuts">
          {[0.5, 1.0, 1.5, 2.0, 3.0, 5.0].map((d) => (
            <button
              key={d}
              type="button"
              data-testid={`transition-dur-${d}`}
              aria-pressed={duration === d}
              onClick={() => setDuration(d)}
              className={`h-[26px] rounded text-[11px] tabular-nums whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                duration === d ? 'bg-brand/20 text-brand-100 font-semibold' : 'bg-ink-850 text-ink-300 hover:bg-ink-800 hover:text-white'
              }`}
            >
              {d}s
            </button>
          ))}
        </div>
        <p className="sr-only" id="transition-duration-description" data-testid="transition-requirement">
          Requires {(duration / 2).toFixed(2)}s of footage on each side of the cut.
          {selectedPreset && <span data-testid="transition-base-loaded"> Preset base {selectedPreset.baseDuration}s.</span>}
        </p>
      </div>

      {notice && (
        <div data-testid="transition-preview-notice" className="flex items-start gap-1.5 p-2 rounded-md bg-amber-950/30 border border-amber-900/70 text-amber-200 text-[11px]" role="status">
          <AlertCircle size={13} className="mt-px shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {placedMsg && (
        <div data-testid="transition-placed-notice" className="flex items-start gap-1.5 p-2 rounded-md bg-emerald-950/30 border border-emerald-900/70 text-emerald-200 text-[11px]" role="status">
          <Check size={13} className="mt-px shrink-0" />
          <span>{placedMsg}</span>
        </div>
      )}

      <div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(66px,1fr))] gap-1" role="group" aria-label="Transition categories">
          {PILLARS.map((pl) => {
            const count = TRANSITION_PRESETS.filter((p) => pl.cats.includes(p.category)).length
            return (
              <button
                key={pl.key}
                type="button"
                data-testid={`transition-pillar-${pl.key}`}
                aria-pressed={pillar === pl.key}
                aria-description={`${count} presets`}
                title={`${pl.label} · ${count} presets`}
                onClick={() => setPillar(pl.key)}
                className={`min-h-8 min-w-0 rounded px-1.5 py-1 text-[11px] font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  pillar === pl.key ? 'bg-brand/20 text-brand-100 font-semibold' : 'bg-ink-850 text-ink-300 hover:bg-ink-800 hover:text-white'
                }`}
              >
                {pl.label}
              </button>
            )
          })}
        </div>
        <div className="mt-1.5">
          <SegmentCarousel
            ariaLabel={`${pillar} presets`}
            testId={`pillar-carousel-${pillar}`}
            segments={presets.map((p) => ({ id: p.id, label: p.name }))}
            value={selectedPreset?.id || presets[0]?.id || ''}
            onChange={(id) => {
              const p = TRANSITION_PRESETS.find((x) => x.id === id)
              if (p) selectPreset(p)
            }}
          />
        </div>
        <div data-testid="transition-variant-list" className="mt-2 grid grid-cols-2 gap-2 max-h-[430px] overflow-y-auto">
          {presets.map((preset) => (
            <PreviewSquare key={preset.id} id={`transition-card-${preset.id}`} name={preset.name}
              motion={isMotionTransition(preset.id) ? preset.id : undefined}
              image={transitionThumbnail(preset.id) || '/assets/effect-subjects/landscape.jpg'}
              preview={() => selectPreset(preset)} add={() => placeTransition(preset)} />
          ))}
        </div>
      </div>

      {transitions.length > 0 && (
        <div className="pt-2 border-t border-ink-800">
          <h3 className="mb-1.5 font-medium text-ink-200" title={`${transitions.length} placed transitions`}>On timeline</h3>
          <div className="space-y-1">
            {transitions.map((transition) => (
              <div
                key={transition.id}
                data-testid={`placed-transition-${transition.id}`}
                className="flex items-center justify-between px-2 py-1.5 rounded bg-ink-900/60 border border-ink-800 text-[11px]"
              >
                <button
                  type="button"
                  data-testid={`preview-existing-transition-${transition.id}`}
                  onClick={() => previewPlacedTransition(transition)}
                  className="min-w-0 flex-1 truncate pr-2 text-left"
                  title="Play this placed transition from its start"
                >
                  <span className="font-medium text-ink-200 capitalize">{transition.type.replace(/_/g, ' ')}</span>
                  <span className="text-ink-500 text-[10px] ml-1.5 font-mono">({transition.duration}s @ {transition.startTime.toFixed(2)}s)</span>
                </button>
                <button
                  type="button"
                  data-testid={`preview-transition-btn-${transition.id}`}
                  onClick={() => previewPlacedTransition(transition)}
                  className="mr-1 grid h-6 w-6 shrink-0 place-items-center rounded text-brand-300 hover:bg-brand/20"
                  title="Preview this placed transition"
                  aria-label={`Preview placed ${transition.type.replace(/_/g, ' ')} transition`}
                >
                  <Play size={11} />
                </button>
                <button
                  type="button"
                  title="Remove transition"
                  aria-label={`Remove ${transition.type.replace(/_/g, ' ')} transition`}
                  onClick={() => { setPlacedMsg(null); removeTransition(transition.id) }}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded text-ink-400 hover:text-red-400 transition-colors"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
