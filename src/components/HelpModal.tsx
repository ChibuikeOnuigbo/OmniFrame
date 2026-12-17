import { useEffect, useRef, useState } from 'react'
import { X, BookOpen, Search } from 'lucide-react'
import { useEditor } from '../store'
import { EDITABLE_SHORTCUTS } from '../lib/settingsRegistry'

export const HELP_ENTRIES = [
  { id: 'demo-assets', title: 'Import media', body: 'Choose Import or drop files into the editor. Drag an item from Media to the timeline.' },
  { id: 'edit-timeline', title: 'Trim and split clips', body: 'Drag an edge to trim a clip. Move the playhead to a cut and use Split to divide the selected clip.' },
  { id: 'paste-attributes', title: 'Paste attributes', body: 'Copy a clip, then select the destination clips. Right-click a selected clip and choose Paste attributes. Each checked category replaces those settings. Text style keeps the words. Choose All text on this track to format a full set of captions. Locked tracks are skipped.' },
  { id: 'find-media', title: 'Find used or unused media', body: 'In Media Library, open Any use to filter the project. Hover over a thumbnail or focus it and choose Find next use to jump between clips in the active timeline.' },
  { id: 'jump-time', title: 'Jump to a time', body: 'Click the timeline clock. Enter seconds or a timecode such as 00:00:05:12. Use +2 or -0.5 to move relative to the playhead. Press Enter to jump or Escape to cancel.' },
  { id: 'caption-files', title: 'Export subtitles', body: 'Open Text → Subtitles. Pick a visible text track and download SRT or WebVTT. Hidden clips and tracks are excluded.' },
  { id: 'fixed-rate-export', title: 'Save a fixed frame rate video', body: 'Open More export formats beside Export video. Choose MP4 or WebM to download up to 192 MiB. For larger files, use the disk icon beside the format if available. Mark In and Out to save a section. For retimed audio, use Export video.' },
  { id: 'temporary-previews', title: 'Preview an effect', body: 'Click a tile to preview it. Use Apply to keep it or Stop to return to the edit.' },
  { id: 'layer-vs-clip', title: 'Apply effects to a clip or layer', body: 'Select a clip and choose On clip in Effects to change just that clip. New layer affects every visible track below it. Use + to add the effect.' },
  { id: 'transitions', title: 'Add a transition', body: 'Place two clips edge to edge on one video track. Move the playhead to their cut and open Transitions. Preview Feather Sweep for a soft wipe or Cascade Push for staggered strips.' },
  { id: 'detail', title: 'Reduce color noise and sharpen', body: 'Try Chroma Denoise on colored speckles and Luma Unsharp Mask for edge detail. Check the result at Full resolution to avoid judging a scaled preview.' },
  { id: 'playback', title: 'Speed up playback', body: 'Open Settings → Playback & Performance. Choose Laptop or Fast to reduce preview resolution. Prepare a proxy for footage that seeks slowly. Exports use the originals.' },
  { id: 'render-preview', title: 'Render a preview', body: 'Right-click a visual clip and choose Render preview, or Render camera preview in Camera View. Mark In and Out to cache a shorter section. A green line shows the cached range. Edits clear it. Full quality and exports use the originals.' },
  { id: 'titles', title: 'Add titles', body: 'Choose a style in Text. Apply places a title at the playhead. Select the title to edit it.' },
  { id: 'watermark-levels', title: 'Watermarks', body: 'Use Watermark Studio to add a logo, animated text or a blend effect. For green-screen footage, open Effects → Chroma Key.' },
  { id: 'lut-placement', title: 'Import a LUT', body: 'Import a .cube file in Effects, then adjust its intensity. Place the adjustment inside a compound clip to grade only its contents.' },
  { id: 'primitive-sculpt', title: 'Sculpt a 3D shape', body: 'In 3D, choose a cube, sphere, torus, plane or diamond. Open Sculpt and drag to brush. Shift smooths and Ctrl reverses Raise or Carve. Undo removes one stroke. Save .omni for editable strokes or OBJ for geometry.' },
  { id: 'native-effect-keys', title: 'Animate effect controls', body: 'Use the diamond by a slider to add a keyframe. Move the playhead and adjust the value. Arrows jump between keys. Stop keeps the current value and clears its keyframes.' },
  { id: 'light-layers', title: 'Add light', body: 'Use Point or Spot for a radial light, or Directional for a beam. Choose a track above the footage you want to light.' },
  { id: 'tool-finder', title: 'Find a tool', body: 'Use search on the left rail to find a task such as voice isolation, drawing or 3D.' },
  { id: 'brief-files', title: 'Import a scene brief', body: 'Open Desktop Pack and import a JSON brief containing a title, captions, format, duration, backdrop and style.' },
  { id: 'pack-overlays', title: 'Overlays and bundles', body: 'Pack Browser adds an overlay at the playhead on its own layer. Bundles add several layers together.' },
]

