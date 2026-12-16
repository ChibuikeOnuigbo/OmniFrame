export type SettingsCategory = 'timeline' | 'playback' | 'shortcuts' | 'contextMenu' | 'cursor' | 'accessibility' | 'ai' | 'dockers' | 'appearance'
export type SettingsScope = 'project' | 'user' | 'session'

export interface SettingDefinition {
  id: string
  category: SettingsCategory
  label: string
  description: string
  aliases: string[]
  controlType: 'select' | 'toggle' | 'radio' | 'read-only' | 'shortcut'
  defaultValue: string | number | boolean
  scope: SettingsScope
  persistent: boolean
  requiresReload: boolean
  capability: 'web-and-desktop'
  runtimeBinding: string
  testId: string
  sourceRefs: { editor: string; url: string; evidence: string }[]
}

export interface EditableShortcut {
  id: string
  label: string
  defaultKey: string
}

/**
 * Single source of truth for the keyboard shortcuts the Shortcuts settings
 * category lets you rebind. The Settings search index and the Shortcuts
 * panel previously carried their own hard-coded lists, so searching for
 * "split" reported a different default binding than the panel showed.
 */
export const EDITABLE_SHORTCUTS: EditableShortcut[] = [
  { id: 'split', label: 'Split at Playhead', defaultKey: 'Ctrl+B' },
  { id: 'marker', label: 'Add Marker', defaultKey: 'M' },
  { id: 'fixMarker', label: 'Add Fix Marker', defaultKey: 'Alt+M' },
  { id: 'hide', label: 'Hide / Unhide Clip', defaultKey: 'H' },
  { id: 'selectTool', label: 'Select Tool', defaultKey: 'V' },
  { id: 'bladeTool', label: 'Blade Tool', defaultKey: 'B' },
  { id: 'delete', label: 'Delete Clip', defaultKey: 'Delete / Backspace' },
  { id: 'duplicate', label: 'Duplicate Clip', defaultKey: 'Ctrl+D' },
  { id: 'cut', label: 'Cut Clip', defaultKey: 'Ctrl+X' },
  { id: 'copy', label: 'Copy Clip', defaultKey: 'Ctrl+C' },
  { id: 'paste', label: 'Paste Clip', defaultKey: 'Ctrl+V' },
  { id: 'pasteAttributes', label: 'Paste Attributes', defaultKey: 'Ctrl+Alt+V' },
  { id: 'undo', label: 'Undo', defaultKey: 'Ctrl+Z' },
  { id: 'redo', label: 'Redo', defaultKey: 'Ctrl+Y / Ctrl+Shift+Z' },
  { id: 'playPause', label: 'Play / Pause', defaultKey: 'Space' },
  { id: 'stepBack', label: 'Previous Frame', defaultKey: 'ArrowLeft' },
  { id: 'stepForward', label: 'Next Frame', defaultKey: 'ArrowRight' },
  { id: 'jumpBack', label: 'Back One Second', defaultKey: 'Shift+ArrowLeft' },
  { id: 'jumpForward', label: 'Forward One Second', defaultKey: 'Shift+ArrowRight' },
  { id: 'prevMarker', label: 'Previous Marker', defaultKey: 'Alt+ArrowLeft / Alt+Shift+M' },
  { id: 'nextMarker', label: 'Next Marker', defaultKey: 'Alt+ArrowRight / Shift+M' },
  { id: 'zoomIn', label: 'Timeline Zoom In', defaultKey: '= / Shift+=' },
  { id: 'zoomOut', label: 'Timeline Zoom Out', defaultKey: '-' },
  { id: 'shuttleReverse', label: 'Reverse Playback', defaultKey: 'J' },
  { id: 'shuttleStop', label: 'Stop Playback', defaultKey: 'K' },
  { id: 'shuttleForward', label: 'Forward Playback', defaultKey: 'L' },
  { id: 'selectGaps', label: 'Select Timeline Gaps', defaultKey: 'G' },
  { id: 'removeGaps', label: 'Remove Timeline Gaps', defaultKey: 'Shift+G' },
  { id: 'exportIn', label: 'Set Export In', defaultKey: 'I' },
  { id: 'exportOut', label: 'Set Export Out', defaultKey: 'O' },
  { id: 'clearExportRange', label: 'Clear Export Range', defaultKey: 'Alt+X' },
  { id: 'toggleSnapping', label: 'Toggle Snapping', defaultKey: 'Shift+S' },
  { id: 'group', label: 'Group Selection', defaultKey: 'Ctrl+G' },
  { id: 'ungroup', label: 'Ungroup Selection', defaultKey: 'Ctrl+Shift+G' },
  { id: 'effectsPanel', label: 'Open Effects', defaultKey: 'Shift+E' },
  { id: 'mediaPanel', label: 'Open Media', defaultKey: 'Shift+A' },
  { id: 'textPanel', label: 'Open Text', defaultKey: 'Shift+T' },
  { id: 'omniframe', label: 'OmniFrame Tab', defaultKey: 'Alt+O' },
  { id: 'threed', label: 'Open 3D Mode', defaultKey: '3' },
  { id: 'toggleLeftPanel', label: 'Toggle Left Panel', defaultKey: '[' },
  { id: 'toggleRightPanel', label: 'Toggle Right Panel', defaultKey: ']' },
  { id: 'focusCanvas', label: 'Canvas Focus', defaultKey: 'Shift+1' },
  { id: 'focusTimeline', label: 'Timeline Focus', defaultKey: 'Shift+2' },
  { id: 'focusReset', label: 'Reset Workspace Focus', defaultKey: 'Shift+0' },
  { id: 'help', label: 'Help and Tool Info', defaultKey: 'Shift+/' },
]

