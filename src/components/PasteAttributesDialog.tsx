import { useLayoutEffect, useRef, useState } from 'react'
import { ClipboardPaste } from 'lucide-react'
import { useEditor } from '../store'
import { attributeLabels, attributeTargets, canPaste, type AttributeGroup } from '../lib/clipAttributes'
import type { Clip } from '../types'

export interface AttributePaste {
  source: Clip
  targets: Clip[]
  options: AttributeGroup[]
  trackTitles?: Clip[]
}

export function prepareAttributePaste(source: Clip | null, clipId: string | null): AttributePaste | null {
  if (!source || !clipId) return null
  const state = useEditor.getState()
  const ids = state.selectedClipIds.includes(clipId) ? state.selectedClipIds : [clipId]
  const targets = attributeTargets(state, source, ids)
  const options = (Object.keys(attributeLabels) as AttributeGroup[]).filter(group =>
    targets.some(clip => canPaste(group, source, clip)))
  if (!options.length) return null
  if (options.includes('typography') && targets.every(clip => clip.textStyle && clip.trackId === targets[0].trackId)) {
    const titleIds = state.clips.filter(clip => clip.textStyle && clip.trackId === targets[0].trackId).map(clip => clip.id)
    const trackTitles = attributeTargets(state, source, titleIds)
    if (trackTitles.length > targets.length) return { source, targets, options, trackTitles }
  }
  return { source, targets, options }
}

export function PasteAttributesDialog({ request, close }: { request: AttributePaste; close: () => void }) {
  const { source, options, trackTitles } = request
  const [wholeTrack, setWholeTrack] = useState(false)
  const targets = wholeTrack && trackTitles ? trackTitles : request.targets
  const [selection, setSelection] = useState<AttributeGroup[]>([options[0]])
  const [fit, setFit] = useState(true)
  const dialog = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    const previous = document.activeElement
    dialog.current?.querySelector('input')?.focus({ preventScroll: true })
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }) }
  }, [])
  const canScale = targets.some(c => c.duration !== source.duration) && (
    selection.includes('layers') || (selection.includes('blend') && source.blendKeys?.length) ||
    (selection.includes('mask') && source.mask?.keyframes?.length) ||
    (selection.includes('effects') && Object.keys(source.effectKeys ?? {}).length) ||
    (selection.includes('motion') && Object.values(source.animation?.curves ?? {}).some(curve => curve.keyframes.length)))
  const ids = targets.filter(clip => selection.some(group => canPaste(group, source, clip, fit))).map(clip => clip.id)
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60"
      onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
      <form ref={dialog} role="dialog" aria-modal="true" aria-labelledby="paste-title" data-testid="paste-attributes"
        className="flex max-h-[92dvh] w-[min(360px,94vw)] flex-col overflow-hidden rounded-xl border border-ink-600 bg-ink-900 text-ink-100 shadow-2xl"
        onSubmit={event => {
          event.preventDefault()
          if (!ids.length) return
          useEditor.getState().pasteClipAttributes(source, ids, selection, fit)
          close()
        }}
        onKeyDown={event => {
          event.stopPropagation()
          if (event.key === 'Escape') { event.preventDefault(); close() }
          if (event.key !== 'Tab') return
          const controls = event.currentTarget.querySelectorAll<HTMLElement>('input, button:not(:disabled)')
          const first = controls[0], last = controls[controls.length - 1]
          if (event.shiftKey ? event.target === first : event.target === last) {
            event.preventDefault()
            const next = event.shiftKey ? last : first
            next.focus()
          }
        }}>
        <div className="border-b border-ink-700 px-4 py-3">
          <h2 id="paste-title" className="flex items-center gap-2 text-sm font-semibold">
            <ClipboardPaste size={16} aria-hidden="true" />Paste attributes
          </h2>
          <p className="mt-1 truncate text-xs text-ink-300" title={source.name}>From {source.name}</p>
        </div>
        <div className="min-h-0 overflow-y-auto p-2 text-[13px]">
          {options.map(group => (
            <label key={group} className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-ink-800 focus-within:ring-1 focus-within:ring-brand">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={selection.includes(group)}
                onChange={event => setSelection(event.target.checked
                  ? [...selection, group] : selection.filter(id => id !== group))} />
              {attributeLabels[group]}
            </label>
          ))}
          {trackTitles && (
            <label className="mt-1 flex min-h-10 cursor-pointer items-center gap-3 border-t border-ink-700 px-2 pt-1 text-ink-200">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={wholeTrack} onChange={e => setWholeTrack(e.target.checked)} />
              All text on this track
            </label>
          )}
          {!!canScale && (
            <label className="mt-1 flex min-h-10 cursor-pointer items-center gap-3 border-t border-ink-700 px-2 pt-1 text-ink-200">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={fit} onChange={e => setFit(e.target.checked)} />
              Scale timing to fit each clip
            </label>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-ink-700 px-3 py-3 text-xs font-medium">
          <button type="button" className="h-9 rounded-md px-3 hover:bg-ink-800" onClick={close}>Cancel</button>
          <button type="submit" className="h-9 rounded-md bg-brand px-3 text-white hover:bg-brand-600 disabled:opacity-40" disabled={!ids.length}>
            {ids.length ? `Apply to ${ids.length} clip${ids.length !== 1 ? 's' : ''}` : 'Apply'}
          </button>
        </div>
      </form>
    </div>
  )
}
