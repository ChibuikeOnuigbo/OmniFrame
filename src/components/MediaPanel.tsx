import { useMemo, useRef, useState } from 'react'
import {
  Upload,
  Film,
  AudioLines,
  ChevronDown,
  Plus,
  Search,
  Info,
  X,
  Box,
  LocateFixed,
} from 'lucide-react'
import { useEditor } from '../store'
import type { MediaAsset } from '../types'
import { formatClock } from '../lib/time'
import { getLayeredArtworkInfo } from '../lib/layeredArtworkMetadata'
import { indexMediaUsage } from '../lib/mediaUsage'
import { GiphyBrowser } from './GiphyBrowser'

type MediaFilter = 'all' | 'video' | 'image' | 'audio' | 'threed'
type UsageFilter = 'all' | 'used' | 'unused'

const FILTERS: Array<{ value: MediaFilter; label: string }> = [
  { value: 'all', label: 'All types' },
  { value: 'video', label: 'Video' },
  { value: 'image', label: 'Image' },
  { value: 'audio', label: 'Audio' },
  { value: 'threed', label: '3D' },
]

function revealTimelineClip(clipId: string) {
  const clip = document.querySelector<HTMLElement>(`[data-testid="timeline-clip"][data-clip-id="${CSS.escape(clipId)}"]`)
  const scroller = clip?.closest<HTMLElement>('[aria-label="Timeline tracks, scrollable"]')
  const ruler = scroller?.querySelector('[data-testid="timeline-ruler"]')
  if (!clip || !scroller || !ruler) return

  const clipBox = clip.getBoundingClientRect()
  const viewport = scroller.getBoundingClientRect()
  const rulerBox = ruler.getBoundingClientRect()
  const left = rulerBox.left + scroller.scrollLeft
  const top = viewport.top + rulerBox.height
  if (clipBox.left < left || clipBox.left >= viewport.left + scroller.clientWidth) {
    scroller.scrollLeft += clipBox.left - left - 12
  }
  if (clipBox.top < top) scroller.scrollTop += clipBox.top - top
  else if (clipBox.bottom > viewport.top + scroller.clientHeight) {
    scroller.scrollTop += Math.min(clipBox.top - top, clipBox.bottom - viewport.top - scroller.clientHeight)
  }
}