export const EDITABLE_SHORTCUT_DEFAULTS: Record<string, string> = Object.fromEntries(
  EDITABLE_SHORTCUTS.map((shortcut) => [shortcut.id, shortcut.defaultKey]),
)

export interface ShortcutEventLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

const normalizedKey = (key: string): string => {
  const value = key.trim().toLowerCase()
  if (value === 'space' || value === 'spacebar' || value === '') return ' '
  if (value === 'del') return 'delete'
  if (value === 'left') return 'arrowleft'
  if (value === 'right') return 'arrowright'
  if (value === '+') return '='
  if (value === '_') return '-'
  if (value === '?') return '/'
  return value
}

/** Exact chord matching. Ctrl bindings also accept Command on macOS. */
export function shortcutMatches(event: ShortcutEventLike, binding: string | undefined): boolean {
  if (!binding?.trim()) return false
  return binding.split(/\s+\/\s+/).some((alternative) => {
    const parts = alternative.split('+').map((part) => part.trim()).filter(Boolean)
    if (!parts.length) return false
    const tokens = new Set(parts.slice(0, -1).map((part) => part.toLowerCase()))
    const wantsCtrl = tokens.has('ctrl') || tokens.has('cmd') || tokens.has('meta')
    if (wantsCtrl !== (event.ctrlKey || event.metaKey)) return false
    if (tokens.has('alt') !== event.altKey) return false
    if (tokens.has('shift') !== event.shiftKey) return false
    return normalizedKey(parts[parts.length - 1] ?? '') === normalizedKey(event.key)
  })
}

