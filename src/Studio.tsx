import { PreviewCacheMenu } from './components/PreviewCacheControls'
import { ViewportMenu } from './components/ViewportMenu'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  Clipboard,
  ClipboardPaste,
  Copy,
  Scissors,
  Trash2,
  Upload,
  Files,
  AudioLines,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  Blend,
  ImageOff,
  Minimize2,
  Plus,
  Mic,
  Music2,
  ChevronRight,
  Layers,
  MousePointer2,
  Target,
  FolderOutput,
  FolderOpen,
  Bookmark,  CircleHelp,
} from 'lucide-react'
import { compactWorkspaceQuery, useEditor } from './store'
import { PasteAttributesDialog, prepareAttributePaste, type AttributePaste } from './components/PasteAttributesDialog'
import { HelpModal } from './components/HelpModal'
import type { Clip, Transition } from './types'
import { readClipClipboard, writeClipClipboard } from './lib/clipClipboard'
import { VoiceIsolationModal } from './components/VoiceIsolationModal'
import { BackgroundRemovalModal } from './components/BackgroundRemovalModal'
import { executeVoiceIsolationForClip } from './lib/voiceIsolation'
import { MarkerPopup } from './components/MarkerPopup'
import { MARKER_KINDS } from './lib/markers'
import { shortcutMatches } from './lib/settingsRegistry'

type ContextTarget =
  | { type: 'EMPTY_EDITOR' }
  | { type: 'CANVAS' }
  | { type: 'MEDIA_PANEL' }
  | { type: 'TRACK_LANE'; trackId: string }
  | { type: 'TRANSITION'; transition: Transition }
  | { type: 'VIDEO_CLIP' | 'AUDIO_CLIP' | 'IMAGE_CLIP' | 'COMPOUND_CLIP'; clip: Clip }

type ContextState = ContextTarget & { x: number; y: number; anchorX: number; anchorY: number }
import { TopBar } from './components/TopBar'
import { LeftDock } from './components/LeftDock'
import { Preview } from './components/Preview'
import { RightPanel } from './components/RightPanel'
import { ModelLoadOverlay } from './components/ModelLoadOverlay'
import { Timeline } from './components/Timeline'

const SlowMotionDialog = lazy(() => import('./components/SlowMotionDialog'))