export function HelpModal() {
  const open = useEditor(s => s.helpOpen)
  return open ? <HelpDialog /> : null
}

function HelpDialog() {
  const close = () => useEditor.getState().setHelpOpen(false)
  const bindings = useEditor(s => s.customShortcuts)
  const [search, setSearch] = useState('')
  const [shortcuts, setShortcuts] = useState(false)
  const query = search.trim().toLowerCase()
  const entries = HELP_ENTRIES.filter(item => (item.title + ' ' + item.body).toLowerCase().includes(query))
  const keys = EDITABLE_SHORTCUTS.map(item => ({ ...item, key: bindings[item.id] ?? item.defaultKey }))
    .filter(item => (item.label + ' ' + item.key).toLowerCase().includes(query))
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    input.current?.focus()
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }) }
  }, [])

  return (
    <div data-testid="help-modal" className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Help and shortcuts"
        className="flex h-[min(560px,88dvh)] w-[min(560px,94vw)] flex-col overflow-hidden rounded-xl border border-ink-600 bg-ink-950 shadow-2xl"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            close()
          }
          if (event.key !== 'Tab') return
          const focusable = event.currentTarget.querySelectorAll<HTMLElement>('button, input, summary, [tabindex="0"]')
          const first = focusable[0], last = focusable[focusable.length - 1]
          if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === last)) {
            event.preventDefault()
            const next = event.shiftKey ? last : first
            next.focus()
          }
        }}
      >
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><BookOpen size={16} className="text-brand-400" />Help</h2>
          <button type="button" data-testid="help-close-btn" onClick={close} className="grid h-8 w-8 place-items-center rounded text-ink-400 hover:bg-ink-800 hover:text-white" aria-label="Close help">
            <X size={16} />
          </button>
        </div>
        <div className="flex gap-2 px-4 py-3">
          {['Guides', 'Keyboard shortcuts'].map((tab, index) => (
            <button key={tab} type="button" aria-pressed={shortcuts === !!index} onClick={() => { setShortcuts(!!index); setSearch('') }}
              className="rounded border border-ink-700 px-3 py-2 text-xs text-ink-300 aria-pressed:border-brand/50 aria-pressed:bg-brand/15 aria-pressed:text-brand-100">{tab}</button>
          ))}
        </div>
        <label className="mx-4 mb-2 flex shrink-0 items-center gap-2 rounded border border-ink-700 bg-ink-900 px-3 text-ink-400 focus-within:border-brand">
          <Search size={14} />
          <input type="search" ref={input} value={search} onChange={event => setSearch(event.target.value)}
            className="h-9 min-w-0 flex-1 bg-transparent text-xs text-ink-100 outline-none"
            aria-label="Search help" placeholder={shortcuts ? 'Search shortcuts' : 'Search guides'} />
        </label>
        <div key={shortcuts ? 'keys' : 'guides'} tabIndex={0} className="min-h-0 flex-1 divide-y divide-ink-800 overflow-y-auto px-4 pb-4 text-xs">
          {shortcuts ? keys.map(item => (
            <div key={item.id} className="flex items-center justify-between gap-2 py-2 text-ink-200">
              <span>{item.label}</span>
              <kbd className="rounded bg-ink-800 px-2 py-1 text-ink-300">{item.key || 'Unassigned'}</kbd>
            </div>
          )) : entries.map(item => (
            <details key={item.id} data-testid={`help-entry-${item.id}`}>
              <summary className="cursor-pointer py-3 font-medium text-ink-100">{item.title}</summary>
              <p className="pb-3 leading-relaxed text-ink-300">{item.body}</p>
            </details>
          ))}
          {!(shortcuts ? keys : entries).length && <p role="status" className="py-3 text-ink-400">No matches</p>}
        </div>
      </div>
    </div>
  )
}