export const SETTINGS_REGISTRY: SettingDefinition[] = [
  {
    id: 'playback.keepPreviews', category: 'playback', label: 'Keep previews on this device',
    description: 'Reopen a saved project with its rendered preview. Turning this off removes saved previews.',
    aliases: ['storage', 'disk', 'preview cache', 'preprocessing', 'offline', 'saved previews'], controlType: 'toggle',
    defaultValue: false, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'previews.keep', testId: 'keep-local-previews', sourceRefs: [],
  },
  {
    id: 'playback.draft3D', category: 'playback', label: 'Lower resolution during 3D playback',
    description: 'Use Low in motion and restore the selected resolution on pause. Full quality and export stay at the original size.',
    aliases: ['performance', 'speed', '3D preview', 'draft', 'laptop', 'camera'], controlType: 'toggle',
    defaultValue: 'device', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'performance.draft3D', testId: 'setting-draft-3d', sourceRefs: [],
  },
  {
    id: 'playback.showFilmstrips', category: 'playback', label: 'Timeline filmstrips',
    description: 'Switch to single posters to skip background thumbnail decoding.',
    aliases: ['thumbnail', 'filmstrip', 'memory', 'performance', 'timeline preview'], controlType: 'toggle',
    defaultValue: true, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'performance.showFilmstrips', testId: 'setting-filmstrips', sourceRefs: [],
  },
  {
    id: 'playback.proxies', category: 'playback', label: 'Use prepared proxies',
    description: 'Prepare smaller copies for editing and clear the session cache. Exports use original video.',
    aliases: ['performance', 'preprocessing', 'proxy', 'proxies', 'cache'], controlType: 'toggle',
    defaultValue: true, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'proxies.enabled', testId: 'setting-use-proxies', sourceRefs: [],
  },
  {
    id: 'playback.renderLimit', category: 'playback', label: 'Playback render limit',
    description: 'Limit preview compositing to 15, 30 or 60 fps and inspect frame render time.',
    aliases: ['performance', 'speed', 'render', 'fps', 'battery'], controlType: 'select',
    defaultValue: 'device', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'performance.previewFps', testId: 'setting-preview-fps', sourceRefs: [],
  },
  {
    id: 'project.frameRate', category: 'timeline', label: 'Project frame rate',
    description: 'Defines the project timebase used by frame stepping and ruler ticks.', aliases: ['fps', 'timebase', 'frames'],
    controlType: 'select', defaultValue: 30, scope: 'project', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.projectFps', testId: 'setting-project-fps',
    sourceRefs: [{ editor: 'OpenShot', url: 'https://www.openshot.org/files/user-guide/preferences.html', evidence: 'Default profiles include project frame rate.' }],
  },
  {
    id: 'timeline.dropFrameTimecode', category: 'timeline', label: 'Drop frame timecode',
    description: 'Uses SMPTE clock aligned display at 29.97 or 59.94 fps without changing timing.', aliases: ['smpte', 'timecode', '29.97', '59.94'],
    controlType: 'toggle', defaultValue: false, scope: 'project', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.dropFrameTimecode', testId: 'setting-drop-frame', sourceRefs: [],
  },
  {
    id: 'timeline.snapping', category: 'timeline', label: 'Timeline snapping',
    description: 'Snaps clip edges, the playhead and markers while arranging an edit.', aliases: ['snap', 'magnet', 'clip edges', 'markers'],
    controlType: 'toggle', defaultValue: true, scope: 'project', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.snapping', testId: 'setting-timeline-snapping', sourceRefs: [],
  },
  {
    id: 'playback.previewQuality', category: 'playback', label: 'Preview quality',
    description: 'Reduce preview resolution for smoother playback.', aliases: ['resolution', 'low', 'medium', 'high', 'pixelated', 'performance'],
    controlType: 'radio', defaultValue: 'device', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.previewQuality', testId: 'setting-preview-quality',
    sourceRefs: [{ editor: 'OpenShot', url: 'https://www.openshot.org/files/user-guide/preferences.html', evidence: 'Optimized preview resolution is an explicit preview preference.' }],
  },
  {
    id: 'playback.performanceProfile', category: 'playback', label: 'Performance profile',
    description: 'Choose Fast, Laptop, Balanced or Full Quality to set resolution, frame rate, proxies and filmstrips together.', aliases: ['smooth editing', 'fast', 'balanced', 'quality', 'performance preset', '8GB', '8 GB', 'low end', 'low memory'],
    controlType: 'radio', defaultValue: 'device', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.previewQuality+performance.previewFps+performance.showFilmstrips+proxies.enabled', testId: 'performance-profile-laptop', sourceRefs: [],
  },
  {
    id: 'ui.hideOverflowX', category: 'accessibility', label: 'Hide horizontal overflow',
    description: 'Scroll with the wheel, arrows or by dragging.',
    aliases: ['overflow', 'scrollbar', 'horizontal scroll', 'scroll arrows', 'overflow x'],
    controlType: 'toggle', defaultValue: true, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.hideOverflowX', testId: 'toggle-hide-overflow-x',
    sourceRefs: [{ editor: 'CapCut', url: 'https://www.capcut.com/', evidence: 'CapCut panels navigate sections from a horizontal strip without visible scrollbars.' }],
  },
  {
    id: 'accessibility.reduceMotion', category: 'accessibility', label: 'Reduce motion',
    description: 'Minimizes nonessential interface animation.', aliases: ['animation', 'accessibility', 'motion'],
    controlType: 'toggle', defaultValue: false, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'document.of-reduced-motion', testId: 'setting-reduced-motion', sourceRefs: [],
  },
  {
    id: 'ai.provider', category: 'ai', label: 'AI provider', description: 'Selects the service used for AI requests.',
    aliases: ['OpenRouter', 'OpenAI', 'Anthropic', 'Gemini', 'Mistral', 'Groq', 'Together', 'DeepSeek', 'xAI', 'custom endpoint'],
    controlType: 'select', defaultValue: 'openrouter', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'ai.session.provider', testId: 'setting-ai-provider', sourceRefs: [],
  },
  {
    id: 'ai.model', category: 'ai', label: 'Model ID', description: 'The provider model identifier used for requests.', aliases: ['model name'],
    controlType: 'select', defaultValue: 'openai/gpt-4o-mini', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'ai.session.model', testId: 'setting-ai-model', sourceRefs: [],
  },
  {
    id: 'ai.audioIsolationModel', category: 'ai', label: 'Audio isolation model',
    description: 'Choose the audio model for this session.',
    aliases: ['voice isolation', 'vocal removal', 'omni-voicetarget', 'htdemucs', 'demucs', 'rnnoise', 'audio stem', 'karaoke'],
    controlType: 'select', defaultValue: 'omni-voicetarget', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.audioIsolationModel', testId: 'setting-audio-isolation-model',
    sourceRefs: [{ editor: 'OmniFrame', url: 'https://huggingface.co/AEmotionStudio/roformer-models', evidence: 'BS-RoFormer & HTDemucs SOTA separation benchmark.' }],
  },
  {
    id: 'ai.apiKey', category: 'ai', label: 'API key', description: 'Provider credential retained only until this tab closes.', aliases: ['credential', 'token', 'BYOK'],
    controlType: 'read-only', defaultValue: '', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'ai.session.apiKey', testId: 'setting-ai-api-key', sourceRefs: [],
  },
  {
    id: 'media.giphyApiKey', category: 'ai', label: 'GIPHY API key', description: 'Connects the GIF Library to GIPHY search and trending media for this tab.', aliases: ['gif', 'sticker', 'meme', 'GIPHY', 'media provider'],
    controlType: 'read-only', defaultValue: '', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'sessionStorage.omniframe.giphyApiKey', testId: 'setting-giphy-api-key', sourceRefs: [],
  },
  {
    id: 'media.klipyApiKey', category: 'ai', label: 'Klipy API key', description: 'Connects the GIF Library to Klipy search and trending media for this tab.', aliases: ['gif', 'sticker', 'meme', 'Klipy', 'media provider'],
    controlType: 'read-only', defaultValue: '', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'sessionStorage.omniframe.klipyApiKey', testId: 'setting-klipy-api-key', sourceRefs: [],
  },
  {
    id: 'media.unsplashApiKey', category: 'ai', label: 'Unsplash API key', description: 'Connects the Asset Library to automatic high-resolution Unsplash search for this tab.', aliases: ['stock', 'photo', '4K', 'Unsplash', 'asset library'],
    controlType: 'read-only', defaultValue: '', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'sessionStorage.omniframe.unsplashApiKey', testId: 'setting-unsplash-api-key', sourceRefs: [],
  },
  {
    id: 'media.pexelsApiKey', category: 'ai', label: 'Pexels API key', description: 'Connects the Asset Library to automatic high-resolution Pexels search for this tab.', aliases: ['stock', 'photo', '4K', 'Pexels', 'asset library'],
    controlType: 'read-only', defaultValue: '', scope: 'session', persistent: false, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'sessionStorage.omniframe.pexelsApiKey', testId: 'setting-pexels-api-key', sourceRefs: [],
  },
  ...EDITABLE_SHORTCUTS.map((shortcut): SettingDefinition => ({
    id: `shortcut.${shortcut.id}`, category: 'shortcuts', label: shortcut.label,
    description: `Rebindable shortcut, defaults to ${shortcut.defaultKey}.`,
    aliases: ['keyboard', 'key', 'shortcut', shortcut.defaultKey, shortcut.label],
    controlType: 'shortcut', defaultValue: shortcut.defaultKey, scope: 'user', persistent: true,
    requiresReload: false, capability: 'web-and-desktop', runtimeBinding: `shortcut.${shortcut.id}`,
    testId: `edit-shortcut-${shortcut.id}`, sourceRefs: [],
  })),
  {
    id: 'contextMenu.customization', category: 'contextMenu', label: 'Context menu customization',
    description: 'Toggle actions and submenus displayed in clip and track right-click menus.', aliases: ['context menu', 'right click', 'actions'],
    controlType: 'toggle', defaultValue: true, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.contextMenuEnabledCommands', testId: 'ctx-setting-toggle-cut', sourceRefs: [],
  },
  {
    id: 'cursor.customizer', category: 'cursor', label: 'Custom cursor',
    description: 'Choose a pointer style, size and drag feedback.',
    aliases: ['cursor', 'mouse', 'pointer', 'mac cursor', 'drag plus', 'help question', 'pointer events'],
    controlType: 'toggle', defaultValue: true, scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.cursorConfig.enabled', testId: 'toggle-custom-cursor', sourceRefs: [],
  },
  {
    id: 'dockers.leftTabs',
    category: 'dockers',
    label: 'Dockers — sidebar panels',
    description: 'Choose which panels appear on the left rail.',
    aliases: ['docker', 'panels', 'sidebar', 'workspace', 'rails', 'show hide panels'],
    controlType: 'toggle',
    defaultValue: true,
    scope: 'user',
    persistent: true,
    requiresReload: false,
    capability: 'web-and-desktop',
    runtimeBinding: 'dockerPrefs.leftTabs',
    testId: 'docker-toggle-left-media',
    sourceRefs: [],
  },
  {
    id: 'dockers.rightSubtools',
    category: 'dockers',
    label: 'Dockers — right sub-tools',
    description: 'Show or hide Masking, Smart Patch and RotoMask.',
    aliases: ['docker', 'subtools', 'masking', 'right panel', 'tools dock'],
    controlType: 'toggle',
    defaultValue: true,
    scope: 'user',
    persistent: true,
    requiresReload: false,
    capability: 'web-and-desktop',
    runtimeBinding: 'dockerPrefs.rightSubtools',
    testId: 'docker-toggle-right-masking',
    sourceRefs: [],
  },
  {
    id: 'ui.style', category: 'appearance', label: 'UI style',
    description: 'Change panel spacing, corners and contrast.',
    aliases: ['ui style', 'theme', 'look', 'interface', 'appearance', 'dark', 'light', 'capcut style', 'krita style'],
    controlType: 'radio', defaultValue: 'omniframe', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.uiStyle', testId: 'ui-style-omniframe',
    sourceRefs: [{ editor: 'Krita', url: 'https://docs.krita.org/en/user_manual/workspace.html', evidence: 'Docker/workspace theming ships as part of the workspace system.' }, { editor: 'CapCut', url: 'https://www.capcut.com/', evidence: 'Rounded card grids and pill controls define the consumer look.' }],
  },
  {
    id: 'ui.palette', category: 'appearance', label: 'Accent palette',
    description: 'Violet, Amber or Teal accent for primary actions and selection across every style.',
    aliases: ['palette', 'accent', 'color', 'colour', 'brand'],
    controlType: 'radio', defaultValue: 'violet', scope: 'user', persistent: true, requiresReload: false,
    capability: 'web-and-desktop', runtimeBinding: 'editor.uiPalette', testId: 'ui-palette-violet',
    sourceRefs: [],
  },
]
const CATEGORY_ORDER: SettingsCategory[] = ['timeline', 'playback', 'appearance', 'dockers', 'accessibility', 'shortcuts', 'contextMenu', 'cursor', 'ai']
export const SETTINGS_CATEGORIES = CATEGORY_ORDER.filter((category) => SETTINGS_REGISTRY.some((item) => item.category === category))

export function searchSettings(query: string): SettingDefinition[] {
  const term = query.trim().toLocaleLowerCase()
  if (!term) return []
  return SETTINGS_REGISTRY.filter((item) => [item.label, item.description, item.category, item.id, ...item.aliases].some((value) => value.toLocaleLowerCase().includes(term)))
}
