import { createPortal } from 'react-dom'
import { ProxyProgress } from './ProxyProgress'
import { PerformanceSettings } from './PerformanceSettings'
import { ViewportMenu } from './ViewportMenu'
import { useEffect, useRef, useState } from 'react'
import {
  Upload,
  Download,
  HardDriveDownload,
  PanelLeftClose,
  PanelLeftOpen,
  Film,
  Undo2,
  Redo2,
  Settings,
  Settings2,
  MoreHorizontal,
  LayoutGrid,
  Check,
  Maximize,
  X,
  Sliders,
  HelpCircle,
  Save,
  FolderOpen,
  ChevronDown,
  Image as ImageIcon,
  Box,
  Accessibility,
  Bot,
  Clock3,
  Gauge,
  Keyboard,
  Menu,
  MousePointer2,
  Palette,
  PanelTop,
  Search,
  Sparkles,
} from 'lucide-react'
import { useEditor } from '../store'
import type { WorkspacePreset, FocusMode } from '../types'
import { exportVideo } from '../lib/export'
import { exportPrimitiveSceneObj } from '../lib/projectSubsets'
import { exportStillPng } from '../lib/stillExport'
import { previewDimensions } from '../lib/previewPerformance'
import { EDITABLE_SHORTCUTS, SETTINGS_CATEGORIES, searchSettings, type SettingsCategory } from '../lib/settingsRegistry'
import { UI_STYLES, UI_PALETTES } from '../lib/uiStyles'
import { AI_PROVIDERS, testAiConnectionFull, submitFineTuneJob, getFineTuneJobStatus, type AiProviderId } from '../lib/aiProviders'
import { MODEL_CAPABILITIES, equivalentsFor, equivalentAcrossProviders, FINETUNE_BASES, type ModelCapability } from '../lib/modelCatalog'
import { buildFineTuneDataset, downloadTextFile } from '../lib/fineTune'
import { getGifProviderKey, setGifProviderKey } from '../lib/giphy'
import { getStockProviderKey, setStockProviderKey } from '../lib/assetLibrary'
import {
  getDesktopInfo,
  toggleDesktopFullscreen,
  type DesktopInfo,
} from '../lib/desktop'
import { IconButton } from './ui'
import { WorkspaceSchematic } from './WorkspaceSchematic'
import { LayoutManagerModal } from './LayoutManagerModal'
import CompositionSettingsModal from './CompositionSettingsModal'
import { TemplatePickerModal } from './TemplatePickerModal'

const SETTINGS_CATEGORY_META: Record<SettingsCategory, {
  label: string
  description: string
  icon: typeof Settings
}> = {
  timeline: { label: 'Timeline', description: 'Frame rate and snapping', icon: Clock3 },
  playback: { label: 'Playback & Performance', description: 'Preview cache, 3D playback, filmstrips and proxies', icon: Gauge },
  appearance: { label: 'Appearance', description: 'Interface style and accent palette', icon: Palette },
  dockers: { label: 'Panels & Dockers', description: 'Tools in each sidebar', icon: PanelTop },
  accessibility: { label: 'Accessibility', description: 'Motion and scrolling preferences', icon: Accessibility },
  shortcuts: { label: 'Keyboard Shortcuts', description: 'Edit key bindings', icon: Keyboard },
  contextMenu: { label: 'Context Menu', description: 'Choose right-click actions', icon: Menu },
  cursor: { label: 'Cursor & Pointer', description: 'Pointer style and feedback', icon: MousePointer2 },
  ai: { label: 'AI & APIs', description: 'Models and media keys', icon: Bot },
}

const contextBindings: Record<string, string> = {
  'remove-all-gaps': 'removeGaps',
  'select-gaps': 'selectGaps',
  'compound-clip': 'group',
  'hide-toggle': 'hide',
}