export default function Studio() {
  const voiceModal = useEditor((s) => s.voiceModal)
  const closeVoiceModal = useEditor((s) => s.closeVoiceModal)
  const [isBgModalOpen, setIsBgModalOpen] = useState(false)
  const [bgModalClipId, setBgModalClipId] = useState<string | undefined>(undefined)
  const importFiles = useEditor((s) => s.importFiles)
  const removeClip = useEditor((s) => s.removeClip)
  const selectedClipId = useEditor((s) => s.selectedClipId)
  const undo = useEditor((s) => s.undo)
  const redo = useEditor((s) => s.redo)
  const canUndo = useEditor((s) => s.past.length > 0)
  const canRedo = useEditor((s) => s.future.length > 0)
  const insertClipCopy = useEditor((s) => s.insertClipCopy)
  const toggleClipHidden = useEditor((s) => s.toggleClipHidden)
  const extractAudio = useEditor((s) => s.extractAudio)
  const [slowMotionClip, setSlowMotionClip] = useState<Clip | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextState | null>(null)
  const [pasteRequest, setPasteRequest] = useState<AttributePaste | null>(null)
  useEffect(() => useEditor.subscribe((state, prev) => {
    if (state.projectGeneration !== prev.projectGeneration || state.activeSequenceId !== prev.activeSequenceId) {
      setContextMenu(null)
      setPasteRequest(null)
    }
  }), [])
  const [activeSubmenuId, setActiveSubmenuId] = useState<string | null>(null)
  const hoveredSubmenu = useRef<string | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // A rubber-band lasso owns the right button: once it engages, any menu the
  // initial press opened must go, or it sits over the timeline being dragged.
  const lassoEngagedAt = useEditor((s) => s.lassoEngagedAt)
  useEffect(() => {
    if (lassoEngagedAt > 0) {
      setContextMenu(null)
      setActiveSubmenuId(null)
    }
  }, [lassoEngagedAt])

  useEffect(() => {
    if (!contextMenu) {
      hoveredSubmenu.current = null
      setActiveSubmenuId(null)
      return
    }
    const close = () => {
      setContextMenu(null)
      setActiveSubmenuId(null)
    }
    const handleOutside = (event: Event) => {
      const target = event.target as Node | null
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return
      }
      close()
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }

    window.addEventListener('pointerdown', handleOutside, true)
    window.addEventListener('mousedown', handleOutside, true)
    window.addEventListener('touchstart', handleOutside, true)
    window.addEventListener('click', handleOutside, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', handleOutside, true)
      window.removeEventListener('mousedown', handleOutside, true)
      window.removeEventListener('touchstart', handleOutside, true)
      window.removeEventListener('click', handleOutside, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  // UI style + palette (Settings → Appearance) drive html[data-ui-*] rules.
  const uiStyle = useEditor((s) => s.uiStyle)
  const uiPalette = useEditor((s) => s.uiPalette)
  useEffect(() => {
    document.documentElement.dataset.uiStyle = uiStyle
    document.documentElement.dataset.uiPalette = uiPalette
  }, [uiStyle, uiPalette])

  // Settings-backed global shortcuts. Inputs, dialogs and menus own their
  // keystrokes; the editing surface consumes only exact configured chords.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || target.closest('input, textarea, select, option, [role="dialog"], [role="menu"], [role="listbox"]'))) return
      const state = () => useEditor.getState()
      const binding = (id: string) => state().customShortcuts[id]
      const run = (id: string, action: () => void): boolean => {
        if (!shortcutMatches(event, binding(id))) return false
        event.preventDefault()
        action()
        return true
      }
      const selected = () => state().clips.find((clip) => clip.id === state().selectedClipId)
      const addMarker = (kind?: string) => {
        const s = state()
        const existing = s.markers.find((marker) => Math.abs(marker.time - s.playhead) < 0.1)
        if (existing) { s.setActiveMarkerModalId(existing.id); return }
        const definition = MARKER_KINDS.find((item) => item.id === (kind || s.lastMarkerKind || 'beat')) || MARKER_KINDS[0]
        const id = s.addMarker({ time: s.playhead, label: `${definition.label} ${s.markers.length + 1}`, color: definition.color, kind: definition.id })
        s.setActiveMarkerModalId(id)
      }

      if (run('undo', () => state().undo())) return
      if (run('redo', () => state().redo())) return
      if (run('cut', () => { const clip = selected(); if (clip) { writeClipClipboard(clip); state().removeClip(clip.id) } })) return
      if (run('copy', () => { const clip = selected(); if (clip) writeClipClipboard(clip) })) return
      if (run('pasteAttributes', () => setPasteRequest(prepareAttributePaste(readClipClipboard(), state().selectedClipId)))) return
      if (run('paste', () => { const clip = readClipClipboard(); if (clip) state().insertClipCopy(clip, state().playhead) })) return
      if (run('split', () => state().splitAt(state().playhead))) return
      if (run('duplicate', () => { const clip = selected(); if (clip) state().insertClipCopy(clip, clip.start + clip.duration) })) return
      if (run('group', () => state().groupSelection())) return
      if (run('ungroup', () => state().ungroupSelection())) return
      if (run('delete', () => {
        const s = state()
        if (s.activeFx) { s.removeActiveFx(); return }
        const ids = s.selectedClipIds.length ? [...s.selectedClipIds] : s.selectedClipId ? [s.selectedClipId] : []
        ids.forEach((id) => state().removeClip(id))
        if (ids.length) state().selectClips([])
      })) return
      if (run('playPause', () => state().togglePlay())) return
      if (run('prevMarker', () => state().jumpToPrevMarker())) return
      if (run('nextMarker', () => state().jumpToNextMarker())) return
      if (run('stepBack', () => { const s = state(); s.pause(); s.setPlayhead(s.playhead - 1 / s.projectFps) })) return
      if (run('stepForward', () => { const s = state(); s.pause(); s.setPlayhead(s.playhead + 1 / s.projectFps) })) return
      if (run('jumpBack', () => { const s = state(); s.pause(); s.setPlayhead(s.playhead - 1) })) return
      if (run('jumpForward', () => { const s = state(); s.pause(); s.setPlayhead(s.playhead + 1) })) return
      if (run('hide', () => { const id = state().selectedClipId; if (id) state().toggleClipHidden(id) })) return
      if (run('selectTool', () => state().setTool('select'))) return
      if (run('bladeTool', () => state().setTool('blade'))) return
      if (run('zoomIn', () => state().zoomBy(1.25))) return
      if (run('zoomOut', () => state().zoomBy(0.8))) return
      if (run('shuttleReverse', () => { const s = state(); s.setSpeed(-(Math.abs(s.speed) || 1)); s.play() })) return
      if (run('shuttleStop', () => state().pause())) return
      if (run('shuttleForward', () => { const s = state(); s.setSpeed(Math.abs(s.speed) || 1); s.play() })) return
      if (run('selectGaps', () => state().setGapSelectMode(!state().gapSelectMode))) return
      if (run('removeGaps', () => { const s = state(); s.removeGaps(s.targetedTrackIds.length ? 'targeted' : 'all') })) return
      if (run('marker', () => addMarker())) return
      if (run('fixMarker', () => addMarker('fix'))) return
      if (run('exportIn', () => state().setExportIn())) return
      if (run('exportOut', () => state().setExportOut())) return
      if (run('clearExportRange', () => state().clearExportRange())) return
      if (run('toggleSnapping', () => state().toggleSnapping())) return
      if (run('effectsPanel', () => state().setLeftTab('effects'))) return
      if (run('mediaPanel', () => state().setLeftTab('media'))) return
      if (run('textPanel', () => state().setLeftTab('text'))) return
      if (run('omniframe', () => state().setLeftTab('omniframe'))) return
      if (run('threed', () => state().setLeftTab('threed'))) return
      if (run('toggleLeftPanel', () => state().setLeftOpen(!state().leftOpen))) return
      if (run('toggleRightPanel', () => state().setRightOpen(!state().rightOpen))) return
      if (run('focusCanvas', () => state().setFocusMode('canvas-only'))) return
      if (run('focusTimeline', () => state().setFocusMode('timeline'))) return
      if (run('focusReset', () => state().setFocusMode('none'))) return
      run('help', () => state().setHelpOpen(true))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Release imported blob URLs when the document is actually leaving. Assets
  // remain live for the project lifetime so preview and export can reuse them.
  useEffect(() => {
    const releaseAssets = () => {
      for (const asset of useEditor.getState().assets) URL.revokeObjectURL(asset.url)
    }
    window.addEventListener('pagehide', releaseAssets)
    return () => window.removeEventListener('pagehide', releaseAssets)
  }, [])

  // Collapse once on entering drawer mode. A soft keyboard or a small resize
  // within the breakpoint should never dismiss the user's open tool.
  useEffect(() => {
    const compact = window.matchMedia(compactWorkspaceQuery)
    let unsubscribe: (() => void) | undefined
    const syncLayout = () => {
      unsubscribe?.()
      if (!compact.matches) return
      useEditor.setState({ leftOpen: false, rightOpen: false })
      // Workspace presets and contextual tools may open panels directly.
      unsubscribe = useEditor.subscribe((state, previous) => {
        if (state.leftOpen && state.rightOpen) {
          useEditor.setState(previous.leftOpen ? { leftOpen: false } : { rightOpen: false })
        }
      })
    }
    compact.addEventListener('change', syncLayout)
    syncLayout()
    return () => {
      compact.removeEventListener('change', syncLayout)
      unsubscribe?.()
    }
  }, [])

  const clipboardClip = contextMenu ? readClipClipboard() : null
  const attributes = contextMenu && 'clip' in contextMenu ? prepareAttributePaste(clipboardClip, contextMenu.clip.id) : null
  const focusMode = useEditor((s) => s.focusMode)
  const setFocusMode = useEditor((s) => s.setFocusMode)
  const setTimelineHeight = useEditor((s) => s.setTimelineHeight)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // The gap picker is a mode, so Escape leaves it first — otherwise the
        // user hits Escape and the overlays stay on screen.
        if (useEditor.getState().gapSelectMode) {
          useEditor.getState().setGapSelectMode(false)
          return
        }
        if (useEditor.getState().focusMode !== 'none') {
          useEditor.getState().setFocusMode('none')
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const onSplitterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const startY = e.clientY
    const startHeight = useEditor.getState().timelineHeight

    const onPointerMove = (ev: PointerEvent) => {
      const deltaY = startY - ev.clientY
      setTimelineHeight(startHeight + deltaY)
    }

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
  }

  const contextCommands = contextMenu ? (
    contextMenu.type === 'TRANSITION'
      ? [
          { id: 'trans-dissolve', label: 'Cross Dissolve', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'cross_dissolve' }) },
          { id: 'trans-dip-black', label: 'Dip to Black', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'dip_to_black' }) },
          { id: 'trans-dip-white', label: 'Dip to White', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'dip_to_white' }) },
          { id: 'trans-wipe-left', label: 'Wipe Left', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'wipe_left' }) },
          { id: 'trans-slide-left', label: 'Slide Left', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'slide_left' }) },
          { id: 'trans-zoom', label: 'Zoom Push', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { type: 'zoom' }) },
          { id: 'trans-dur-15', label: 'Duration: 1.5s', run: () => useEditor.getState().updateTransition(contextMenu.transition.id, { duration: 1.5 }) },
          { id: 'delete', label: 'Delete Transition', shortcut: 'Delete', icon: Trash2, destructive: true, run: () => useEditor.getState().removeTransition(contextMenu.transition.id) },
        ]
      : 'clip' in contextMenu
      ? [
          { id: 'cut', label: 'Cut', shortcut: 'Ctrl+X', icon: Scissors, run: () => { writeClipClipboard(contextMenu.clip); removeClip(contextMenu.clip.id) } },
          { id: 'copy', label: 'Copy', shortcut: 'Ctrl+C', icon: Copy, run: () => { writeClipClipboard(contextMenu.clip) } },
          ...(clipboardClip ? [{ id: 'paste', label: 'Paste at playhead', shortcut: 'Ctrl+V', icon: Clipboard, run: () => insertClipCopy(clipboardClip!, useEditor.getState().playhead) }] : []),
          ...(attributes ? [{ id: 'pasteAttributes', label: 'Paste attributes', shortcut: useEditor.getState().customShortcuts.pasteAttributes, icon: ClipboardPaste, run: () => setPasteRequest(attributes) }] : []),
          { id: 'duplicate', label: 'Duplicate', shortcut: 'Ctrl+D', icon: Files, run: () => insertClipCopy(contextMenu.clip, contextMenu.clip.start + contextMenu.clip.duration) },
          { id: 'help-info', label: 'Tutorial & Info', icon: CircleHelp, run: () => useEditor.getState().setHelpOpen(true) },
          { id: 'split', label: 'Split at Playhead', shortcut: 'Ctrl+B', icon: Scissors, run: () => useEditor.getState().splitAt(useEditor.getState().playhead) },
          {
            id: 'marker',
            label: 'Add Marker',
            shortcut: 'M',
            icon: Bookmark,
            run: () => {
              const s = useEditor.getState()
              const def = MARKER_KINDS.find((d) => d.id === s.lastMarkerKind) || MARKER_KINDS[0]
              const id = s.addMarker({
                time: s.playhead,
                label: `${def.label} ${s.markers.length + 1}`,
                color: def.color,
                kind: def.id,
              })
              s.setActiveMarkerModalId(id)
            },
          },
          ...(contextMenu.type === 'VIDEO_CLIP' || contextMenu.type === 'IMAGE_CLIP' ? [{
            id: 'add-transition',
            label: 'Add Transition',
            icon: Blend,
            run: () => {
              const clp = contextMenu.clip
              const st = useEditor.getState()
              const adj = st.clips.find(
                (c) => c.trackId === clp.trackId && c.id !== clp.id && Math.abs(c.start - (clp.start + clp.duration)) < 0.2,
              )
              st.addTransition({
                type: 'cross_dissolve',
                fromClipId: clp.id,
                toClipId: adj ? adj.id : clp.id,
                trackId: clp.trackId,
                startTime: Math.max(0, clp.start + clp.duration - 0.5),
                duration: 1.0,
                alignment: 'centered',
                enabled: true,
              })
            },
          }] : []),
          ...(contextMenu.type === 'VIDEO_CLIP' ? [{ id: 'separate-audio', label: 'Separate audio', icon: AudioLines, run: () => void extractAudio(contextMenu.clip.id) }] : []),
          ...(contextMenu.type === 'VIDEO_CLIP' || contextMenu.type === 'AUDIO_CLIP' ? [
            {
              id: 'isolate-voice',
              label: 'Isolate Voice',
              icon: Mic,
              submenu: [
                {
                  id: 'isolate-voice-remove',
                  label: 'Remove Vocal (Instrumental)',
                  icon: Music2,
                  run: () => {
                    void executeVoiceIsolationForClip(contextMenu.clip.id, { mode: 'remove_vocal' })
                  },
                },
                {
                  id: 'isolate-voice-keep',
                  label: 'Keep Vocal (Dialogue Only)',
                  icon: Mic,
                  run: () => {
                    void executeVoiceIsolationForClip(contextMenu.clip.id, { mode: 'keep_vocal' })
                  },
                },
              ],
            },
          ] : []),
          ...(contextMenu.type === 'VIDEO_CLIP' || contextMenu.type === 'AUDIO_CLIP' ? [
            {
              id: 'auto-beat',
              label: 'Auto Beat',
              icon: Music2,
              submenu: [
                {
                  id: 'auto-beat-run',
                  label: 'Auto Beat — find the beat',
                  icon: Music2,
                  run: () => {
                    window.dispatchEvent(new CustomEvent('omniframe:auto-beat', { detail: { clipId: contextMenu.clip.id, mode: 'auto' } }))
                  },
                },
                {
                  id: 'auto-beat-custom',
                  label: 'Custom Auto Beat… — teach it one beat',
                  icon: AudioLines,
                  run: () => {
                    window.dispatchEvent(new CustomEvent('omniframe:auto-beat', { detail: { clipId: contextMenu.clip.id, mode: 'custom' } }))
                  },
                },
              ],
            },
          ] : []),
          ...(contextMenu.type === 'IMAGE_CLIP' ? [
            {
              id: 'remove-bg-modal',
              label: 'Quick Background Cutout…',
              icon: ImageOff,
              run: () => {
                setBgModalClipId(contextMenu.clip.id)
                setIsBgModalOpen(true)
              },
            },
          ] : []),
          ...(contextMenu.type === 'COMPOUND_CLIP' ? [
            {
              id: 'open-compound-clip',
              label: 'Open Compound Clip',
              icon: FolderOpen,
              primary: true,
              run: () => {
                if (contextMenu.clip.sourceSequenceId) {
                  useEditor.getState().openSequence(contextMenu.clip.sourceSequenceId)
                }
              },
            },
            {
              id: 'uncompound-clip',
              label: 'Uncompound Clip (Decompose)',
              icon: FolderOutput,
              run: () => {
                useEditor.getState().uncompoundClip(contextMenu.clip.id)
              },
            },
          ] : [
            {
              id: 'create-compound-clip',
              label: 'Create Compound Clip',
              icon: Layers,
              run: () => {
                const selIds = useEditor.getState().selectedClipIds
                const ids = selIds.length > 1 && selIds.includes(contextMenu.clip.id)
                  ? selIds
                  : [contextMenu.clip.id]
                useEditor.getState().createCompoundClip(ids)
              },
            },
          ]),
          { id: 'hide-toggle', label: contextMenu.clip.hidden ? 'Unhide Clip' : 'Hide Clip', shortcut: 'H', icon: contextMenu.clip.hidden ? Eye : EyeOff, run: () => toggleClipHidden(contextMenu.clip.id) },
          { id: 'ripple-delete', label: 'Ripple delete', icon: Minimize2, destructive: true, run: () => removeClip(contextMenu.clip.id, true) },
          { id: 'delete', label: 'Delete', shortcut: 'Delete', icon: Trash2, destructive: true, run: () => removeClip(contextMenu.clip.id) },
        ]
      : contextMenu.type === 'TRACK_LANE'
      ? [
          {
            id: 'remove-all-gaps',
            label: 'Remove All Gaps',
            icon: Minimize2,
            submenu: [
              {
                id: 'gaps-this-track',
                label: 'This Track',
                icon: Minimize2,
                run: () => useEditor.getState().removeGaps('track', contextMenu.trackId),
              },
              {
                id: 'gaps-all-tracks',
                label: 'All Tracks',
                icon: Layers,
                run: () => useEditor.getState().removeGaps('all'),
              },
              ...(useEditor.getState().targetedTrackIds.length > 0
                ? [
                    {
                      id: 'gaps-targeted-tracks',
                      label: 'Targeted Tracks',
                      icon: Target,
                      run: () => useEditor.getState().removeGaps('targeted'),
                    },
                  ]
                : []),
            ],
          },
          {
            id: 'select-gaps',
            label: 'Select Gaps…',
            icon: Trash2,
            run: () => useEditor.getState().setGapSelectMode(true),
          },
          {
            id: 'add-track-above',
            label: 'Add Track Above',
            icon: Plus,
            run: () => {
              const trk = useEditor.getState().tracks.find((t) => t.id === contextMenu.trackId)
              useEditor.getState().createTrack(trk?.type || 'video', 'above', contextMenu.trackId)
            },
          },
          {
            id: 'add-track-below',
            label: 'Add Track Below',
            icon: Plus,
            run: () => {
              const trk = useEditor.getState().tracks.find((t) => t.id === contextMenu.trackId)
              useEditor.getState().createTrack(trk?.type || 'video', 'below', contextMenu.trackId)
            },
          },
          ...(useEditor.getState().tracks.length > 1
            ? [
                {
                  id: 'delete-track',
                  label: 'Delete Track',
                  icon: Trash2,
                  destructive: true,
                  run: () => useEditor.getState().deleteTrack(contextMenu.trackId),
                },
              ]
            : []),
        ]
      : [
          { id: 'add-media', label: contextMenu.type === 'MEDIA_PANEL' ? 'Import media' : 'Add media', shortcut: 'Import', icon: Upload, primary: true, run: () => document.getElementById('topbar-import-input')?.click() },
          // Universal timeline tools. Offered wherever a right-click lands on
          // the timeline but has no clip under the cursor.
          ...(contextMenu.type === 'CANVAS' || contextMenu.type === 'MEDIA_PANEL'
            ? []
            : [
                {
                  id: 'remove-all-gaps',
                  label: 'Remove All Gaps',
                  icon: Minimize2,
                  submenu: [
                    {
                      id: 'gaps-all-tracks',
                      label: 'All Tracks',
                      icon: Layers,
                      run: () => useEditor.getState().removeGaps('all'),
                    },
                    ...(useEditor.getState().targetedTrackIds.length > 0
                      ? [
                          {
                            id: 'gaps-targeted-tracks',
                            label: 'Targeted Tracks',
                            icon: Target,
                            run: () => useEditor.getState().removeGaps('targeted'),
                          },
                        ]
                      : []),
                  ],
                },
                {
                  id: 'select-gaps',
                  label: 'Select Gaps…',
                  icon: Trash2,
                  run: () => useEditor.getState().setGapSelectMode(true),
                },
              ]),
          ...(canUndo ? [{ id: 'undo', label: 'Undo', shortcut: 'Ctrl+Z', icon: Undo2, run: undo }] : []),
          ...(canRedo ? [{ id: 'redo', label: 'Redo', shortcut: 'Ctrl+Shift+Z', icon: Redo2, run: redo }] : []),
        ]
  ) : []

  const contextMenuEnabledCommands = useEditor((s) => s.contextMenuEnabledCommands)
  const filteredCommands = contextCommands.filter((command) => {
    if (!command) return false
    if (command.id in contextMenuEnabledCommands) {
      return contextMenuEnabledCommands[command.id] !== false
    }
    if (command.id === 'create-compound-clip' && contextMenuEnabledCommands['compound-clip'] === false) {
      return false
    }
    return true
  })

  return (
    <div
      className="h-full w-full flex flex-col bg-ink-950 text-ink-100 overflow-hidden no-select"
      onContextMenuCapture={(event) => {
        const element = event.target as HTMLElement
        // Preserve native editing commands for genuine editable fields.
        if (element.closest('input, textarea, [contenteditable="true"]')) return
        // Timeline markers own their right-click (marker menu in Timeline).
        if (element.closest('[data-testid="timeline-marker"], [data-testid="timeline-marker-group"], [data-testid="clip-marker-flag"]')) return
        // Do not open context menu when right-clicking in 3D viewport or Graph Editor canvas (used for camera/viewport panning)
        if (element.closest('[data-testid="three-canvas-wrapper"], [data-testid="graph-svg-canvas"]')) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        event.preventDefault()
        event.stopPropagation()
        // An open popup owns its interaction; never cover it with a parent menu.
        if (element.closest('[role="menu"], [role="listbox"], [role="dialog"], select, option')) return
        const transElement = element.closest<HTMLElement>('[data-testid="timeline-transition"]')
        const transition = transElement
          ? (useEditor.getState().transitions || []).find((tr) => tr.id === transElement.dataset.transitionId)
          : undefined
        const clipElement = element.closest<HTMLElement>('[data-testid="timeline-clip"]')
        const clip = clipElement ? useEditor.getState().clips.find((item) => item.id === clipElement.dataset.clipId) : undefined
        const laneElement = element.closest<HTMLElement>('[data-testid^="track-lane-"]')
        const trackId = laneElement ? laneElement.dataset.testid?.replace('track-lane-', '') : undefined

        const target: ContextTarget = transition
          ? { type: 'TRANSITION', transition }
          : clip
          ? {
              type: clip.kind === 'compound'
                ? 'COMPOUND_CLIP'
                : clip.kind === 'audio'
                ? 'AUDIO_CLIP'
                : clip.kind === 'image'
                ? 'IMAGE_CLIP'
                : 'VIDEO_CLIP',
              clip,
            }
          : trackId
          ? { type: 'TRACK_LANE', trackId }
          : element.closest('[data-testid="preview-stage"]')
            ? { type: 'CANVAS' }
            : element.closest('[data-testid="media-library"]')
              ? { type: 'MEDIA_PANEL' }
              : { type: 'EMPTY_EDITOR' }
        setContextMenu({ ...target, x: event.clientX+4, y: event.clientY+4, anchorX: event.clientX, anchorY: event.clientY })
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (
          e.dataTransfer.types.includes('application/x-omniframe-asset') ||
          e.dataTransfer.types.includes('application/x-omniframe-timeline-item')
        ) {
          return
        }
        if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files)
      }}
    >
      <HelpModal />
      <TopBar />
      {focusMode !== 'none' && (
        <div
          data-testid="focus-mode-banner"
          className="absolute top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-3 py-1.5 bg-ink-900/95 border border-brand/60 rounded-full shadow-2xl backdrop-blur-md text-xs text-ink-200"
        >
          <span className="font-medium text-brand-400">Focus Mode: {focusMode}</span>
          <button
            type="button"
            data-testid="exit-focus-btn"
            onClick={() => setFocusMode('none')}
            className="px-2 py-0.5 rounded-full bg-brand text-white font-medium hover:bg-brand-600 transition-colors shadow-sm"
          >
            Exit (Esc)
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 flex relative">
        <LeftDock />
        <div className="flex-1 min-w-0 flex flex-col">
          <Preview />
          <div
            data-testid="timeline-splitter"
            onPointerDown={onSplitterPointerDown}
            className="h-1.5 w-full bg-ink-800 hover:bg-brand/70 cursor-row-resize transition-colors z-20 shrink-0"
            title="Drag to resize timeline"
          />
          <Timeline onSlowMotion={setSlowMotionClip} />
        </div>
        <RightPanel />
      <ModelLoadOverlay />
      </div>
      {slowMotionClip && <Suspense fallback={null}>
        <SlowMotionDialog clip={slowMotionClip} close={() => setSlowMotionClip(null)} />
      </Suspense>}
      {contextMenu && (
        <ViewportMenu x={contextMenu.x} y={contextMenu.y} onClose={() => setContextMenu(null)} menuRef={menuRef} testId="studio-context-menu" label={`${contextMenu.type.toLowerCase().replace(/_/g, ' ')} actions`} attributes={{'data-context-target':contextMenu.type,'data-anchor-x':contextMenu.anchorX,'data-anchor-y':contextMenu.anchorY}}>
          {'clip' in contextMenu && <PreviewCacheMenu onSlowMotion={setSlowMotionClip} clip={contextMenu.clip} close={() => setContextMenu(null)} />}
          {filteredCommands.map((command, index) => {
            const Icon = 'icon' in command ? command.icon : undefined
            const destructive = 'destructive' in command && command.destructive
            const primary = 'primary' in command && command.primary
            const hasSubmenu = 'submenu' in command && Array.isArray(command.submenu)

            if (hasSubmenu) {
              const isSubmenuOpen = activeSubmenuId === command.id
              return (
                <div key={command.id} className="relative">
                  <button
                    type="button"
                    data-testid={`ctx-cmd-${command.id}`}
                    role="menuitem"
                   
                    aria-label={command.label}
                    aria-haspopup="true"
                    aria-expanded={isSubmenuOpen}
                    onPointerMove={event => {
                      // Opening an inline group can move a different row under
                      // a stationary mouse during keyboard navigation.
                      if (event.pointerType !== 'mouse' || isSubmenuOpen) return
                      hoveredSubmenu.current = command.id
                      setActiveSubmenuId(command.id)
                    }}
                    onClick={() => {
                      setActiveSubmenuId(isSubmenuOpen && hoveredSubmenu.current !== command.id ? null : command.id)
                      hoveredSubmenu.current = null
                    }}
                    onKeyDown={event => {
                      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                      event.preventDefault()
                      event.stopPropagation()
                      hoveredSubmenu.current = null
                      if (event.key === 'ArrowLeft') { setActiveSubmenuId(null); return }
                      const trigger = event.currentTarget
                      setActiveSubmenuId(command.id)
                      requestAnimationFrame(() => {
                        if (document.activeElement === trigger)
                          trigger.nextElementSibling?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
                      })
                    }}
                    className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand ${
                      isSubmenuOpen ? 'bg-ink-700 text-white' : 'hover:bg-ink-700 text-ink-200'
                    }`}
                  >
                    {Icon ? <Icon size={15} aria-hidden="true" className="shrink-0 text-brand-400" /> : null}
                    <span className="min-w-0 flex-1 truncate">{command.label}</span>
                    <ChevronRight size={13} className={`text-ink-400 shrink-0 ${isSubmenuOpen ? 'rotate-90' : ''}`} />
                  </button>

                  {/* Submenu flyout */}
                  {isSubmenuOpen && (
                    <div
                      data-testid={`ctx-submenu-${command.id}`}
                      role="group" aria-label={command.label}
                      onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'Escape') return
                        event.preventDefault()
                        event.stopPropagation()
                        const trigger = event.currentTarget.previousElementSibling
                        if (trigger instanceof HTMLButtonElement) trigger.focus()
                        setActiveSubmenuId(null)
                      }}
                      className="ml-3 mt-1 space-y-0.5 border-l border-ink-600 pl-1"
                    >
                      {command.submenu?.map((subItem) => {
                        const SubIcon = subItem.icon
                        return (
                          <button
                            key={subItem.id}
                            data-testid={`ctx-cmd-${subItem.id}`}
                            role="menuitem"
                            title={subItem.label}
                            aria-label={subItem.label}
                            onClick={() => {
                              subItem.run()
                              setContextMenu(null)
                              setActiveSubmenuId(null)
                            }}
                            className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left font-medium outline-none hover:bg-brand/20 hover:text-white transition-colors truncate focus-visible:ring-2 focus-visible:ring-brand"
                          >
                            <SubIcon size={14} className="text-brand-400 shrink-0" />
                            <span className="truncate">{subItem.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            }

            return (
              <button
                key={command.id}
                data-testid={`ctx-cmd-${command.id}`}
                role="menuitem"
               
                aria-label={command.label}
                onClick={() => {
                  command.run?.()
                  setContextMenu(null)
                  setActiveSubmenuId(null)
                }}
                className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand ${
                  destructive
                    ? 'text-red-400 hover:bg-red-500/10'
                    : primary
                    ? 'bg-brand/10 text-brand-200 hover:bg-brand/20'
                    : 'hover:bg-ink-700'
                }`}
              >
                {Icon ? <Icon size={15} aria-hidden="true" className="shrink-0" /> : null}
                <span className="min-w-0 flex-1 truncate">{command.label}</span>
                {'shortcut' in command && command.shortcut && (
                  <span className="shrink-0 text-[10px] font-normal text-ink-500">
                    {command.shortcut}
                  </span>
                )}
              </button>
            )
          })}
        </ViewportMenu>
      )}

      {pasteRequest && <PasteAttributesDialog request={pasteRequest} close={() => setPasteRequest(null)} />}
      <VoiceIsolationModal
        isOpen={voiceModal.open}
        onClose={() => closeVoiceModal()}
        initialClipId={voiceModal.clipId}
      />

      <BackgroundRemovalModal
        isOpen={isBgModalOpen}
        onClose={() => {
          setIsBgModalOpen(false)
          setBgModalClipId(undefined)
        }}
        clipId={bgModalClipId}
      />

      <MarkerPopup />
    </div>
  )
}
