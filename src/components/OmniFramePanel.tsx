import React, { useEffect, useState } from 'react'
import {
  Scissors,
  Copy,
  Trash2,
  RotateCcw,
  Layers,
  Clock,
  Eye,
  Sliders,
  Move,
  PaintBucket,
  BoxSelect,
  Wand2,
  Crosshair,
} from 'lucide-react'
import { useEditor } from '../store'
import { omniPatchSource } from '../store/omniExtract'
import type { OmniframeScopeType } from '../types'
import { SelectionMaskSubTool } from './SelectionMaskSubTool'
import { RotoMaskSubTool } from './RotoMaskSubTool'

/**
 * The panel used to render every control at once, which made it read as a
 * wall of small icons. These are the sections it is split into; only the
 * active one renders.
 */
const PANEL_SECTIONS = [
  {
    id: 'segments',
    label: 'Segments',
    icon: BoxSelect,
    hint: 'Choose a clip or detected segment',
  },
  { id: 'select', label: 'Select', icon: Wand2, hint: 'Selection sub-tools: box, ellipse, lasso, brush' },
  { id: 'rotomask', label: 'Roto', icon: Crosshair, hint: 'Click to isolate a subject' },
  { id: 'transform', label: 'Position', icon: Sliders, hint: 'Position, scale and rotation' },
  { id: 'scope', label: 'Timing', icon: Clock, hint: 'Choose which frames use this position' },
  { id: 'actions', label: 'Actions', icon: Layers, hint: 'Duplicate, cut to track, remove, and verify' },
] as const

type PanelSection = (typeof PANEL_SECTIONS)[number]['id']

/** Renders children only when its section is the active one. */
function Section({ active, children }: { active: boolean; children: React.ReactNode }) {
  return active ? <>{children}</> : null
}

