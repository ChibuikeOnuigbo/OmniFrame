import { create } from 'zustand'
import { initialPreview } from './previewPerformance'

export type PreviewFps = 15 | 30 | 60
function readDraft3D() {
  try {
    const value = localStorage.getItem('omniframe.draft3D')
    if (value !== null) return value === 'true'
  } catch { /* private browsing */ }
  return initialPreview.quality === 'medium'
}
function readFilmstrips() {
  try { return localStorage.getItem('omniframe.showFilmstrips') !== 'false' } catch { return true }
}

function readFps(): PreviewFps {
  try {
    const value = Number(localStorage.getItem('omniframe.previewFps'))
    if (value === 15 || value === 30 || value === 60) return value
  } catch { /* The browser can restrict access to local storage. */ }
  return initialPreview.fps
}
export const usePerformanceSettings = create<{
  previewFps: PreviewFps
  setPreviewFps: (value: PreviewFps) => void
  showFilmstrips: boolean
  setShowFilmstrips: (value: boolean) => void
  draft3D: boolean
  setDraft3D: (value: boolean) => void
  exporting: boolean
  fullSizeStill: boolean
}>((set) => ({
  previewFps: readFps(),
  exporting: false,
  fullSizeStill: false,
  draft3D: readDraft3D(),
  setDraft3D: draft3D => {
    try { localStorage.setItem('omniframe.draft3D', String(draft3D)) } catch { /* session only */ }
    set({ draft3D })
  },
  showFilmstrips: readFilmstrips(),
  setShowFilmstrips: (showFilmstrips) => {
    try { localStorage.setItem('omniframe.showFilmstrips', String(showFilmstrips)) } catch { /* session only */ }
    set({ showFilmstrips })
  },
  setPreviewFps: (previewFps) => {
    if (![15, 30, 60].includes(previewFps)) return
    try { localStorage.setItem('omniframe.previewFps', String(previewFps)) } catch { /* session preference still works */ }
    set({ previewFps })
  },
}))

export function useDraft3D() {
  return usePerformanceSettings(s => s.draft3D && !s.exporting && !s.fullSizeStill)
}

/** Full resolution is a size preference. Only a live recording needs to
 * override the preview cadence, including when the user edits at 15 fps. */
export function previewRenderFps(projectFps: number) {
  const { exporting, previewFps } = usePerformanceSettings.getState()
  return exporting ? Math.max(60, projectFps) : previewFps
}

// Kept outside React/store state: observing a render must never trigger a render.
export const previewMetrics = { frames: 0, presented: 0, renderMs: 0, width: 0, height: 0 }
