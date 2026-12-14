import { useEditor } from '../store'
import { usePerformanceSettings } from './performanceSettings'
import { waitForProgramFrame } from './export'
import { exportProgramFramePng } from './projectSubsets'

/** Encode a committed frame at the playhead, keeping the saved preview preference intact. */
export async function exportStillPng(size: 'project' | 'preview'): Promise<Blob> {
  if (usePerformanceSettings.getState().exporting) throw new Error('An export is already running.')
  const start = useEditor.getState()
  const sameFrame = (s: typeof start) => s.projectGeneration === start.projectGeneration &&
    s.activeSequenceId === start.activeSequenceId && s.playhead === start.playhead &&
    s.clips === start.clips && s.tracks === start.tracks && s.sequenceSettings === start.sequenceSettings &&
    !s.playing && !s.scrubbing && !s.is3DMode && s.monitorMode === 'program' && s.previewQuality === start.previewQuality

  const checkFrame = () => {
    if (!sameFrame(useEditor.getState())) throw new Error('The frame changed during export. Try again.')
  }

  // The program surface can temporarily render at project size without changing
  // the editor preference or carrying it over to a newly opened project.
  usePerformanceSettings.setState({ exporting: true, fullSizeStill: size === 'project' })
  try {
    useEditor.setState({ playing: false, monitorMode: 'program' })
    await waitForProgramFrame(checkFrame, size === 'project')
    checkFrame()
    const blob = await exportProgramFramePng()
    checkFrame()
    return blob
  } finally {
    usePerformanceSettings.setState({ exporting: false, fullSizeStill: false })
    if (sameFrame(useEditor.getState())) {
      useEditor.setState({ monitorMode: start.monitorMode, playing: start.playing })
    }
  }
}