export function OmniFramePanel() {
  const clips = useEditor((s) => s.clips)
  const selectedClipId = useEditor((s) => s.selectedClipId)
  const playhead = useEditor((s) => s.playhead)
  const projectFps = useEditor((s) => s.projectFps)
  const omniframeCharacters = useEditor((s) => s.omniframeCharacters)
  const selectedCharacterId = useEditor((s) => s.selectedCharacterId)
  const setSelectedCharacterId = useEditor((s) => s.setSelectedCharacterId)
  const setOmniframeCharacterTransform = useEditor((s) => s.setOmniframeCharacterTransform)
  const evaluateCharacterTransformAtTime = useEditor((s) => s.evaluateCharacterTransformAtTime)
  const cutCharacterToNewTrack = useEditor((s) => s.cutCharacterToNewTrack)
  const duplicateCharacter = useEditor((s) => s.duplicateCharacter)
  const removeCharacterInfill = useEditor((s) => s.removeCharacterInfill)
  const deleteCharacter = useEditor((s) => s.deleteCharacter)
  const restoreCharacter = useEditor((s) => s.restoreCharacter)
  const ensureTrack = useEditor((s) => s.ensureTrack)
  const addClipToTrack = useEditor((s) => s.addClipToTrack)
  const loadAssetObjects = useEditor((s) => s.loadAssetObjects)
  const activeSubMode = useEditor((s) => s.activeSubMode)
  const openSubMode = useEditor((s) => s.openSubMode)
  const omniTransparentSelect = useEditor((s) => s.omniTransparentSelect)
  const omniSelectMainElement = useEditor((s) => s.omniSelectMainElement)
  const omniExtractCutout = useEditor((s) => s.omniExtractCutout)
  const omniSetPatchUnder = useEditor((s) => s.omniSetPatchUnder)

  const activeClip = clips.find((c) => c.id === selectedClipId) || clips[0]
  const selectedChar = omniframeCharacters.find((c) => c.id === selectedCharacterId) || omniframeCharacters[0]
  const currentFrame = Math.round(playhead * projectFps)
  const selection = useEditor(s => s.omniSelection)
  const patchSource = omniPatchSource(clips, selectedClipId)
  const patchUnderOn = !!patchSource?.omniBeforePatch
  const [selectionError, setSelectionError] = useState('')
  const selectImage = async (select: () => Promise<unknown>) => {
    setSelectionError('')
    try {
      await select()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setSelectionError(err instanceof Error ? err.message : 'Unable to read the image.')
    }
  }

  const handleAutoArrange = () => {
    const positions: Record<string, { x: number; y: number; scale: number }> = {
      char_light: { x: -30, y: 0, scale: 0.95 },
      char_l: { x: 40, y: 35, scale: 0.95 },
      char_mello: { x: 10, y: -10, scale: 0.95 },
      char_near: { x: 30, y: 20, scale: 0.95 },
      char_ryuk: { x: 60, y: -20, scale: 0.95 },
    }
    omniframeCharacters.forEach((c) => {
      const pos = positions[c.id] || { x: 0, y: 0, scale: 1 }
      setOmniframeCharacterTransform(c.id, pos, 'all')
    })
  }

  const range = selectedChar?.sectionRange ?? { start: 2, end: 5 }
  const [section, setSection] = useState<PanelSection>('segments')
  const [draft, setDraft] = useState<{ id: string; value: string } | null>(null)
  useEffect(() => {
    setSection(activeSubMode === 'omniframe-selection' || activeSubMode === 'omniframe-recolor' ? 'select' : 'segments')
  }, [activeSubMode])

  const changeScope = (scope: OmniframeScopeType) => {
    if (!selectedChar || selectedChar.scope === scope) return
    setOmniframeCharacterTransform(
      selectedChar.id, {}, scope,
      scope === 'section' ? range : undefined,
      scope === 'frame' ? selectedChar.frameNumber ?? currentFrame : undefined
    )
  }

  const numberField = (label: string, id: string, value: number, update: (v: number) => void, min?: number, step = 1) => (
    <label className="min-w-0 space-y-1 text-ink-300">
      <span>{label}</span>
      <input
        type="number" data-testid={id} min={min} step={step}
        value={draft?.id === id ? draft.value : value}
        onBlur={() => setDraft(null)}
        onChange={e => {
          setDraft({ id, value: e.target.value })
          const next = e.target.valueAsNumber
          if (Number.isFinite(next) && next !== value && (min === undefined || next >= min)) update(next)
        }}
        className="h-8 w-full min-w-0 rounded border border-ink-700 bg-ink-900 px-2 tabular-nums text-ink-100 focus:border-brand"
      />
    </label>
  )

  // Frame numbers follow the sequence frame rate.
  const verificationPoints = [0, 2.5, 3.5, 5, 7].map(time => ({
    label: `${time}s`, time, frame: Math.round(time * projectFps),
  }))

  return (
    <div data-testid="omniframe-panel" className="p-3 text-xs text-ink-200 flex flex-col gap-3.5">
      {activeClip && (
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-medium" title={activeClip.name}>{activeClip.name}</span>
          <span className="shrink-0 tabular-nums text-ink-400" title={`${playhead.toFixed(2)}s`}>
            Frame {currentFrame}
          </span>
        </div>
      )}

      {/* Section navigation — the panel used to render every control at once,
          which is what made it read as a wall of small icons. One section
          at a time; the controls you are not using are not on screen. */}
      <section aria-label="OmniFrame tools">
        <div
          data-testid="omniframe-section-nav"
          role="group"
          aria-label="Tool sections"
          className="grid grid-cols-[repeat(auto-fit,minmax(32px,1fr))] gap-1"
        >
        {PANEL_SECTIONS.map((sec) => {
          const Icon = sec.icon
          const active = section === sec.id
          return (
            <button
              key={sec.id}
              type="button"
              data-testid={`omniframe-section-${sec.id}`}
              title={sec.hint}
              disabled={!selectedChar && ['transform', 'scope', 'actions'].includes(sec.id)}
              aria-label={sec.label}
              aria-pressed={active}
              onClick={() => setSection(sec.id)}
              className={`grid h-9 place-items-center rounded-md disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
                active
                  ? 'bg-ink-800 text-ink-100'
                  : 'text-ink-400 hover:text-ink-100 hover:bg-ink-800'
              }`}
            >
              <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
            </button>
          )
        })}
        </div>
      </section>

      <Section active={section === 'segments'}>
      {/* Quick Sub-Mode Channels Bar */}
      {(!activeSubMode || activeSubMode === 'omniframe-overview') && (
        <section aria-labelledby="omniframe-channels-heading" className="space-y-1">
          <h3 id="omniframe-channels-heading" className="sr-only">
            Quick tools
          </h3>
          <div role="group" aria-label="OmniFrame quick tools" className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="omniframe-submode-selection-btn"
              onClick={() => openSubMode('omniframe', 'omniframe-selection', 'Selection', 'BoxSelect')}
              className="flex min-h-16 flex-col items-center justify-center rounded-md p-1 text-center transition-colors hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <BoxSelect size={20} className="text-ink-200 mb-1.5" />
              <div className="font-medium leading-tight text-ink-100">Selection</div>
            </button>

            <button
              type="button"
              data-testid="omniframe-submode-shift-btn"
              title="Shift and infill across multiple frames"
              onClick={() => openSubMode('omniframe', 'omniframe-shift', 'Shift & Infill', 'Move')}
              className="flex min-h-16 flex-col items-center justify-center rounded-md p-1 text-center transition-colors hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <Move size={20} className="text-ink-200 mb-1.5" />
              <div className="font-medium leading-tight text-ink-100">Shift & Infill</div>
            </button>

            <button
              type="button"
              data-testid="omniframe-submode-recolor-btn"
              onClick={() => openSubMode('omniframe', 'omniframe-recolor', 'Recolor', 'PaintBucket')}
              className="flex min-h-16 flex-col items-center justify-center rounded-md p-1 text-center transition-colors hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <PaintBucket size={20} className="text-ink-200 mb-1.5" />
              <div className="font-medium leading-tight text-ink-100">Recolor</div>
            </button>
          </div>
        </section>
      )}

      {/* Target Asset / Media Switcher */}
      {(!activeSubMode || activeSubMode === 'omniframe-selection' || activeSubMode === 'omniframe-recolor') && (
        <section aria-labelledby="omniframe-asset-heading" className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <h3 id="omniframe-asset-heading" className="font-medium text-ink-300">Sample media</h3>
          </div>
          <div role="group" aria-label="Choose an asset to edit by region" className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="switch-asset-room-btn"
              aria-pressed={omniframeCharacters.some((c) => c.id.startsWith('char_towel'))}
              title="Load the room chair and towel photo to edit by region"
              onClick={() => {
                useEditor.getState().ensureDemoAssets()
                loadAssetObjects('asset-room-chair-towel')
                if (!clips.some(c => c.assetId === 'asset-room-chair-towel')) {
                  addClipToTrack(ensureTrack('video'), 'asset-room-chair-towel', 0)
                }
              }}
              className={`min-h-10 px-2 py-1.5 rounded-md border text-left transition-colors ${
                omniframeCharacters.some((c) => c.id.startsWith('char_towel'))
                  ? 'bg-brand/20 border-brand text-white shadow-xs'
                  : 'bg-ink-900 border-ink-800 text-ink-300 hover:bg-ink-850 hover:text-white'
              }`}
            >
              <div className="font-medium leading-snug">Room Chair & Towel</div>
            </button>

            <button
              type="button"
              data-testid="switch-asset-deathnote-btn"
              aria-pressed={omniframeCharacters.some((c) => c.id.startsWith('char_light'))}
              title="Load the Death Note characters video or image to edit by region"
              onClick={() => {
                useEditor.getState().ensureDemoAssets(); loadAssetObjects('asset-death-note-vid')
              }}
              className={`min-h-10 px-2 py-1.5 rounded-md border text-left transition-colors ${
                omniframeCharacters.some((c) => c.id.startsWith('char_light'))
                  ? 'bg-brand/20 border-brand text-white shadow-xs'
                  : 'bg-ink-900 border-ink-800 text-ink-300 hover:bg-ink-850 hover:text-white'
              }`}
            >
              <div className="font-medium leading-snug">Death Note 5 Chibi</div>
            </button>
          </div>
        </section>
      )}

      </Section>

      <Section active={section === 'select'}>
      {/* Unified Selection & Masking Sub-Tool */}
      <SelectionMaskSubTool context="omniframe" />
      <div className="grid grid-cols-2 gap-1 pt-1.5">
        <button type="button" data-testid="omni-transparent-btn" title="Select the subject by ignoring the background colour"
          onClick={() => { void selectImage(omniTransparentSelect) }}
          className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-ink-800 border border-ink-700 text-ink-200 hover:text-white text-xs truncate">
          <span className="truncate">Transparent</span>
        </button>
        <button type="button" data-testid="omni-main-element-btn" title="Select the subject by excluding background connected to the edges"
          onClick={() => { void selectImage(omniSelectMainElement) }}
          className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-ink-800 border border-ink-700 text-ink-200 hover:text-white text-xs truncate">
          <span className="truncate">Main element</span>
        </button>
        <button type="button" data-testid="omni-extract-btn" title="Create a cutout on the track above"
          disabled={!selection?.bbox || selection.clipId !== selectedClipId}
          onClick={() => { if (!omniExtractCutout()) setSelectionError('Unlock the track and select the image again.') }}
          className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-brand/20 border border-brand/40 text-brand-400 hover:bg-brand/30 text-xs truncate disabled:opacity-50">
          <span className="truncate">Extract cut-out</span>
        </button>
        <button type="button" data-testid="omni-patchunder-btn" title="Fill the gap left by the cutout in the source image"
          disabled={!patchSource} aria-pressed={patchUnderOn}
          onClick={() => { omniSetPatchUnder(!patchUnderOn) }}
          className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-xs truncate disabled:opacity-50 ${patchUnderOn ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' : 'bg-ink-800 border-ink-700 text-ink-200 hover:text-white'}`}>
          <span className="truncate">Patch under</span>
        </button>
      </div>
      <div role="status" className="text-xs text-ink-300">
        {selectionError || (selection?.clipId === selectedClipId
          ? selection.pixels ? `${selection.pixels.toLocaleString()} pixels selected` : 'No matching pixels found.'
          : null)}
      </div>
      </Section>

      <Section active={section === 'rotomask'}>
      {/* RotoMask Sub-Tool - click-to-segment rotoscoping */}
      <RotoMaskSubTool context="omniframe" />
      </Section>

      {/* Detected Characters List & Multi-Frame Shift */}
      {omniframeCharacters.length > 0 && (
        <Section active={section === 'segments'}>
          <section aria-labelledby="omniframe-detected-heading" className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
          <h3 id="omniframe-detected-heading" className="font-medium text-ink-300">
            Segments
          </h3>
          <button
            type="button"
            data-testid="omniframe-auto-arrange-btn"
            onClick={handleAutoArrange}
            className="flex min-h-9 items-center rounded-md bg-ink-800 px-3 font-medium transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span>Rearrange Clean</span>
          </button>
        </div>
        <div tabIndex={0} aria-label="Character list, scrollable" className="grid grid-cols-1 gap-1 max-h-48 overflow-y-auto pr-0.5">
          {omniframeCharacters.map((char) => {
            const isSelected = char.id === selectedChar?.id
            return (
              <button
                key={char.id}
                type="button"
                data-testid={`character-card-${char.id}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedCharacterId(char.id)}
                title={`${char.name} · ${char.label}`}
                className={`flex min-h-[46px] items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition-all ${
                  isSelected
                    ? 'bg-ink-800 border-brand text-white'
                    : 'bg-ink-900 border-ink-800 text-ink-300 hover:bg-ink-850 hover:text-white'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <div className="w-8 h-8 overflow-hidden flex items-center justify-center shrink-0">
                    <img
                      src={char.cutoutUrl}
                      alt={char.name}
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        ;(e.target as HTMLElement).style.display = 'none'
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-medium leading-tight">{char.name}</div>
                  </div>
                </div>
                {isSelected && <Sliders size={14} aria-hidden className="shrink-0 text-brand-300" />}
              </button>
            )
          })}
        </div>
          </section>
        </Section>
      )}

      {selectedChar && (section === 'transform' || section === 'scope') && (
        <div className="space-y-3" key={selectedChar.id}>
          <select
            aria-label="Segment" value={selectedChar.id}
            onChange={e => setSelectedCharacterId(e.target.value)}
            className="h-9 w-full min-w-0 rounded border border-ink-700 bg-ink-900 px-2"
          >
            {omniframeCharacters.map(char => <option key={char.id} value={char.id}>{char.name}</option>)}
          </select>
          {section === 'transform' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {numberField('X (px)', 'omniframe-pos-x-input', selectedChar.transform.x, x => setOmniframeCharacterTransform(selectedChar.id, { x }))}
                {numberField('Y (px)', 'omniframe-pos-y-input', selectedChar.transform.y, y => setOmniframeCharacterTransform(selectedChar.id, { y }))}
                {numberField('Scale', 'omniframe-scale-input', selectedChar.transform.scale, scale => setOmniframeCharacterTransform(selectedChar.id, { scale }), 0.01, 0.01)}
                {numberField('Angle (°)', 'omniframe-angle-input', selectedChar.transform.rotation, rotation => setOmniframeCharacterTransform(selectedChar.id, { rotation }))}
              </div>
              <button type="button" className="flex h-8 w-full items-center justify-center gap-2 rounded border border-ink-700 hover:bg-ink-800" onClick={() => setOmniframeCharacterTransform(selectedChar.id, { x: 0, y: 0, scale: 1, rotation: 0 })}>
                <RotateCcw size={14} /> Reset position
              </button>
            </>
          ) : (
            <>
              <div role="group" aria-label="Apply position to" className="flex flex-wrap gap-1">
                {([['all', 'all-frames', 'All frames'], ['section', 'section-frames', 'Range'], ['frame', 'one-frame', 'Frame']] as const).map(([scope, id, label]) => (
                  <button key={id} type="button" data-testid={`scope-${id}`} onClick={() => changeScope(scope)}
                    aria-pressed={selectedChar.scope === scope}
                    className="h-8 grow whitespace-nowrap rounded border border-ink-700 px-2 hover:bg-ink-800 aria-pressed:border-brand">{label}</button>
                ))}
              </div>
              {selectedChar.scope === 'section' && (
                <div className="grid grid-cols-2 gap-2">
                  {numberField('Start (s)', 'section-start-time', range.start, start => setOmniframeCharacterTransform(selectedChar.id, {}, 'section', { start, end: Math.max(start, range.end) }), 0, 0.1)}
                  {numberField('End (s)', 'section-end-time', range.end, end => setOmniframeCharacterTransform(selectedChar.id, {}, 'section', { start: Math.min(range.start, end), end }), 0, 0.1)}
                </div>
              )}
              {selectedChar.scope === 'frame' && numberField('Frame', 'frame-target-input', selectedChar.frameNumber ?? currentFrame, frame => setOmniframeCharacterTransform(selectedChar.id, {}, 'frame', undefined, Math.round(frame)), 0)}
            </>
          )}
        </div>
      )}

      {selectedChar && (
        <Section active={section === 'actions'}>
          <div role="group" aria-label="Character operations" className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => duplicateCharacter(selectedChar.id)} className="flex min-h-8 items-center justify-center gap-1 rounded bg-ink-800 hover:bg-ink-700">
                <Copy size={14} /> Duplicate
              </button>
              <button
                type="button"
                data-testid="omniframe-cut-to-track-btn"
                title="Cut character to new timeline track"
                aria-label="Cut character to track"
                onClick={() => cutCharacterToNewTrack(selectedChar.id)}
                className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-ink-800 font-medium hover:bg-ink-700 transition-colors truncate"
              >
                <Scissors size={15} className="shrink-0" />
                <span className="truncate">Cut to Track</span>
              </button>


              {selectedChar.transform.opacity === 0 ? (
                <button
                  type="button"
                  data-testid="omniframe-restore-btn"
                  title="Restore character visibility"
                  aria-label="Restore character"
                  onClick={() => restoreCharacter(selectedChar.id)}
                  className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-ink-800 font-medium hover:bg-ink-700 transition-colors truncate"
                >
                  <Eye size={15} className="shrink-0" />
                  <span className="truncate">Restore</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="omniframe-delete-infill-btn"
                  title="Remove character and infill background cleanly"
                  aria-label="Delete and infill character"
                  onClick={() => removeCharacterInfill(selectedChar.id)}
                  className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-ink-800 font-medium hover:bg-ink-700 transition-colors truncate"
                >
                  <Trash2 size={15} className="shrink-0" />
                  <span className="truncate">Delete / Infill</span>
                </button>
              )}

              <button
                type="button"
                data-testid="omniframe-delete-permanent-btn"
                title="Permanently remove character track"
                aria-label="Remove character"
                onClick={() => deleteCharacter(selectedChar.id)}
                className="text-red-300 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-ink-800 font-medium hover:bg-ink-700 transition-colors truncate"
              >
                <Trash2 size={15} className="shrink-0" />
                <span className="truncate">Remove</span>
              </button>
          </div>
        </Section>
      )}

      {selectedChar && section === 'scope' && (
        <details className="text-xs" data-testid="panel-section-omniframe-verification">
          <summary className="cursor-pointer py-2">Check positions</summary>
        <div data-testid="omniframe-verification-table" className="space-y-2">
          <div className="space-y-1">
            {verificationPoints.map((pt) => {
              const evalTransform = evaluateCharacterTransformAtTime(selectedChar.id, pt.time)
              const isModified = evalTransform.x !== 0 || evalTransform.y !== 0
              return (
                <div
                  key={pt.label}
                  data-testid={`eval-row-${pt.frame}`}
                  className="flex flex-wrap items-center justify-between gap-1 border-b border-ink-800 py-2 text-ink-300 tabular-nums"
                >
                  <span className="truncate">{pt.label}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      X: {evalTransform.x > 0 ? `+${evalTransform.x}` : evalTransform.x}px
                    </span>
                    <span>
                      Y: {evalTransform.y > 0 ? `+${evalTransform.y}` : evalTransform.y}px
                    </span>
                    <span className="font-medium">
                      {evalTransform.opacity === 0 ? 'Infilled' : isModified ? 'Shifted' : 'Original'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        </details>
      )}
    </div>
  )
}