export function TopBar() {
  // Fullscreen uses the native window when available.
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null)
  useEffect(() => {
    let cancelled = false
    getDesktopInfo().then((info) => {
      if (!cancelled) setDesktopInfo(info)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const undo = useEditor((s) => s.undo)
  const redo = useEditor((s) => s.redo)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const importFiles = useEditor((s) => s.importFiles)
  const saveOmniProject = useEditor((s) => s.saveOmniProject)
  const loadOmniProject = useEditor((s) => s.loadOmniProject)
  const projectName = useEditor((s) => s.projectName)
  const projectGeneration = useEditor((s) => s.projectGeneration)
  const setProjectName = useEditor((s) => s.setProjectName)
  const exportClips = useEditor((s) => s.clips)
  const exportTracks = useEditor((s) => s.tracks)
  const previewQuality = useEditor((s) => s.previewQuality)
  const is3DMode = useEditor((s) => s.is3DMode)
  const export3DObjects = useEditor((s) => s.scene3DObjects)
  const exportAssets = useEditor((s) => s.assets)
  const leftOpen = useEditor((s) => s.leftOpen)
  const setLeftOpen = useEditor((s) => s.setLeftOpen)
  const projectFps = useEditor((s) => s.projectFps)
  const setProjectFps = useEditor((s) => s.setProjectFps)
  const dropFrameTimecode = useEditor((s) => s.dropFrameTimecode)
  const setDropFrameTimecode = useEditor((s) => s.setDropFrameTimecode)
  const snapping = useEditor((s) => s.snapping)
  const toggleSnapping = useEditor((s) => s.toggleSnapping)
  const sequenceSettings = useEditor((s) => s.sequenceSettings)
  const projectDuration = useEditor((s) => s.duration)
  const workspacePreset = useEditor((s) => s.workspacePreset)
  const setWorkspacePreset = useEditor((s) => s.setWorkspacePreset)
  const focusMode = useEditor((s) => s.focusMode)
  const setFocusMode = useEditor((s) => s.setFocusMode)

  const customShortcuts = useEditor((s) => s.customShortcuts)
  const setCustomShortcut = useEditor((s) => s.setCustomShortcut)
  const resetCustomShortcuts = useEditor((s) => s.resetCustomShortcuts)
  const contextMenuEnabledCommands = useEditor((s) => s.contextMenuEnabledCommands)
  const toggleContextMenuCommand = useEditor((s) => s.toggleContextMenuCommand)
  const setContextMenuCommand = useEditor((s) => s.setContextMenuCommand)
  const resetContextMenuCommands = useEditor((s) => s.resetContextMenuCommands)
  const cursorConfig = useEditor((s) => s.cursorConfig)
  const setCursorConfig = useEditor((s) => s.setCursorConfig)
  const resetCursorConfig = useEditor((s) => s.resetCursorConfig)
  const [editingShortcutId, setEditingShortcutId] = useState<string | null>(null)
  const [editingKeyVal, setEditingKeyVal] = useState('')

  const fileInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const projectSaveRequest = useRef(0)
  const [projectMessage, setProjectMessage] = useState<{ text: string; generation: number }>()
  const projectStatus = projectMessage?.generation === projectGeneration ? projectMessage.text : ''
  const setProjectStatus = (text: string) => setProjectMessage({ text, generation: useEditor.getState().projectGeneration })
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const exportController = useRef<AbortController | null>(null)
  useEffect(() => () => exportController.current?.abort(), [])
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('')
  const [mobileToolsOpen,setMobileToolsOpen]=useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [layoutModalOpen, setLayoutModalOpen] = useState(false)
  const [compOpen, setCompOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const layoutRef = useRef<HTMLDivElement>(null)
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>('timeline')
  const [settingsSearch, setSettingsSearch] = useState('')
  const settingsMatches = searchSettings(settingsSearch).filter(item =>
    item.id !== 'timeline.dropFrameTimecode' || projectFps === 29.97 || projectFps === 59.94)
  const audioModel = useEditor(s => s.audioIsolationModel)
  const setAudioModel = useEditor(s => s.setAudioIsolationModel)
  // Provider state lives in the store so every panel sees the same
  // connection; the key itself is memory-only (never persisted).
  const aiProvider = useEditor((s) => s.aiProvider) as AiProviderId
  const aiModel = useEditor((s) => s.aiModel)
  const aiEndpoint = useEditor((s) => s.aiEndpoint)
  const aiApiKey = useEditor((s) => s.aiApiKey)
  const setAiProviderState = useEditor((s) => s.setAiProvider)
  const setAiModel = useEditor((s) => s.setAiModel)
  const setAiEndpoint = useEditor((s) => s.setAiEndpoint)
  const setAiApiKey = useEditor((s) => s.setAiApiKey)
  const aiCapabilityModels = useEditor((s) => s.aiCapabilityModels)
  const setAiCapabilityModel = useEditor((s) => s.setAiCapabilityModel)
  const aiConnection = useEditor((s) => s.aiConnection)
  const setAiConnection = useEditor((s) => s.setAiConnection)
  const customEffects = useEditor((s) => s.customEffects)
  const [aiTestState, setAiTestState] = useState<'idle' | 'testing' | 'success' | 'error'>('idle')
  const [aiTestMessage, setAiTestMessage] = useState('')
  const [modelCap, setModelCap] = useState<ModelCapability>('chat')
  const [ftBase, setFtBase] = useState('gpt-4o-mini-2024-07-18')
  const [ftEpochs, setFtEpochs] = useState(3)
  const [ftSuffix, setFtSuffix] = useState('omniframe-effects')
  const [ftJob, setFtJob] = useState<{ id: string; status: string; model: string | null } | null>(null)
  const [ftBusy, setFtBusy] = useState(false)
  const [ftMessage, setFtMessage] = useState('')
  const [giphyApiKey, setGiphyApiKey] = useState(() => getGifProviderKey('giphy') || String(import.meta.env.VITE_GIPHY_API_KEY || ''))
  const [klipyApiKey, setKlipyApiKey] = useState(() => getGifProviderKey('klipy') || String(import.meta.env.VITE_KLIPY_API_KEY || ''))
  const [unsplashApiKey, setUnsplashApiKey] = useState(() => getStockProviderKey('unsplash') || String(import.meta.env.VITE_UNSPLASH_API_KEY || ''))
  const [pexelsApiKey, setPexelsApiKey] = useState(() => getStockProviderKey('pexels') || String(import.meta.env.VITE_PEXELS_API_KEY || ''))

  const selectAiProvider = (id: AiProviderId) => {
    const provider = AI_PROVIDERS.find((item) => item.id === id)!
    setAiProviderState(id)
    setAiModel(provider.defaultModel)
    setAiEndpoint(provider.endpoint)
    setAiTestState('idle')
    setAiTestMessage('')
  }

  const testProvider = async () => {
    setAiTestState('testing')
    setAiTestMessage('')
    setAiConnection({ status: 'testing', message: 'Pinging provider…', latencyMs: null })
    try {
      const report = await testAiConnectionFull({ provider: aiProvider, apiKey: aiApiKey, model: aiModel, endpoint: aiEndpoint })
      setAiTestState('success')
      const parts = [`Connected in ${report.latencyMs} ms — the model replied.`]
      if (report.modelsListed !== null) parts.push(`${report.modelsListed} models on this account.`)
      if (report.modelAvailable === false) parts.push(`Note: “${aiModel}” was not in the account's model list — check the ID.`)
      setAiTestMessage(parts.join(' '))
      setAiConnection({ status: 'connected', message: parts.join(' '), latencyMs: report.latencyMs, modelAvailable: report.modelAvailable })
    } catch (error) {
      setAiTestState('error')
      const message = error instanceof Error ? error.message : 'Connection failed.'
      setAiTestMessage(message)
      setAiConnection({ status: 'error', message, latencyMs: null })
    }
  }

  const providerConfig = { provider: aiProvider, apiKey: aiApiKey, model: aiModel, endpoint: aiEndpoint }
  const ftDataset = buildFineTuneDataset(customEffects)
  const submitFineTune = async () => {
    setFtBusy(true)
    setFtMessage('')
    try {
      const created = await submitFineTuneJob(providerConfig, { jsonl: ftDataset.jsonl, baseModel: ftBase, suffix: ftSuffix, epochs: ftEpochs })
      setFtJob({ id: created.jobId, status: created.status, model: null })
      setFtMessage(`Job ${created.jobId} created (${created.status}). Training runs on the provider — poll for status, then pick the tuned model above.`)
    } catch (error) {
      setFtMessage(error instanceof Error ? error.message : 'Fine-tune submit failed.')
    } finally {
      setFtBusy(false)
    }
  }
  const pollFineTune = async () => {
    if (!ftJob) return
    setFtBusy(true)
    try {
      const status = await getFineTuneJobStatus(providerConfig, ftJob.id)
      setFtJob({ ...ftJob, status: status.status, model: status.fineTunedModel })
      if (status.fineTunedModel) setFtMessage(`Done — your tuned model is “${status.fineTunedModel}”. It is now selected as the active model.`)
      if (status.fineTunedModel) setAiModel(status.fineTunedModel)
    } catch (error) {
      setFtMessage(error instanceof Error ? error.message : 'Status check failed.')
    } finally {
      setFtBusy(false)
    }
  }
  const [reducedMotion, setReducedMotion] = useState(() => localStorage.getItem('omniframe.reducedMotion') === 'true')
  const hideOverflowX = useEditor((s) => s.hideOverflowX)
  const uiStyle = useEditor((s) => s.uiStyle)
  const uiPalette = useEditor((s) => s.uiPalette)
  const setUiStyle = useEditor((s) => s.setUiStyle)
  const setUiPalette = useEditor((s) => s.setUiPalette)
  const dockerPrefs = useEditor((s) => s.dockerPrefs)
  const setDockerPref = useEditor((s) => s.setDockerPref)
  const setHideOverflowX = useEditor((s) => s.setHideOverflowX)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const settingsRef = useRef<HTMLDivElement>(null)
  const settingsContent = useRef<HTMLElement>(null)
  const searchTarget = useRef<string | null>(null)
  const searching = Boolean(settingsSearch.trim())

  useEffect(() => {
    if (!settingsOpen || !settingsContent.current) return
    settingsContent.current.scrollTop = 0
    if (searching) return
    settingsRef.current?.querySelector('[data-category-id="' + settingsCategory + '"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (searchTarget.current) {
      const target = settingsContent.current.querySelector<HTMLElement>('[data-testid="' + CSS.escape(searchTarget.current) + '"]')
      searchTarget.current = null
      target?.scrollIntoView({ block: 'nearest' })
      const control = target?.matches('button, input, select, textarea') ? target
        : target?.querySelector<HTMLElement>('[aria-checked="true"], button, input, select, textarea')
      control?.focus({ preventScroll: true })
    }
  }, [settingsOpen, settingsCategory, searching])

  useEffect(() => {
    document.documentElement.classList.toggle('of-reduced-motion', reducedMotion)
    localStorage.setItem('omniframe.reducedMotion', String(reducedMotion))
  }, [reducedMotion])

  useEffect(() => {
    if (!settingsOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!settingsRef.current?.contains(event.target as Node)) setSettingsOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      setSettingsOpen(false)
      settingsButton.current?.focus()
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeEscape)
    return () => { window.removeEventListener('pointerdown', closeOutside); window.removeEventListener('keydown', closeEscape) }
  }, [settingsOpen])

  useEffect(() => {
    if (!layoutOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!layoutRef.current?.contains(event.target as Node)) setLayoutOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setLayoutOpen(false) }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeEscape)
    return () => { window.removeEventListener('pointerdown', closeOutside); window.removeEventListener('keydown', closeEscape) }
  }, [layoutOpen])

  useEffect(() => {
    if (!exportMenuOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!exportMenuRef.current?.contains(event.target as Node)) setExportMenuOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExportMenuOpen(false) }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeEscape)
    return () => { window.removeEventListener('pointerdown', closeOutside); window.removeEventListener('keydown', closeEscape) }
  }, [exportMenuOpen])

  const onPickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length) importFiles(e.target.files)
    e.target.value = ''
  }

  const onSaveOmniProject = async () => {
    const requestedName = window.prompt('Save complete OmniFrame project as .omni', projectName || 'Untitled')
    if (requestedName === null) return
    const name = requestedName.trim() || 'Untitled'
    const safeName = (name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 120) || 'OmniFrame Project').replace(/\.omni$/i, '') || 'OmniFrame Project'
    const generation = useEditor.getState().projectGeneration
    const request = ++projectSaveRequest.current
    const ownsProjectStatus = () => request === projectSaveRequest.current && generation === useEditor.getState().projectGeneration
    setProjectStatus('Bundling project state and source media…')
    try {
      const bundle = await saveOmniProject(name)
      const url = URL.createObjectURL(bundle)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${safeName}.omni`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      if (ownsProjectStatus()) {
        setProjectName(name)
        setProjectStatus(`Saved ${safeName}.omni, complete OmniFrame project bundle`)
      }
    } catch (error) {
      if (ownsProjectStatus()) setProjectStatus(`Could not save .omni: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const onPickOmniProject = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setProjectStatus(`Opening ${file.name}…`)
    void loadOmniProject(file).then(() => {
      setProjectStatus(`Opened ${file.name}, project state and embedded source media restored`)
    }).catch((error) => {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setProjectStatus(`Could not open .omni: ${error instanceof Error ? error.message : String(error)}`)
    })
  }

  const savePicker = (window as Window & {
    showSaveFilePicker?: (options: {
      suggestedName: string
      types: { description: string; accept: Record<string, string[]> }[]
    }) => Promise<FileSystemFileHandle>
  }).showSaveFilePicker
  const exportName = (extension: string) => {
    const safeName = (projectName || 'OmniFrame Project').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 120)
    return `${safeName || 'OmniFrame Project'}.${extension}`
  }

  const onExport = async (format: 'auto' | 'webm' | 'frames' | 'fixed-mp4' | 'fixed-webm' = 'auto', direct = false) => {
    if (exporting) return
    setExporting(true)
    setProgress(0)
    setStatus('Starting…')
    const controller = new AbortController()
    exportController.current = controller
    try {
      const options = { signal: controller.signal, onProgress: setProgress, onStatus: setStatus }
      if (format === 'frames') {
        const { exportFrameSequence } = await import('../lib/frameSequence')
        const frames = await exportFrameSequence(options)
        downloadSubset(frames, `${projectFps}fps.zip`)
      } else if (format === 'fixed-mp4' || format === 'fixed-webm') {
        const container = format === 'fixed-mp4' ? 'mp4' : 'webm'
        const extension = `${projectFps}fps.${container}`
        if (direct && savePicker) {
          // Request the destination while the click still has user activation.
          const initial = useEditor.getState()
          const file = await savePicker.call(window, {
            suggestedName: exportName(extension),
            types: [{ description: 'Video', accept: { ['video/' + container]: ['.' + container] } }],
          })
          const { exportFixedVideoToFile } = await import('../lib/fixedVideo')
          const live = useEditor.getState()
          if (live.projectGeneration !== initial.projectGeneration || live.activeSequenceId !== initial.activeSequenceId) {
            throw new Error('The project changed. Choose a destination again.')
          }
          await exportFixedVideoToFile(container, file, options)
        } else {
          const { exportFixedVideo } = await import('../lib/fixedVideo')
          const video = await exportFixedVideo(container, options)
          downloadSubset(video, extension)
        }
      } else await exportVideo({ format, ...options })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') setStatus('Export cancelled')
      else if (direct && err instanceof DOMException && err.name === 'SecurityError') {
        setStatus('Direct save is blocked. Open the editor in its own tab or choose the format to download.')
      } else setStatus(`Export failed: ${(err as Error).message}`)
      setTimeout(() => setExporting(false), 2500)
      return
    } finally { exportController.current = null }
    setTimeout(() => setExporting(false), 1200)
  }

  const visibleTrackIds = new Set(exportTracks.filter((track) => !track.hidden).map((track) => track.id))
  const hasVisibleNonStillTimelineContent = exportClips.some((clip) =>
    ['video', 'audio', 'threed', 'compound'].includes(clip.kind) && !clip.hidden && visibleTrackIds.has(clip.trackId),
  )
  const hasVisibleVisualTimelineContent = exportClips.some((clip) =>
    ['video', 'image', 'text', 'threed', 'compound'].includes(clip.kind) && !clip.hidden && visibleTrackIds.has(clip.trackId),
  )
  const canExportVideo = hasVisibleNonStillTimelineContent && hasVisibleVisualTimelineContent
  // Still-only timelines are images, not video sequences. Video export also
  // needs visible picture content; audio-only timelines should not yield a blank video.
  // Mixed timelines with motion/audio/3D/compound content cannot be represented by PNG.
  const canExportPng = useEditor(s => !is3DMode && !hasVisibleNonStillTimelineContent && exportClips.some(clip =>
    (clip.kind === 'image' || clip.kind === 'text') && !clip.hidden && visibleTrackIds.has(clip.trackId)
    && s.playhead >= clip.start && s.playhead < clip.start + clip.duration))
  const canExportFrames = hasVisibleVisualTimelineContent
  const canExportObj = is3DMode && export3DObjects.length > 0
  const hasImported3DModels = exportAssets.some((asset) => asset.kind === 'threed')

  const downloadSubset = (blob: Blob, extension: string) => {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = exportName(extension)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }

  const previewSize = previewDimensions(sequenceSettings.width, sequenceSettings.height, previewQuality)
  const onExportPng = async (size: 'project' | 'preview') => {
    setExportMenuOpen(false)
    const generation = useEditor.getState().projectGeneration
    try {
      const blob = await exportStillPng(size)
      downloadSubset(blob, 'png')
      setProjectStatus('PNG saved')
    } catch (error) {
      if (useEditor.getState().projectGeneration === generation) {
        setProjectStatus(`Could not export PNG: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }

  const onExportObj = async () => {
    setExportMenuOpen(false)
    try {
      const blob = await exportPrimitiveSceneObj(export3DObjects)
      downloadSubset(blob, 'obj')
      setProjectStatus('Exported OBJ geometry subset, materials, animation, timeline, media and effects are not included.')
    } catch (error) {
      setProjectStatus(`Could not export OBJ: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return (
    <header className="h-12 min-w-0 shrink-0 flex items-center gap-1 px-1 bg-ink-900 border-b border-ink-700 md:gap-2 md:px-3">
      <button
        type="button"
        title={leftOpen ? 'Hide panel' : 'Show panel'}
        aria-label={leftOpen ? 'Hide tool panels' : 'Show tool panels'}
        aria-expanded={leftOpen}
        aria-controls="left-panel"
        onClick={() => setLeftOpen(!leftOpen)}
        className="grid h-8 w-8 place-items-center rounded-none text-ink-400 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {leftOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
      </button>

      <div className="hidden shrink-0 items-center gap-1 px-0.5 min-[360px]:flex md:gap-2 md:pl-1 md:pr-2">
        <Film size={18} className="text-brand-400" />
        <span className="hidden lg:inline font-semibold tracking-tight text-sm">OmniFrame</span>
        {desktopInfo && (
          <button
            type="button"
            data-testid="desktop-badge"
            aria-label={desktopInfo.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={desktopInfo.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}

            onClick={async () => {
              const fullscreen = await toggleDesktopFullscreen()
              if (fullscreen !== null) {
                setDesktopInfo((d) => (d ? { ...d, fullscreen } : d))
              }
            }}
            className="hidden h-8 w-8 items-center justify-center rounded text-ink-300 hover:bg-ink-800 hover:text-white focus-visible:ring-2 focus-visible:ring-brand md:inline-flex"
          >
            <Maximize size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1" />

      {/* history group */}
      <div role="group" aria-label="History actions" className="flex items-center gap-1">
        <IconButton title="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}>
          <Redo2 size={16} />
        </IconButton>
      </div>

      <div role="separator" aria-orientation="vertical" className="hidden h-6 w-px bg-ink-700 sm:block" />

      <div role="group" aria-label="Import media">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          title="Import media"
          aria-label="Import media"
          className="flex h-8 items-center gap-2 rounded-none bg-brand px-2 text-xs font-medium text-white transition-colors hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900 sm:px-3"
        >
          <Upload size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Import</span>
        </button>
        <input id="topbar-import-input" data-testid="import-input" aria-label="Import media files" ref={fileInput} type="file" accept="video/*,image/*,audio/*,.psd,.ora,.kra,.psb,.xcf,.clip,.cmc,.procreate,.afphoto,.afdesign,.pdn,.mdp,.rif,.ai" multiple hidden onChange={onPickFiles} />
      </div>

      <div role="group" aria-label="OmniFrame project" className="hidden shrink-0 items-center gap-0.5 min-[420px]:flex sm:gap-1">
        <button
          type="button"
          data-testid="save-omni-project"
          onClick={onSaveOmniProject}
          title="Save the complete OmniFrame project as .omni"
          aria-label="Save .omni — complete OmniFrame project"
          className="flex h-8 shrink-0 items-center gap-1 rounded-none border border-ink-700 bg-ink-800 px-1 text-xs font-medium text-ink-200 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:gap-1.5 sm:px-2"
        >
          <Save size={14} aria-hidden="true" />
          <span className="hidden lg:inline">Save .omni</span>
        </button>
        <button
          type="button"
          data-testid="open-omni-project"
          onClick={() => projectInput.current?.click()}
          title="Open a saved OmniFrame .omni project"
          aria-label="Open OmniFrame project"
          className="grid h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 text-ink-300 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <FolderOpen size={15} aria-hidden="true" />
        </button>
        <input
          ref={projectInput}
          type="file"
          accept=".omni,application/x-omniframe-project"
          aria-label="Open OmniFrame project file"
          data-testid="omni-project-input"
          hidden
          onChange={onPickOmniProject}
        />
      </div>
      {projectStatus && (
        <span role="status" data-testid="omni-project-status" className="hidden max-w-48 truncate text-[10px] text-ink-400 xl:inline">
          {projectStatus}
        </span>
      )}

      <button
        type="button"
        data-testid="templates-button"
        title="Motion Lab templates"
        aria-label="Open Motion Lab templates"
        aria-haspopup="dialog"
        aria-expanded={templateOpen}
        onClick={() => setTemplateOpen(true)}
        className={`hidden h-8 items-center gap-1.5 rounded-none border border-ink-700 bg-ink-800 px-2 text-xs transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex ${templateOpen ? 'text-brand-300' : 'text-ink-300'}`}
      >
        <Sparkles size={14} />
        <span className="hidden xl:inline">Motion Lab</span>
      </button>

      <div role="group" aria-label="Workspace layout" className="relative">
        <button
          type="button"
          data-testid="workspace-layout-btn"
          title="Workspace Layout & Focus Mode"
          aria-label="Workspace Layout"
          aria-haspopup="dialog"
          aria-expanded={layoutOpen}
          aria-controls={layoutOpen ? 'layout-popup' : undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setLayoutOpen((open) => !open)}
          className={`hidden md:grid h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            layoutOpen ? 'bg-ink-700 text-white' : 'text-ink-400'
          }`}
        >
          <LayoutGrid size={15} />
        </button>

        {layoutOpen && (
          <div
            ref={layoutRef}
            id="layout-popup"
            data-testid="layout-popup"
            role="dialog"
            aria-label="Workspace Layouts"
            className="fixed right-16 top-12 z-[80] flex w-72 flex-col overflow-hidden rounded-xl border border-ink-600 bg-ink-900/[0.98] shadow-[0_20px_60px_rgba(0,0,0,.5)] backdrop-blur-xl p-2 text-xs text-ink-200"
          >
            <div role="group" aria-labelledby="workspace-presets-heading">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                <span id="workspace-presets-heading">Workspace Presets</span>
                <button
                  type="button"
                  data-testid="open-layout-manager-btn"
                  onClick={() => {
                    setLayoutOpen(false)
                    setLayoutModalOpen(true)
                  }}
                  className="min-h-8 rounded px-1 capitalize text-brand-400 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  Manage...
                </button>
              </div>
              {[
                { id: 'default', label: 'Default' },
                { id: 'edit', label: 'Edit' },
                { id: 'timeline-focus', label: 'Timeline Focus' },
                { id: 'preview-focus', label: 'Preview Focus' },
                { id: 'drawing', label: 'Drawing & Paint' },
                { id: 'color', label: 'Color Grading' },
                { id: '3d', label: '3D Scene & Compositing' },
                { id: 'minimal', label: 'Minimal' },
                { id: 'full-canvas', label: 'Full Canvas' },
                { id: 'audio', label: 'Audio Suite' },
                { id: 'vfx', label: 'VFX & Tracking' },
                { id: 'rig', label: 'Rig & Animate' },
                { id: 'manga', label: 'Manga / MMV Edit' },
                { id: 'capcut', label: 'CapCut Studio' },
                { id: 'cinema', label: 'Cinema Review' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`preset-${p.id}`}
                  aria-pressed={workspacePreset === p.id && focusMode === 'none'}
                  onClick={() => {
                    setWorkspacePreset(p.id as WorkspacePreset)
                    setLayoutOpen(false)
                  }}
                  className={`flex min-h-8 items-center justify-between gap-2 rounded-none px-2 py-1.5 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
                    workspacePreset === p.id && focusMode === 'none' ? 'bg-brand/20 text-brand-400 font-medium' : 'text-ink-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <WorkspaceSchematic preset={p.id as WorkspacePreset} />
                    <span className="truncate">{p.label}</span>
                  </div>
                  {workspacePreset === p.id && focusMode === 'none' && <Check size={14} className="shrink-0 text-brand-400" />}
                </button>
              ))}
            </div>

            <div className="my-1 border-t border-ink-700" />

            <div role="group" aria-labelledby="workspace-focus-heading">
              <div id="workspace-focus-heading" className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                Focus Mode
              </div>
              {[
                { id: 'none', label: 'Normal Workspace' },
                { id: 'preview', label: 'Preview Focus' },
                { id: 'timeline', label: 'Timeline Focus' },
                { id: 'one-panel', label: 'One Panel Only (Inspector)' },
                { id: 'canvas-only', label: 'Hide Everything (Zen)' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`focus-${m.id}`}
                  aria-pressed={focusMode === m.id}
                  onClick={() => {
                    setFocusMode(m.id as FocusMode)
                    setLayoutOpen(false)
                  }}
                  className={`flex min-h-8 items-center justify-between rounded-none px-2 py-1.5 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
                    focusMode === m.id ? 'bg-brand/20 text-brand-400 font-medium' : 'text-ink-300'
                  }`}
                >
                  <span>{m.label}</span>
                  {focusMode === m.id && <Check size={14} className="text-brand-400" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="md:hidden">
        <button type="button" aria-label="Workspace tools" aria-haspopup="menu" aria-expanded={mobileToolsOpen} data-testid="mobile-workspace-tools" className="grid h-10 w-10 place-items-center rounded-md border border-ink-700 bg-ink-800 text-ink-300" onClick={()=>setMobileToolsOpen(!mobileToolsOpen)}><MoreHorizontal size={20}/></button>
        {mobileToolsOpen&&<><div className="fixed inset-0 z-[75]" onPointerDown={()=>setMobileToolsOpen(false)}/><ViewportMenu x={window.innerWidth-240} y={52} testId="mobile-workspace-menu" label="Workspace tools" onClose={()=>setMobileToolsOpen(false)}>{[
          ...(window.innerWidth < 420 ? [
            {name:'Open project',run:()=>projectInput.current?.click()},
            {name:'Save project',run:()=>void onSaveOmniProject()},
          ] : []),
          {name:'Workspace layout',run:()=>setLayoutOpen(true)},
          {name:'Motion Lab templates',run:()=>setTemplateOpen(true)},
          {name:'Composition settings',run:()=>setCompOpen(true)},
          {name:'Appearance & palette',run:()=>{setSettingsCategory('appearance');setSettingsSearch('');setSettingsOpen(true)}},
          {name:'Help & shortcuts',run:()=>useEditor.getState().setHelpOpen(true)},
        ].map(item=><button key={item.name} type="button" className="flex min-h-10 w-full items-center rounded px-3 text-left text-xs hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand" onClick={()=>{setMobileToolsOpen(false);item.run()}}>{item.name}</button>)}</ViewportMenu></>}
      </div>
      <div role="group" aria-label="Help and settings" className="flex items-center gap-1">
        <button
          type="button"
          data-testid="help-info-button"
          data-help="true"
          title="Help and shortcuts"
          aria-label="Help and shortcuts"
          aria-haspopup="dialog"
          onClick={() => useEditor.getState().setHelpOpen(true)}
          className="hidden h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 text-ink-400 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:grid"
        >
          <HelpCircle size={15} />
        </button>

        <button
          type="button"
          ref={settingsButton}
          data-testid="settings-button"
          title="Settings"
          aria-label="Settings"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          aria-controls={settingsOpen ? 'settings-popup' : undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            setSettingsSearch('')
            setSettingsOpen(open => !open)
          }}
          className="grid h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 text-ink-400 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <Settings size={15} />
        </button>

        <button
          type="button"
          data-testid="composition-settings-button"
          title="Composition settings (size, frame rate, background)"
          aria-label="Composition settings"
          aria-haspopup="dialog"
          aria-expanded={compOpen}
          onClick={() => setCompOpen((open) => !open)}
          className="hidden md:grid h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 text-ink-400 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <Settings2 size={15} />
        </button>
      </div>

      <div role="group" aria-label="Project exports" className="flex items-center gap-1">
        {canExportVideo && (
          <button
            type="button"
            data-testid="export-video-btn"
            onClick={() => void onExport()}
            disabled={exporting}
            title={exporting ? 'Export in progress' : 'Export the complete timeline as video'}
            aria-label={exporting ? 'Export in progress' : 'Export video'}
            className="flex h-8 items-center gap-2 rounded-none border border-ink-700 bg-ink-800 px-2 text-xs font-medium transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
          >
            <Download size={15} />
            <span className="hidden sm:inline">{exporting ? 'Exporting…' : 'Export video'}</span>
          </button>
        )}
        <div className="relative" ref={exportMenuRef}>
          <button
            type="button"
            data-testid="export-options-toggle"
            onClick={() => setExportMenuOpen((open) => !open)}
            aria-label="More export formats"
            aria-haspopup="menu"
            aria-expanded={exportMenuOpen}
            title="More export formats"
            className="grid h-8 w-8 place-items-center rounded-none border border-ink-700 bg-ink-800 text-ink-300 transition-colors hover:bg-ink-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <ChevronDown size={14} />
          </button>
          {exportMenuOpen && (
            <div role="menu" aria-label="Export formats" data-testid="subset-export-menu" className="absolute right-0 top-10 z-[90] max-h-[calc(100dvh-56px)] w-80 overflow-y-auto max-w-[calc(100vw-24px)] rounded-xl border border-ink-600 bg-ink-900/[0.98] p-2 shadow-[0_20px_60px_rgba(0,0,0,.65)] backdrop-blur-xl">
              <button
                type="button"
                role="menuitem"
                data-testid="export-omni-option"
                onClick={() => { setExportMenuOpen(false); void onSaveOmniProject() }}
                className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-100 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <Save size={14} className="text-brand-400" />
                <span className="font-medium">Save editable project (.omni)</span>
              </button>
              <div className="my-2 border-t border-ink-700" />
              {canExportFrames && typeof VideoEncoder !== 'undefined' && (['mp4', 'webm'] as const).map(ext => (
                <div key={ext} className="flex items-center gap-1">
                  <button type="button" role="menuitem" data-testid={`export-fixed-${ext}`} disabled={exporting}
                    title="Render every frame with audio. Use In and Out to save a section."
                    onClick={() => { setExportMenuOpen(false); void onExport(`fixed-${ext}`) }}
                    className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50">
                    <Film size={14} className="shrink-0 text-sky-300" />
                    <span className="flex-1 font-medium">{ext === 'mp4' ? 'MP4' : 'WebM'} · Fixed frame rate</span>
                    <span className="text-ink-300">{projectFps} fps</span>
                  </button>
                  {savePicker && (
                    <button type="button" role="menuitem" data-testid={`export-disk-${ext}`} disabled={exporting}
                      aria-label={`Save ${ext === 'mp4' ? 'MP4' : 'WebM'} directly to disk`}
                      title="Choose a file and save directly to disk for longer exports"
                      onClick={() => { setExportMenuOpen(false); void onExport(`fixed-${ext}`, true) }}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50">
                      <HardDriveDownload size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
              {canExportVideo && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="subset-export-video-option"
                    disabled={exporting}
                    onClick={() => { setExportMenuOpen(false); void onExport() }}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
                  >
                    <Film size={14} className="text-amber-300" />
                    <span className="flex-1 font-medium">Video</span><span className="text-ink-300">MP4 or WebM</span>
                  </button>
                  <button type="button" role="menuitem" data-testid="export-webm-option" disabled={exporting}
                    onClick={() => { setExportMenuOpen(false); void onExport('webm') }}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50">
                    <Film size={14} className="text-amber-300" /><span>WebM only</span>
                  </button>
                </>
              )}
              {canExportFrames && (
                <button type="button" role="menuitem" data-testid="export-frames-option" disabled={exporting}
                  title="Render every frame at project resolution. Uses In/Out if set. No audio. Up to 256 MB per ZIP."
                  onClick={() => { setExportMenuOpen(false); void onExport('frames') }}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50">
                  <ImageIcon size={14} className="text-sky-300" />
                  <span className="flex-1 font-medium">
                    PNG sequence{hasVisibleNonStillTimelineContent
                      ? <span data-testid="png-export-loss-warning" className="text-ink-300"> · No audio</span>
                      : ' (.zip)'}
                  </span>
                  <span className="text-ink-300">{projectFps} fps</span>
                </button>
              )}
              {canExportPng && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="subset-export-png-option"
                    onClick={() => void onExportPng('project')}
                    className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <ImageIcon size={14} className="text-sky-300" />
                    <span className="flex-1 font-medium">PNG still</span>
                    <span className="text-ink-300">{sequenceSettings.width} × {sequenceSettings.height}</span>
                  </button>
                  {(previewSize.width !== sequenceSettings.width || previewSize.height !== sequenceSettings.height) && (
                    <button type="button" role="menuitem" data-testid="subset-export-preview-png"
                      onClick={() => void onExportPng('preview')}
                      className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand">
                      <ImageIcon size={14} className="text-ink-400" />
                      <span className="flex-1">Preview PNG</span>
                      <span className="text-ink-300">{previewSize.width} × {previewSize.height}</span>
                    </button>
                  )}
                </>
              )}
              {canExportObj && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="subset-export-obj-option"
                  onClick={onExportObj}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs text-ink-200 transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <Box size={14} className="text-brand-300" />
                  <span>3D geometry (.obj)</span>
                </button>
              )}
              {!canExportVideo && !canExportPng && !canExportFrames && !canExportObj && (
                <p data-testid="no-subset-export" className="px-2 py-2 text-xs text-ink-300">Add a visible clip for more formats.</p>
              )}
              {canExportObj && (
                <p data-testid="obj-export-loss-warning" className="px-2 py-1 text-xs text-ink-300">
                  OBJ saves primitive shapes only. {hasImported3DModels ? 'Imported models stay in the project.' : 'Save .omni to keep animation and materials.'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <ProxyProgress />
      {settingsOpen && (
        <div
          ref={settingsRef}
          id="settings-popup"
          data-testid="settings-popup"
          role="dialog"
          aria-labelledby="settings-heading"
          className="fixed inset-2 top-12 z-[80] flex flex-col overflow-hidden rounded-2xl border border-ink-600 bg-ink-900/[0.98] shadow-[0_28px_90px_rgba(0,0,0,.72)] backdrop-blur-xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(760px,calc(100dvh-32px))] sm:w-[min(866px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2"
        >
          <header className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-ink-700 p-3 sm:grid-cols-[204px_1fr_auto] sm:px-4">
            <h2 id="settings-heading" className="flex items-center gap-2 text-sm font-semibold text-ink-50">
              <Settings size={16} className="text-ink-400" />Settings
            </h2>
            <button
              type="button"
              aria-label="Close settings"
              onClick={() => { setSettingsOpen(false); settingsButton.current?.focus() }}
              className="grid h-8 w-8 place-items-center rounded text-ink-400 hover:bg-ink-700 hover:text-white focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X size={16} />
            </button>
            <label className="relative col-span-2 block sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input
                type="search"
                aria-label="Search settings"
                placeholder="Search settings"
                value={settingsSearch}
                onChange={(event) => setSettingsSearch(event.target.value)}
                className="h-9 w-full rounded-lg border border-ink-700 bg-ink-950/70 pl-9 pr-3 text-xs text-ink-200 outline-none placeholder:text-ink-500 focus:border-brand focus:ring-1 focus:ring-brand/40"
              />
            </label>
          </header>
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            <nav
              aria-label="Settings categories"
              className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-ink-700 bg-ink-950/35 p-1.5 scrollbar-none sm:w-56 sm:flex-col sm:overflow-x-hidden sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-2.5"
            >
              {SETTINGS_CATEGORIES.map((category) => {
                const meta = SETTINGS_CATEGORY_META[category]
                const CategoryIcon = meta.icon
                return (
                  <button
                    key={category}
                    data-testid="settings-category"
                    data-category-id={category}
                    aria-pressed={settingsCategory === category}
                    title={meta.description}
                    onClick={() => { setSettingsCategory(category); setSettingsSearch('') }}
                    className={`group flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-left text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand sm:h-10 sm:w-full sm:px-3 ${
                      settingsCategory === category
                        ? 'bg-brand/20 text-brand-100 ring-1 ring-inset ring-brand/25'
                        : 'text-ink-400 hover:bg-ink-800 hover:text-white'
                    }`}
                  >
                    <CategoryIcon size={14} className="shrink-0" />
                    <span className="whitespace-nowrap font-medium sm:truncate">{meta.label}</span>
                  </button>
                )
              })}
            </nav>
            <section ref={settingsContent} className="min-w-0 flex-1 overflow-y-auto p-3 text-xs sm:p-5">
              <h3 className="mb-4 flex items-center justify-between gap-3 border-b border-ink-800 pb-3 text-sm font-semibold text-ink-50">
                {searching ? 'Search results' : SETTINGS_CATEGORY_META[settingsCategory].label}
                {searching && <span className="text-xs font-normal text-ink-400">{settingsMatches.length}</span>}
              </h3>
              {searching && (
                <div data-testid="settings-search-results" className="space-y-2">
                  {settingsMatches.length === 0 ? (
                    <p className="text-xs text-ink-500">No available settings match.</p>
                  ) : (
                    settingsMatches.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          searchTarget.current = item.testId
                          setSettingsCategory(item.category)
                          setSettingsSearch('')
                        }}
                        className="group block w-full rounded-lg border border-ink-800 bg-ink-950/35 px-3 py-2.5 text-left transition-colors hover:border-brand/40 hover:bg-brand/5"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs font-medium text-ink-100">{item.label}</span>
                          <span className="text-[10px] text-ink-400">{SETTINGS_CATEGORY_META[item.category].label}</span>
                        </span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-ink-400">{item.description}</span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {!searching && settingsCategory === 'timeline' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2" data-testid="settings-project-summary">
                    {[
                      ['Canvas', `${sequenceSettings.width} × ${sequenceSettings.height}`],
                      ['Timebase', `${projectFps} fps`],
                      ['Duration', `${projectDuration.toFixed(1)} s`],
                    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border border-ink-800 bg-ink-950/45 p-2.5"><span className="block text-[9px] uppercase tracking-wide text-ink-500">{label}</span><span className="mt-1 block truncate text-[11px] font-semibold text-ink-100" title={value}>{value}</span></div>)}
                  </div>
                  <div className="rounded-xl border border-ink-700 bg-ink-950/30 p-3">
                    <label className="block text-xs text-ink-300">
                      <span className="mb-2 block font-medium text-ink-100">Project frame rate</span>
                      <select
                        data-testid="setting-project-fps"
                        aria-label="Project frame rate"
                        value={projectFps}
                        onChange={(event) => setProjectFps(Number(event.target.value))}
                        className="h-9 w-full rounded-lg border border-ink-700 bg-ink-800 px-2 text-xs text-ink-200 outline-none focus:border-brand"
                      >
                        {[23.976, 24, 25, 29.97, 30, 50, 59.94, 60, 120].map((rate) => (
                          <option key={rate} value={rate}>{rate} fps</option>
                        ))}
                      </select>

                    </label>
                  </div>
                  <label className="flex items-center justify-between gap-4 rounded-xl border border-ink-800 bg-ink-950/30 p-3 text-xs text-ink-300">
                    <span className="font-medium text-ink-100" title="Align clips with edges, markers and the playhead">Timeline snapping</span>
                    <input data-testid="setting-timeline-snapping" aria-label="Timeline snapping" type="checkbox" checked={snapping} onChange={() => toggleSnapping()} className="h-4 w-4 shrink-0 accent-brand" />
                  </label>
                  {(projectFps === 29.97 || projectFps === 59.94) && (
                    <label className="flex items-center justify-between gap-4 rounded-xl border border-ink-800 bg-ink-950/30 p-3 text-xs text-ink-300">
                      <span>
                        <span className="block">Drop frame timecode</span>
                        <span className="mt-1 block text-[10px] text-ink-500">
                          Changes the timecode display only.
                        </span>
                      </span>
                      <input
                        data-testid="setting-drop-frame"
                        aria-label="Drop frame timecode"
                        type="checkbox"
                        checked={dropFrameTimecode}
                        onChange={(event) => setDropFrameTimecode(event.target.checked)}
                        className="h-4 w-4 accent-brand"
                      />
                    </label>
                  )}
                  <button type="button" onClick={() => setCompOpen(true)} className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-ink-700 bg-ink-800 text-[11px] font-medium text-ink-200 hover:border-brand/50 hover:bg-ink-700"><Settings2 size={13} />Open composition settings</button>
                </div>
              )}

              {!searching && settingsCategory === 'playback' && <PerformanceSettings />}

              {!searching && settingsCategory === 'contextMenu' && (
                <div data-testid="settings-context-menu-section" className="space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="reset-context-menu-btn"
                      onClick={resetContextMenuCommands}
                      className="min-h-7 text-xs text-brand-400 hover:underline shrink-0 ml-2"
                    >
                      Reset Defaults
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                    {[
                      { id: 'cut', label: 'Cut Clip', shortcut: 'Ctrl+X', desc: 'Cut clip to clipboard' },
                      { id: 'copy', label: 'Copy Clip', shortcut: 'Ctrl+C', desc: 'Copy clip to clipboard' },
                      { id: 'paste', label: 'Paste at Playhead', shortcut: 'Ctrl+V', desc: 'Paste copied clip' },
                      { id: 'pasteAttributes', label: 'Paste Attributes', shortcut: 'Ctrl+Alt+V', desc: 'Copy chosen settings to selected clips' },
                      { id: 'duplicate', label: 'Duplicate Clip', shortcut: 'Ctrl+D', desc: 'Duplicate next to clip' },
                      { id: 'split', label: 'Split at Playhead', shortcut: 'Ctrl+B', desc: 'Split clip at current time' },
                      { id: 'marker', label: 'Add Marker', shortcut: 'M', desc: 'Place timeline marker pin' },
                      { id: 'remove-all-gaps', label: 'Remove All Gaps', shortcut: 'Shift+G', desc: 'Close every gap between clips' },
                      { id: 'select-gaps', label: 'Select Gaps', shortcut: 'G', desc: 'Hand-pick which gaps to close' },
                      { id: 'target-track', label: 'Target Track', shortcut: '', desc: 'Click a V1/A1 button, Shift-click to solo' },
                      { id: 'add-transition', label: 'Add Transition', shortcut: '', desc: 'Cross dissolve or wipe' },
                      { id: 'separate-audio', label: 'Separate Audio', shortcut: '', desc: 'Extract audio to new track' },
                      { id: 'isolate-voice', label: 'Voice Isolation', shortcut: '', desc: 'Vocal / Instrumental separation' },
                      { id: 'remove-bg-modal', label: 'Quick Background Cutout', shortcut: '', desc: 'Remove a still image backdrop' },
                      { id: 'compound-clip', label: 'Compound Sequence', shortcut: 'Ctrl+G', desc: 'Group or decompose clips' },
                      { id: 'hide-toggle', label: 'Hide / Unhide Clip', shortcut: 'H', desc: 'Toggle clip visibility' },
                      { id: 'delete', label: 'Delete Clip', shortcut: 'Delete', desc: 'Remove clip from sequence' },
                    ].map((item) => {
                      const enabled = contextMenuEnabledCommands[item.id] !== false
                      const bindingId = contextBindings[item.id] ?? item.id
                      const shortcut = customShortcuts[bindingId] ?? item.shortcut
                      return (
                        <label
                          key={item.id}
                          data-testid={`ctx-setting-toggle-${item.id}`}
                          title={item.desc}
                          className="flex items-center justify-between p-2 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-medium text-ink-200">{item.label}</span>
                              {shortcut && (
                                <span className="px-1.5 py-0.5 rounded bg-ink-800 border border-ink-700 text-[9px] font-mono text-ink-400">
                                  {shortcut}
                                </span>
                              )}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={() => toggleContextMenuCommand(item.id)}
                            className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              {!searching && settingsCategory === 'shortcuts' && (
                <div data-testid="settings-shortcuts-section" className="space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="reset-shortcuts-btn"
                      onClick={resetCustomShortcuts}
                      className="min-h-7 text-xs text-brand-400 hover:underline shrink-0 ml-2"
                    >
                      Reset All
                    </button>
                  </div>
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {[
                      ...EDITABLE_SHORTCUTS,
                    ].map((item) => {
                      const curKey = Object.prototype.hasOwnProperty.call(customShortcuts, item.id) ? customShortcuts[item.id] : item.defaultKey
                      const conflict = curKey ? EDITABLE_SHORTCUTS.find((other) => {
                        const otherKey = Object.prototype.hasOwnProperty.call(customShortcuts, other.id) ? customShortcuts[other.id] : other.defaultKey
                        return other.id !== item.id && otherKey.toLowerCase() === curKey.toLowerCase()
                      }) : undefined
                      const isEditing = editingShortcutId === item.id
                      return (
                        <div
                          key={item.id}
                          data-testid={`shortcut-row-${item.id}`}
                          className="flex items-center justify-between gap-3 p-1.5 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors"
                        >
                          <span className="min-w-0 text-xs text-ink-200">{item.label}{conflict && <span className="ml-1 block text-[9px] text-amber-300">Conflicts with {conflict.label}</span>}</span>
                          <div className="flex items-center gap-1.5">
                            {isEditing ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  data-testid={`shortcut-input-${item.id}`}
                                  value={editingKeyVal}
                                  onChange={(e) => setEditingKeyVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      if (editingKeyVal.trim()) setCustomShortcut(item.id, editingKeyVal.trim())
                                      setEditingShortcutId(null)
                                    } else if (e.key === 'Escape') {
                                      setEditingShortcutId(null)
                                    }
                                  }}
                                  placeholder="Type key"
                                  className="h-6 w-28 rounded bg-ink-900 border border-brand px-1.5 font-mono text-[11px] text-white outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingKeyVal.trim()) setCustomShortcut(item.id, editingKeyVal.trim())
                                    setEditingShortcutId(null)
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-brand text-[10px] text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  data-testid={`clear-shortcut-${item.id}`}
                                  onClick={() => { setCustomShortcut(item.id, ''); setEditingShortcutId(null) }}
                                  className="px-1.5 py-0.5 rounded border border-ink-700 text-[10px] text-ink-300"
                                >
                                  Clear
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                data-testid={`edit-shortcut-${item.id}`}
                                title={`Click to customize shortcut for ${item.label}`}
                                onClick={() => {
                                  setEditingShortcutId(item.id)
                                  setEditingKeyVal(curKey)
                                }}
                                className="rounded border border-ink-700 bg-ink-800 px-2 py-1 font-mono text-[10px] text-ink-300 hover:border-brand hover:text-white transition-colors"
                              >
                                {curKey || 'Unassigned'}
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {!searching && settingsCategory === 'cursor' && (
                <div data-testid="settings-cursor-section" className="space-y-4">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="reset-cursor-btn"
                      onClick={resetCursorConfig}
                      className="min-h-7 text-xs text-brand-400 hover:underline shrink-0 ml-2"
                    >
                      Reset Defaults
                    </button>
                  </div>

                  {/* Master Toggle */}
                  <label className="flex items-center justify-between p-2.5 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none">
                    <div className="min-w-0 flex-1 pr-2">
                      <span className="text-xs font-medium text-ink-100 block">Custom cursor</span>
                    </div>
                    <input
                      data-testid="toggle-custom-cursor"
                      type="checkbox"
                      checked={cursorConfig.enabled}
                      onChange={(e) => setCursorConfig({ enabled: e.target.checked })}
                      className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                    />
                  </label>

                  {/* Downloaded Cursor Packs */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-ink-300">Pointer style</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'pro-precision', label: 'Pro Precision', desc: 'Compact arrow' },
                          { id: 'mac-gamified', label: 'macOS Gamified', desc: 'Large glowing arrow' },
                          { id: 'mac-sonoma-pro', label: 'macOS Sonoma Pro', desc: 'Classic arrow' },
                          { id: 'cyber-violet', label: 'Cyber Violet', desc: 'Violet and cyan' },
                          { id: 'neo-stealth', label: 'Neo Stealth', desc: 'Monochrome' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`cursor-pack-${item.id}`}
                          title={item.desc}
                          aria-pressed={(cursorConfig.pack || cursorConfig.theme) === item.id}
                          onClick={() => setCursorConfig({ pack: item.id, theme: item.id })}
                          className={`p-2 rounded-lg border text-left transition-all ${
                            (cursorConfig.pack || cursorConfig.theme) === item.id
                              ? 'border-brand bg-brand/20 text-brand-200 shadow-sm'
                              : 'border-ink-700 bg-ink-850 text-ink-400 hover:bg-ink-800 hover:text-ink-200'
                          }`}
                        >
                          <div className="text-xs font-semibold">{item.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Cursor Size */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-ink-300">Pointer size</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'compact', label: 'Compact', desc: '0.70x precision work' },
                          { id: 'standard', label: 'Standard', desc: '0.85x native size' },
                          { id: 'bigger', label: 'Bigger', desc: '1.10x enlarged' },
                          { id: 'mega', label: 'Mega', desc: '1.35x high-vis' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          data-testid={`cursor-size-${item.id}`}
                          title={item.desc}
                          aria-pressed={cursorConfig.size === item.id}
                          onClick={() => setCursorConfig({ size: item.id })}
                          className={`p-2 rounded-lg border text-left transition-all ${
                            cursorConfig.size === item.id
                              ? 'border-brand bg-brand/20 text-brand-200 shadow-sm'
                              : 'border-ink-700 bg-ink-850 text-ink-400 hover:bg-ink-800 hover:text-ink-200'
                          }`}
                        >
                          <div className="text-xs font-semibold">{item.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Refined Contextual Feedback Toggles */}
                  <div className="space-y-2 pt-1">
                    <div className="text-[11px] font-medium text-ink-300">Feedback</div>

                    {/* Contextual Badges */}
                    <label className="flex items-center justify-between p-2 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="text-xs font-medium text-ink-200 block">
                          Drag and help badges
                        </span>
                      </div>
                      <input
                        data-testid="toggle-cursor-badges"
                        type="checkbox"
                        checked={cursorConfig.showBadges}
                        onChange={(e) => setCursorConfig({ showBadges: e.target.checked })}
                        className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                      />
                    </label>

                    {/* Highlight drop targets */}
                    <label className="flex items-center justify-between p-2 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="text-xs font-medium text-ink-200 block">Highlight drop targets</span>
                      </div>
                      <input
                        data-testid="toggle-cursor-drop-reticle"
                        type="checkbox"
                        checked={cursorConfig.showDropReticle !== false}
                        onChange={(e) => setCursorConfig({ showDropReticle: e.target.checked })}
                        className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                      />
                    </label>

                    {/* Show file name while dragging */}
                    <label className="flex items-center justify-between p-2 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="text-xs font-medium text-ink-200 block">Show file name while dragging</span>
                      </div>
                      <input
                        data-testid="toggle-cursor-drag-pill"
                        type="checkbox"
                        checked={cursorConfig.showDragPill !== false}
                        onChange={(e) => setCursorConfig({ showDragPill: e.target.checked })}
                        className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                      />
                    </label>

                    {/* Click Micro-Burst */}
                    <label className="flex items-center justify-between p-2 rounded-lg bg-ink-850 hover:bg-ink-800 transition-colors cursor-pointer select-none">
                      <div className="min-w-0 flex-1 pr-2">
                        <span className="text-xs font-medium text-ink-200 block">Click ripple</span>
                      </div>
                      <input
                        data-testid="toggle-cursor-burst"
                        type="checkbox"
                        checked={cursorConfig.showClickBurst}
                        onChange={(e) => setCursorConfig({ showClickBurst: e.target.checked })}
                        className="h-4 w-4 rounded border-ink-700 bg-ink-800 accent-brand cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Interactive Cursor Test Playground */}
                  <div
                    data-testid="cursor-test-playground"
                    className="p-3 rounded-lg border border-ink-700/80 bg-ink-900/90 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">
                        Test pointer
                      </span>

                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {/* Test Draggable Asset */}
                      <div
                        draggable
                        data-testid="playground-drag-item"
                        data-asset-name="Cyber_Clip.mp4"
                        data-asset-kind="video"
                        className="p-2 rounded bg-ink-800 border border-ink-700 text-center cursor-grab hover:border-emerald-500 transition-colors select-none"
                      >
                        <div className="text-[10px] font-medium text-emerald-400">Drag me</div>

                      </div>

                      {/* Test Drop here */}
                      <div
                        data-drop-target="true"
                        data-testid="playground-drop-target"
                        className="p-2 rounded bg-emerald-950/30 border border-emerald-500/50 text-center select-none"
                      >
                        <div className="text-[10px] font-medium text-emerald-300">Drop here</div>

                      </div>

                      {/* Test Info Button */}
                      <button
                        type="button"
                        data-testid="playground-help-btn"
                        data-help="true"
                        title="Preview the help cursor"
                        className="p-2 rounded bg-ink-800 border border-ink-700 text-center hover:border-amber-500 transition-colors"
                      >
                        <div className="text-[10px] font-medium text-amber-400">Help</div>

                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!searching && settingsCategory === 'accessibility' && (
                <div className="space-y-3">
                <label className="flex items-center justify-between gap-4 text-xs">
                  <span>
                    <span className="block text-ink-200">Hide horizontal overflow</span>
                    <span className="mt-1 block text-ink-500">Use the arrows, wheel or drag to scroll.</span>
                  </span>
                  <input
                    data-testid="toggle-hide-overflow-x"
                    aria-label="Hide horizontal overflow"
                    type="checkbox"
                    checked={hideOverflowX}
                    onChange={(event) => setHideOverflowX(event.target.checked)}
                    className="h-4 w-4 shrink-0 accent-brand"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-xs">
                  <span>
                    <span className="block text-ink-200">Reduce motion</span>
                    <span className="mt-1 block text-ink-500">Minimize nonessential interface animation.</span>
                  </span>
                  <input
                    data-testid="setting-reduced-motion"
                    aria-label="Reduce motion"
                    type="checkbox"
                    checked={reducedMotion}
                    onChange={(event) => setReducedMotion(event.target.checked)}
                    className="h-4 w-4 accent-brand"
                  />
                </label>
                </div>
              )}

              {!searching && settingsCategory === 'appearance' && (
                <div className="space-y-3" data-testid="settings-appearance">
                  <div>
                    <p className="mb-2 text-xs font-medium text-ink-300">Interface style</p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {UI_STYLES.map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          data-testid={`ui-style-${style.id}`}
                          title={style.concept}
                          aria-pressed={uiStyle === style.id}
                          onClick={() => setUiStyle(style.id)}
                          className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${uiStyle === style.id ? 'border-brand bg-brand/15' : 'border-ink-700 bg-ink-900 hover:border-ink-500'}`}
                        >
                          <span className="flex shrink-0 overflow-hidden rounded border border-black/30" aria-hidden>
                            <span className="h-6 w-3.5" style={{ backgroundColor: style.swatch[0] }} />
                            <span className="h-6 w-3.5" style={{ backgroundColor: style.swatch[1] }} />
                            <span className="h-6 w-2" style={{ backgroundColor: style.swatch[2] }} />
                          </span>
                          <span className="min-w-0 text-xs font-medium text-ink-100">{style.name}</span>
                          {uiStyle === style.id && <Check size={15} aria-hidden className="ml-auto shrink-0 text-brand-400" />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium text-ink-300">Accent palette</p>
                    <div role="group" aria-label="Accent palette" className="grid grid-cols-2 gap-2">
                      {UI_PALETTES.map((palette) => (
                        <button
                          key={palette.id}
                          type="button"
                          data-testid={`ui-palette-${palette.id}`}
                          title={palette.note}
                          aria-pressed={uiPalette === palette.id}
                          onClick={() => setUiPalette(palette.id)}
                          className={`flex min-h-10 min-w-0 items-center gap-2 rounded-md border px-2.5 text-left text-xs ${uiPalette === palette.id ? 'border-brand bg-brand/15 text-white' : 'border-ink-700 bg-ink-900 text-ink-300 hover:border-ink-500'}`}
                        >
                          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: palette.accent }} />
                          <span className="min-w-0 text-xs font-medium">{palette.name}</span>
                        </button>
                      ))}
                    </div>

                  </div>
                </div>
              )}

              {!searching && settingsCategory === 'dockers' && (
                <div className="space-y-3" data-testid="settings-dockers">
                  <p className="flex items-center justify-between text-xs text-ink-400">
                    Workspace <span className="capitalize text-ink-100" data-testid="dockers-active-mode">{workspacePreset}</span>
                  </p>
                  <div>
                    <p className="mb-2 text-xs font-medium text-ink-300">Left rail panels</p>
                    <div className="space-y-1">
                      {([
                        ['media', 'Media'], ['omniframe', 'OmniFrame'], ['audio', 'Audio'], ['tracking', 'Tracking'],
                        ['relationships', 'Relationships'], ['drawing', 'Drawing'], ['transitions', 'Transitions'],
                        ['effects', 'Effects / LUT'], ['text', 'Text'], ['threed', '3D Scene'], ['rigging', 'Rigging'], ['pack', 'Pack'],
                      ] as const).map(([id, label]) => (
                        <label key={id} className="flex min-h-7 cursor-pointer items-center justify-between gap-4 text-xs">
                          <span className="text-ink-200">{label}</span>
                          <input
                            data-testid={`docker-toggle-left-${id}`}
                            aria-label={`Show ${label} on the left rail`}
                            type="checkbox"
                            checked={dockerPrefs.leftTabs[id] !== false}
                            onChange={(event) => setDockerPref('leftTabs', id, event.target.checked)}
                            className="h-4 w-4 shrink-0 accent-brand"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium text-ink-300">Right panel sub-tools</p>
                    <div className="space-y-1">
                      {([
                        ['masking', 'Masking'], ['smart-patch', 'Smart Patch'], ['rotomask', 'RotoMask'],
                      ] as const).map(([id, label]) => (
                        <label key={id} className="flex min-h-7 cursor-pointer items-center justify-between gap-4 text-xs">
                          <span className="text-ink-200">{label}</span>
                          <input
                            data-testid={`docker-toggle-right-${id}`}
                            aria-label={`Show ${label} in the right sub-tool dock`}
                            type="checkbox"
                            checked={dockerPrefs.rightSubtools[id] !== false}
                            onChange={(event) => setDockerPref('rightSubtools', id, event.target.checked)}
                            className="h-4 w-4 shrink-0 accent-brand"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!searching && settingsCategory === 'ai' && (
                <div className="space-y-3 text-xs">
                  <label className="flex flex-wrap items-center justify-between gap-2 text-ink-100">
                    Audio isolation model
                    <select
                      data-testid="setting-audio-isolation-model"
                      className="h-9 max-w-full rounded border border-ink-700 bg-ink-950 px-2"
                      value={audioModel}
                      onChange={event => setAudioModel(event.target.value as typeof audioModel)}
                    >
                      <option value="omni-voicetarget">Voice Target</option>
                      <option value="dsp-crossover-fast">Fast crossover</option>
                      <option value="omni-unified">Isolate, denoise and normalize</option>
                      <option value="htdemucs-v4">Demucs v4 (local model required)</option>
                      <option value="omni-denoise-onnx">Voice denoise (keep vocals only)</option>
                      <option value="rnnoise-xiph">RNNoise (keep vocals only)</option>
                    </select>
                  </label>
                  <div className="rounded-none border border-amber-500/30 bg-amber-500/10 p-2 text-[10px] leading-relaxed text-amber-200">
                    <strong>Enter an API key only.</strong> This tab sends it to the selected provider. Use a restricted key with spending limits.
                  </div>
                  <div className="space-y-2 rounded-none border border-fuchsia-500/25 bg-fuchsia-500/5 p-2" data-testid="gif-provider-api-settings">
                    <div>
                      <p className="font-semibold text-ink-100">GIF and sticker provider keys</p>
                      <p className="mt-0.5 text-[10px] leading-snug text-ink-500">Used by Media → GIF Library. Keys stay in this browser tab and are never written into projects or exports.</p>
                    </div>
                    <label className="block text-ink-300">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider">GIPHY API key</span>
                      <input
                        data-testid="setting-giphy-api-key"
                        aria-label="GIPHY API key"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        value={giphyApiKey}
                        onChange={(event) => { setGiphyApiKey(event.target.value); setGifProviderKey('giphy', event.target.value) }}
                        placeholder="GIPHY developer key"
                        className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                      />
                    </label>
                    <label className="block text-ink-300">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider">Klipy API key</span>
                      <input
                        data-testid="setting-klipy-api-key"
                        aria-label="Klipy API key"
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        value={klipyApiKey}
                        onChange={(event) => { setKlipyApiKey(event.target.value); setGifProviderKey('klipy', event.target.value) }}
                        placeholder="Klipy developer key"
                        className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                      />
                    </label>
                  </div>
                  <div className="space-y-2 rounded-none border border-cyan-500/25 bg-cyan-500/5 p-2" data-testid="stock-provider-api-settings">
                    <div>
                      <p className="font-semibold text-ink-100">Stock photo provider keys</p>
                      <p className="mt-0.5 text-[10px] leading-snug text-ink-500">Used by 3D → Asset Library for automatic high-resolution image search. Keys stay in this browser tab.</p>
                    </div>
                    <label className="block text-ink-300">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider">Unsplash access key</span>
                      <input data-testid="setting-unsplash-api-key" aria-label="Unsplash API key" type="password" autoComplete="off" spellCheck={false} value={unsplashApiKey} onChange={(event) => { setUnsplashApiKey(event.target.value); setStockProviderKey('unsplash', event.target.value) }} placeholder="Unsplash access key" className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs" />
                    </label>
                    <label className="block text-ink-300">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider">Pexels API key</span>
                      <input data-testid="setting-pexels-api-key" aria-label="Pexels API key" type="password" autoComplete="off" spellCheck={false} value={pexelsApiKey} onChange={(event) => { setPexelsApiKey(event.target.value); setStockProviderKey('pexels', event.target.value) }} placeholder="Pexels API key" className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs" />
                    </label>
                  </div>
                  <label className="block text-ink-300">
                    <span className="mb-1 block">Provider</span>
                    <select
                      data-testid="setting-ai-provider"
                      aria-label="AI provider"
                      value={aiProvider}
                      onChange={(event) => selectAiProvider(event.target.value as AiProviderId)}
                      className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                    >
                      {AI_PROVIDERS.map((provider) => (
                        <option key={provider.id} value={provider.id}>
                          {provider.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {aiProvider === 'custom' && (
                    <label className="block text-ink-300">
                      <span className="mb-1 block">HTTPS API base URL</span>
                      <input
                        aria-label="Custom AI endpoint"
                        type="url"
                        placeholder="https://example.com/v1"
                        value={aiEndpoint}
                        onChange={(event) => setAiEndpoint(event.target.value)}
                        className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                      />
                      <span className="mt-1 block text-[10px] text-ink-500">
                        Must implement the OpenAI compatible /chat/completions endpoint. Do not paste JavaScript or
                        configuration code.
                      </span>
                    </label>
                  )}
                  <label className="block text-ink-300">
                    <span className="mb-1 block">Model ID</span>
                    <input
                      data-testid="setting-ai-model"
                      aria-label="AI model ID"
                      autoComplete="off"
                      value={aiModel}
                      onChange={(event) => setAiModel(event.target.value)}
                      className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                    />
                    <span className="mt-1 block text-[10px] text-ink-500">
                      Use the model ID from your provider.
                    </span>
                  </label>
                  <label className="block text-ink-300">
                    <span className="mb-1 block">API key</span>
                    <input
                      data-testid="setting-ai-api-key"
                      aria-label="AI API key"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={AI_PROVIDERS.find((provider) => provider.id === aiProvider)?.keyPrefixHint}
                      value={aiApiKey}
                      onChange={(event) => setAiApiKey(event.target.value)}
                      className="h-8 w-full rounded-none border border-ink-700 bg-ink-800 px-2 text-xs"
                    />
                    <span className="mt-1 block text-[10px] text-ink-500">
                      Stored in memory only; cleared when the tab closes. Obtain it from the provider's official
                      console.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={aiTestState === 'testing'}
                    onClick={testProvider}
                    className="h-8 rounded-none border border-ink-600 bg-ink-800 px-3 text-xs text-ink-200 hover:bg-ink-700 disabled:opacity-50"
                  >
                    {aiTestState === 'testing' ? 'Testing…' : 'Test connection'}
                  </button>
                  {aiTestMessage && (
                    <p
                      role="status"
                      className={aiTestState === 'success' ? 'text-emerald-400' : 'text-red-400'}
                    >
                      {aiTestMessage}
                    </p>
                  )}

                  <div className="rounded-none border border-ink-700 bg-ink-900 p-2" data-testid="ai-connection-card">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${aiConnection.status === 'connected' ? 'bg-emerald-400' : aiConnection.status === 'error' ? 'bg-red-400' : aiConnection.status === 'testing' ? 'bg-amber-400' : 'bg-ink-500'}`} />
                      <span className="font-semibold text-ink-100" data-testid="ai-connection-status">
                        {aiConnection.status === 'connected' ? 'Connected' : aiConnection.status === 'error' ? 'Connection failed' : aiConnection.status === 'testing' ? 'Testing…' : 'Not tested yet'}
                      </span>
                      {aiConnection.latencyMs !== null && <span className="text-ink-500">{aiConnection.latencyMs} ms</span>}
                      {aiConnection.at > 0 && <span className="ml-auto text-[10px] text-ink-500">{new Date(aiConnection.at).toLocaleTimeString()}</span>}
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-ink-500">
                      Key sent only to {AI_PROVIDERS.find((provider) => provider.id === aiProvider)?.label || 'your provider'}.
                    </p>
                  </div>

                  <div className="rounded-none border border-ink-700 bg-ink-900 p-2" data-testid="model-equivalents">
                    <p className="mb-2 text-xs font-medium text-ink-300">Choose a model — equivalents per job</p>
                    <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Model capability">
                      {MODEL_CAPABILITIES.map((cap) => (
                        <button
                          key={cap.id}
                          type="button"
                          data-testid={`model-cap-${cap.id}`}
                          aria-pressed={modelCap === cap.id}
                          onClick={() => setModelCap(cap.id)}
                          className={`h-6 rounded-full border px-2 text-[10px] ${modelCap === cap.id ? 'border-brand bg-brand/20 text-white' : 'border-ink-700 text-ink-400 hover:border-ink-500'}`}
                        >
                          {cap.label}
                        </button>
                      ))}
                    </div>
                    <p className="mb-1 text-[10px] text-ink-500">{MODEL_CAPABILITIES.find((c) => c.id === modelCap)?.note}, on {AI_PROVIDERS.find((provider) => provider.id === aiProvider)?.label}:</p>
                    <div className="space-y-1">
                      {equivalentsFor(modelCap, aiProvider).length ? equivalentsFor(modelCap, aiProvider).map((eq) => (
                        <button
                          key={eq.model}
                          type="button"
                          data-testid="model-option"
                          data-model-id={eq.model}
                          aria-pressed={aiModel === eq.model}
                          onClick={() => { setAiModel(eq.model); setAiCapabilityModel(modelCap, eq.model) }}
                          className={`flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left ${aiModel === eq.model ? 'border-brand bg-brand/15 text-white' : 'border-ink-700 text-ink-300 hover:border-ink-500'}`}
                        >
                          <span className="min-w-0 flex-1 truncate font-mono text-[10px]">{eq.model}</span>
                          <span className={`shrink-0 rounded-full px-1.5 py-px text-[9px] ${eq.tier === 'flagship' ? 'bg-brand/25 text-brand-200' : eq.tier === 'fast' ? 'bg-sky-500/20 text-sky-200' : 'bg-emerald-500/20 text-emerald-200'}`}>{eq.tier}</span>
                          {aiCapabilityModels[modelCap] === eq.model && <span className="shrink-0 text-[9px] text-brand-400">in use</span>}
                        </button>
                      )) : (
                        <p className="text-[10px] text-ink-500">No curated {modelCap} model on this provider — type any model ID above, or pick an equivalent below and switch provider.</p>
                      )}
                    </div>
                    <p className="mt-2 text-[10px] text-ink-500">Same job on other providers:</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {equivalentAcrossProviders(modelCap).filter((eq) => eq.provider !== aiProvider).slice(0, 8).map((eq) => (
                        <button
                          key={`${eq.provider}:${eq.model}`}
                          type="button"
                          data-testid="model-equivalent-other"
                          onClick={() => { selectAiProvider(eq.provider); setAiModel(eq.model); setAiCapabilityModel(modelCap, eq.model) }}
                          className="rounded-full border border-ink-700 px-2 py-1 font-mono text-[9px] text-ink-400 hover:border-brand hover:text-white"
                          title={`Switch to ${eq.provider} and use ${eq.model}`}
                        >
                          {eq.provider}: {eq.model}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-none border border-ink-700 bg-ink-900 p-2" data-testid="training-center">
                    <p className="mb-2 text-xs font-medium text-ink-300">Train your own model</p>
                    <p className="text-[10px] leading-snug text-ink-500">
                      Export training examples from saved effects or upload them to your provider for fine-tuning.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
                      <span data-testid="finetune-stats">{ftDataset.examples} examples, ≈{ftDataset.estTokens} tokens</span>
                      <button type="button" data-testid="finetune-download" disabled={!ftDataset.examples} onClick={() => downloadTextFile('omniframe-training.jsonl', ftDataset.jsonl)} className="h-6 rounded border border-ink-600 bg-ink-800 px-2 text-[10px] text-ink-100 hover:border-brand disabled:opacity-40">
                        Download JSONL
                      </button>
                    </div>
                    {ftDataset.warnings.map((w) => (
                      <p key={w} className="mt-1 text-[10px] text-amber-300">{w}</p>
                    ))}
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      <label className="block text-[10px] text-ink-400">Base model
                        <select data-testid="finetune-base" value={ftBase} onChange={(e) => setFtBase(e.target.value)} className="mt-0.5 h-7 w-full rounded border border-ink-700 bg-ink-800 px-1 text-[10px] text-ink-100">
                          {(FINETUNE_BASES[aiProvider] || []).map((m) => (<option key={m} value={m}>{m}</option>))}
                          {!(FINETUNE_BASES[aiProvider] || []).length && <option value={ftBase}>{ftBase || '— pick OpenAI/Together/Mistral —'}</option>}
                        </select>
                      </label>
                      <label className="block text-[10px] text-ink-400">Epochs
                        <input data-testid="finetune-epochs" type="number" min={1} max={10} value={ftEpochs} onChange={(e) => setFtEpochs(Math.min(10, Math.max(1, Number(e.target.value) || 3)))} className="mt-0.5 h-7 w-full rounded border border-ink-700 bg-ink-800 px-1 text-[10px] text-ink-100" />
                      </label>
                      <label className="block text-[10px] text-ink-400">Name suffix
                        <input data-testid="finetune-suffix" value={ftSuffix} onChange={(e) => setFtSuffix(e.target.value)} className="mt-0.5 h-7 w-full rounded border border-ink-700 bg-ink-800 px-1 text-[10px] text-ink-100" />
                      </label>
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        data-testid="finetune-submit"
                        disabled={ftBusy || !ftDataset.examples || aiConnection.status !== 'connected'}
                        onClick={submitFineTune}
                        className="h-7 flex-1 rounded bg-brand px-2 text-[11px] font-semibold text-white hover:bg-brand/85 disabled:opacity-40"
                        title={aiConnection.status !== 'connected' ? 'Test the connection first' : 'Upload the dataset and start the job'}
                      >
                        {ftBusy ? 'Working…' : 'Start fine-tune job'}
                      </button>
                      {ftJob && (
                        <button type="button" data-testid="finetune-poll" disabled={ftBusy} onClick={pollFineTune} className="h-7 rounded border border-ink-600 bg-ink-800 px-2 text-[10px] text-ink-100 hover:border-brand disabled:opacity-40">
                          Check status
                        </button>
                      )}
                    </div>
                    {ftJob && <p className="mt-1 font-mono text-[9px] text-ink-500" data-testid="finetune-job">{ftJob.id}, {ftJob.status}{ftJob.model ? `, ${ftJob.model}` : ''}</p>}
                    {ftMessage && <p className="mt-1 text-[10px] leading-snug text-ink-400" role="status">{ftMessage}</p>}
                                      </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {exporting && createPortal(
        <div className="fixed bottom-4 right-4 z-[1000] w-72 max-w-[calc(100vw-2rem)] bg-ink-850 border border-ink-700 rounded-lg shadow-xl p-3 of-fade">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span role="status" className="text-xs text-ink-300">{status}</span>
            {exportController.current && <button type="button" data-testid="cancel-video-export" onClick={() => exportController.current?.abort()} className="rounded px-2 py-1 text-xs text-ink-200 hover:bg-ink-700 focus-visible:ring-2 focus-visible:ring-brand">Cancel</button>}
          </div>
          <div className="h-1.5 rounded-full bg-ink-700 overflow-hidden">
            <div className="h-full bg-brand transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <div className="text-[11px] text-ink-500 mt-1 text-right">{Math.round(progress * 100)}%</div>
        </div>, document.body
      )}

      <LayoutManagerModal isOpen={layoutModalOpen} onClose={() => setLayoutModalOpen(false)} />
      {compOpen && <CompositionSettingsModal onClose={() => setCompOpen(false)} />}
      <TemplatePickerModal isOpen={templateOpen} onClose={() => setTemplateOpen(false)} />
    </header>
  )
}