export function MediaPanel() {
  const assets = useEditor((s) => s.assets)
  const clips = useEditor((s) => s.clips)
  const sequences = useEditor((s) => s.sequences)
  const activeSequenceId = useEditor((s) => s.activeSequenceId)
  const rigs = useEditor((s) => s.rigs)
  const importFiles = useEditor((s) => s.importFiles)
  const mediaImportNotice = useEditor((s) => s.mediaImportNotice)
  const clearMediaImportNotice = useEditor((s) => s.clearMediaImportNotice)
  const setSourcePreviewAsset = useEditor((s) => s.setSourcePreviewAsset)
  const sourcePreview = useEditor((s) => s.sourcePreview)
  const fileInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<MediaFilter>('all')
  const [usageFilter, setUsageFilter] = useState<UsageFilter>('all')
  const [infoAsset, setInfoAsset] = useState<MediaAsset | null>(null)
  const [giphyOpen, setGiphyOpen] = useState(false)
  const [xmlOpen, setXmlOpen] = useState(false)
  const infoArtwork = infoAsset ? getLayeredArtworkInfo(infoAsset) : undefined
  const { used, occurrences } = useMemo(
    () => indexMediaUsage(assets, clips, sequences, activeSequenceId, rigs),
    [assets, clips, sequences, activeSequenceId, rigs],
  )

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return assets.filter((asset) => {
      const matchesType =
        filter === 'all' ||
        (filter === 'threed'
          ? asset.kind === 'threed' || asset.name.endsWith('.obj') || asset.name.endsWith('.gltf') || asset.name.endsWith('.glb')
          : asset.kind === filter)
      const matchesQuery = !needle || asset.name.toLocaleLowerCase().includes(needle)
      const matchesUsage = usageFilter === 'all' || used.has(asset.id) === (usageFilter === 'used')
      return matchesType && matchesQuery && matchesUsage
    })
  }, [assets, filter, query, usageFilter, used])

  const addToTimeline = (asset: MediaAsset, e?: React.MouseEvent) => {
    e?.stopPropagation()
    const st = useEditor.getState()
    const trackId = st.ensureTrack(asset.kind === 'audio' ? 'audio' : 'video')
    st.addClipToTrack(trackId, asset.id, st.playhead)
  }

  const handlePreviewSource = (asset: MediaAsset) => {
    setSourcePreviewAsset(asset.id)
  }

  const jumpToOccurrence = (assetId: string) => {
    const matches = occurrences.get(assetId)
    if (!matches?.length) return
    const st = useEditor.getState()
    const selectedIndex = matches.findIndex((clip) => clip.id === st.selectedClipId)
    const clip = selectedIndex >= 0
      ? matches[(selectedIndex + 1) % matches.length]
      : matches.find((candidate) => candidate.start >= st.playhead) ?? matches[0]

    st.pause()
    st.setMonitorMode('program')
    st.setTimelineCollapsed(false)
    st.selectClip(clip.id)
    st.setPlayhead(clip.start)
    requestAnimationFrame(() => revealTimelineClip(clip.id))
  }

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length) importFiles(e.target.files)
    e.target.value = ''
  }

  const handleSafeDrop = (e: React.DragEvent) => {
    e.preventDefault()
    // Invariant: Internal timeline/asset drags must never become file imports!
    if (
      e.dataTransfer.types.includes('application/x-omniframe-asset') ||
      e.dataTransfer.types.includes('application/x-omniframe-timeline-item')
    ) {
      return
    }
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      importFiles(e.dataTransfer.files)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto" data-testid="media-library">
      <div className="of-media-controls shrink-0 p-3 space-y-2 text-xs">
        <input
          id="panel-all-import-input"
          data-testid="panel-all-import-input"
          aria-label="Import media files"
          ref={fileInput}
          type="file"
          accept="video/*,image/*,audio/*,.psd,.ora,.kra,.psb,.xcf,.clip,.cmc,.procreate,.afphoto,.afdesign,.pdn,.mdp,.rif,.ai"
          multiple
          hidden
          onChange={onPick}
        />

        {mediaImportNotice && (
          <div
            className="flex items-start justify-between gap-2 break-words text-ink-200"
            role={mediaImportNotice.startsWith('Could not') ? 'alert' : 'status'}
            data-testid="media-import-notice"
          >
            <span className="min-w-0">{mediaImportNotice}</span>
            <button
              type="button"
              aria-label="Dismiss import message"
              className="shrink-0 rounded px-1 text-ink-400 hover:text-white"
              onClick={clearMediaImportNotice}
            >
              ×
            </button>
          </div>
        )}
        <div className="of-media-actions flex flex-wrap items-center gap-2 font-medium">
          <button
            type="button"
            data-testid="media-import-btn"
            title="Import media files"
            aria-label="Import media files"
            onClick={() => fileInput.current?.click()}
            className="flex h-9 min-w-[68px] flex-1 items-center justify-center gap-1.5 rounded-md bg-brand-300 text-black hover:brightness-110"
          >
            <Upload size={15} /> Import
          </button>
          <button
            type="button"
            data-testid="giphy-open"
            title="Search GIPHY and Klipy"
            aria-label="GIFs from GIPHY and Klipy"
            aria-expanded={giphyOpen}
            onClick={() => setGiphyOpen((open) => !open)}
            className="h-9 rounded-md px-2.5 text-ink-200 hover:bg-ink-800 aria-expanded:bg-ink-800"
          >
            GIFs
          </button>
          <button
            type="button"
            data-testid="media-xml-toggle"
            title="Alight Motion and template XML"
            aria-expanded={xmlOpen}
            aria-controls="media-xml-actions"
            onClick={() => setXmlOpen((open) => !open)}
            className="flex h-9 items-center gap-1 rounded-md px-2 text-ink-200 hover:bg-ink-800 aria-expanded:bg-ink-800"
          >
            XML <ChevronDown size={14} className={xmlOpen ? 'rotate-180' : ''} />
          </button>
        </div>
        <div id="media-xml-actions" hidden={!xmlOpen}>
          <input
            id="alight-xml-file"
            type="file"
            accept=".xml,text/xml"
            hidden
            data-testid="alight-xml-input"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                const r = useEditor.getState().importAlightXml(await f.text())
                useEditor.setState({ mediaImportNotice: r.templateId ? `Template imported from XML: “${r.title}” (${r.templateId}) — apply it via applyTemplate / template_apply` : `Alight Motion “${r.title}”: ${r.layers} layers, ${r.mapped} AM effects mapped (${r.keyframed} keyframed props)` })
              } catch (err) {
                useEditor.setState({ mediaImportNotice: `Could not import Alight XML: ${(err as Error).message}` })
              }
            }}
          />
          <button
            type="button"
            data-testid="alight-xml-import"
            title="Import Alight Motion v5 layers, effects and keyframes. Relink media after import."
            className="block w-full rounded-md px-2 py-2 text-left text-ink-200 hover:bg-ink-800 hover:text-white"
            onClick={() => document.getElementById('alight-xml-file')?.click()}
          >
            Import Alight XML
          </button>
          <button
            type="button"
            data-testid="alight-xml-export"
            title="Export v5 XML. Alight Motion reads the scene and layer structure. OmniFrame can restore the full export."
            className="block w-full rounded-md px-2 py-2 text-left text-ink-200 hover:bg-ink-800 hover:text-white"
            onClick={() => {
              try {
                const st = useEditor.getState()
                const xml = st.exportAlightXml()
                const blob = new Blob([xml], { type: 'text/xml' })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(blob)
                a.download = `${(st.projectName || 'omniframe-project').replace(/[^\w.-]+/g, '_')}.xml`
                a.click()
                URL.revokeObjectURL(a.href)
                useEditor.setState({ mediaImportNotice: `Exported Alight XML: ${a.download}` })
              } catch (err) {
                useEditor.setState({ mediaImportNotice: `Could not export Alight XML: ${(err as Error).message}` })
              }
            }}
          >
            Export Alight XML
          </button>
          <button
            type="button"
            data-testid="template-xml-export"
            title="Export the latest captured template. Reopen it with Import Alight XML."
            className="block w-full rounded-md px-2 py-2 text-left text-ink-200 hover:bg-ink-800 hover:text-white"
            onClick={() => {
              const st = useEditor.getState()
              const t = st.templates[st.templates.length - 1]
              if (!t) { useEditor.setState({ mediaImportNotice: 'Capture a template before exporting.' }); return }
              const xml = st.exportTemplateXml(t.id)
              if (!xml) return
              const blob = new Blob([xml], { type: 'text/xml' })
              const a = document.createElement('a')
              a.href = URL.createObjectURL(blob)
              a.download = `${t.name.replace(/[^\w.-]+/g, '_')}-template.xml`
              a.click()
              URL.revokeObjectURL(a.href)
              useEditor.setState({ mediaImportNotice: `Exported template XML: ${a.download} (${t.fieldCount} fields)` })
            }}
          >
            Export Template XML
          </button>
        </div>
        <div role="search" className="flex flex-wrap items-center gap-1.5">
          <label className="relative min-w-[74px] flex-1 basis-[74px]">
            <Search size={13} className="absolute left-1.5 top-1/2 -translate-y-1/2 text-ink-500 pointer-events-none" />
            <span className="sr-only">Search media</span>
            <input
              data-testid="media-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              className="w-full h-8 rounded-md border border-ink-700 bg-ink-900 pl-6 pr-1 text-xs text-ink-100 placeholder:text-ink-500 outline-none focus:border-brand/70"
            />
          </label>
          <div className="flex min-w-0 max-w-full items-center gap-1.5">
            <select
              data-testid="media-type-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value as MediaFilter)}
              className="h-8 w-[84px] min-w-0 rounded-md border border-ink-700 bg-ink-900 px-1 text-xs text-ink-300 outline-none focus:border-brand/70"
              aria-label="Filter media by type"
            >
              {FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              data-testid="media-usage-filter"
              aria-label="Filter media by usage"
              title="Filter media by project usage"
              value={usageFilter}
              onChange={(event) => setUsageFilter(event.target.value as UsageFilter)}
              className="h-8 w-[74px] min-w-0 rounded-md border border-ink-700 bg-ink-900 px-1 text-xs text-ink-300 outline-none focus:border-brand/70"
            >
              <option value="all">Any use</option>
              <option value="used">Used</option>
              <option value="unused">Unused</option>
            </select>
          </div>
        </div>
      </div>

      {giphyOpen && <GiphyBrowser importFiles={importFiles} onClose={() => setGiphyOpen(false)} />}

      <div className="min-h-36 flex-1 overflow-y-auto px-3 pb-3 pt-0.5">
        {shown.length === 0 ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleSafeDrop}
            className="min-h-32 grid place-items-center text-ink-400 text-xs text-center"
          >
            {assets.length === 0 ? <button
              type="button"
              className="min-h-32 w-full rounded-md border border-dashed border-ink-700 hover:border-ink-500 hover:text-white"
              title="Import video, images, audio, PSD, OpenRaster or Krita files"
              onClick={() => fileInput.current?.click()}
            >Drop files here</button> : usageFilter === 'all' ? 'No media matches this search' : 'No media matches these filters'}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,98px),1fr))] gap-3">
            {shown.map((a) => {
              const artwork = getLayeredArtworkInfo(a)
              const isSelectedSource = sourcePreview.assetId === a.id
              return (
                <div
                  key={a.id}
                  draggable
                  data-testid="media-asset"
                  data-asset-kind={a.kind}
                  data-asset-id={a.id}
                  data-asset-name={a.name}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy'
                    e.dataTransfer.setData('application/x-omniframe-asset', a.id)
                  }}
                  className="group relative min-w-0"
                >
                  <button
                    type="button"
                    aria-label={`Preview ${a.name}, ${a.kind}, ${formatClock(a.duration)}`}
                    aria-pressed={isSelectedSource}
                    onClick={() => handlePreviewSource(a)}
                    className="block w-full text-left text-xs text-ink-200 hover:text-white"
                    title={artwork
                      ? [artwork.documentName, ...(artwork.groupPath || []), artwork.layerName].join(' / ')
                      : `${a.name} (${a.kind}, ${formatClock(a.duration)})`}
                  >
                    <span className={`relative grid aspect-video place-items-center overflow-hidden rounded-md bg-ink-950 ${
                      isSelectedSource ? 'ring-2 ring-brand' : 'group-hover:ring-1 group-hover:ring-ink-500'
                    }`}>
                      {a.kind === 'image' || (a.kind === 'video' && a.thumbnail) ? (
                        <img
                          src={a.kind === 'image' ? a.url : a.thumbnail}
                          alt={a.name}
                          draggable={false}
                          className="absolute inset-0 w-full h-full object-contain bg-ink-950 pointer-events-none select-none"
                        />
                      ) : a.kind === 'video' ? (
                        <Film size={22} className="text-ink-500 pointer-events-none" />
                      ) : a.kind === 'threed' ? (
                        <Box size={24} className="text-ink-400" />
                      ) : (
                        <AudioLines size={24} className="text-ink-400" />
                      )}
                    </span>
                    <span className="mt-1 flex items-center gap-1">
                      <span className="truncate">{a.name}</span>
                      {(a.kind === 'audio' || a.kind === 'video') && (
                        <span className="ml-auto tabular-nums text-ink-400">{formatClock(a.duration).split('.')[0]}</span>
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="asset-info-btn"
                    data-help="true"
                    title={`Media specifications for ${a.name}`}
                    aria-label={`Media specifications for ${a.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setInfoAsset(a)
                    }}
                    className="absolute top-1 left-1 grid place-items-center h-7 w-7 rounded bg-ink-950/90 text-white hover:bg-ink-700 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-all shadow-md z-10"
                  >
                    <Info size={15} />
                  </button>
                  {occurrences.has(a.id) && (
                    <button
                      type="button"
                      data-testid="media-jump-to-timeline"
                      title={`Find next use of “${a.name}” on this timeline`}
                      aria-label={`Find next use of ${a.name} on this timeline`}
                      onClick={() => jumpToOccurrence(a.id)}
                      className="absolute top-1 left-1/2 z-10 grid h-7 w-7 -translate-x-1/2 place-items-center rounded bg-ink-950/90 text-white opacity-0 shadow-md transition-opacity hover:bg-ink-700 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <LocateFixed size={15} />
                    </button>
                  )}
                  {/* Explicit Add to Timeline Button */}
                  <button
                    type="button"
                    data-testid="add-to-timeline-btn"
                    title={`Add “${a.name}” to Timeline at playhead`}
                    aria-label={`Add ${a.name} to timeline`}
                    onClick={(e) => addToTimeline(a, e)}
                    className="absolute top-1 right-1 grid place-items-center h-7 w-7 rounded bg-ink-950/90 text-white hover:bg-ink-700 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 hover:scale-110 transition-all shadow-md z-10"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* File details */}
      {infoAsset && (
        <div
          role="dialog"
          aria-label="Media File Technical Specifications"
          data-testid="media-info-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm max-h-full overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 shadow-2xl p-4 space-y-3.5 text-xs text-ink-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-ink-800">
              <div className="flex items-center gap-2">
                <Info size={16} className="text-brand-400 shrink-0" />
                <span className="font-semibold text-white text-sm">Media File Details</span>
              </div>
              <button
                type="button"
                data-testid="close-media-info-modal"
                aria-label="Close media details"
                onClick={() => setInfoAsset(null)}
                className="p-1 rounded text-ink-400 hover:text-white hover:bg-ink-800 transition-colors"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="text-ink-400 block">File Name</span>
                <span className="font-medium text-ink-100 break-all">{infoAsset.name}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-ink-800/80">
                <div>
                  <span className="text-ink-400 block">Format / Type</span>
                  <span className="capitalize text-brand-400 font-medium">{infoAsset.kind}</span>
                </div>
                <div>
                  <span className="text-ink-400 block">Duration</span>
                  <span className="font-mono text-ink-200">{formatClock(infoAsset.duration)} ({infoAsset.duration.toFixed(2)}s)</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-ink-800/80">
                <div>
                  <span className="text-ink-400 block">Resolution</span>
                  <span className="font-mono text-ink-200">
                    {infoAsset.width && infoAsset.height ? `${infoAsset.width} × ${infoAsset.height}` : 'N/A'}
                  </span>
                </div>
                <div>
                  <span className="text-ink-400 block">File Size</span>
                  <span className="font-mono text-ink-200">
                    {infoAsset.size ? `${(infoAsset.size / (1024 * 1024)).toFixed(2)} MB` : 'Stream Buffer'}
                  </span>
                </div>
              </div>

              {infoArtwork && (
                <div className="space-y-1 pt-1 border-t border-ink-800/80" data-testid="layered-artwork-details">
                  <span className="text-ink-400 block">Layered {infoArtwork.sourceFormat.toUpperCase()} source</span>
                  <div className="text-xs text-ink-300">{infoArtwork.documentName}, {[...(infoArtwork.groupPath || []), infoArtwork.layerName].join(' / ')}</div>
                  <div className="font-mono text-xs text-ink-400">
                    Canvas {infoArtwork.documentWidth}×{infoArtwork.documentHeight}, offset {infoArtwork.left},{infoArtwork.top}
                  </div>
                  <div className="text-xs text-ink-500">Imported as a raster layer. Some source features may be missing.</div>
                </div>
              )}

              <div className="pt-1 border-t border-ink-800/80">
                <span className="text-ink-400 block">Decoder Pipeline</span>
                <span className="text-ink-400 text-xs">
                  {infoAsset.kind === 'video'
                    ? 'HTML5 VideoElement / Hardware WebCodecs (H.264/VP9/AV1)'
                    : infoAsset.kind === 'audio'
                    ? 'Web Audio AudioBuffer (48kHz Float32 mono/stereo)'
                    : '2D Canvas Raster Engine'}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoAsset(null)}
                className="px-3 py-1.5 rounded-md bg-ink-800 hover:bg-ink-700 text-xs text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
