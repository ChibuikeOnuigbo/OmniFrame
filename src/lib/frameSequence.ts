import { Zip, ZipPassThrough } from 'fflate'
import { useEditor } from '../store'
import { usePerformanceSettings } from './performanceSettings'
import { exportWindow, waitForProgramFrame, type ExportOptions } from './export'
import { exportProgramFramePng } from './projectSubsets'

const MAX_ARCHIVE = 256 * 1024 * 1024

/**
 * Offline picture export. Step the program clock only after the previous PNG
 * is encoded. CPU contention can delay a frame but cannot skip its timestamp.
 */
export async function exportFrameSequence(opts: Omit<ExportOptions, 'format'> = {}): Promise<Blob> {
  opts.signal?.throwIfAborted()
  if (usePerformanceSettings.getState().exporting) throw new Error('An export is already running.')
  const st = useEditor.getState()
  if (st.is3DMode || st.scrubbing) throw new Error('Pause in the 2D timeline before exporting frames.')
  const { recordFrom, recordTo } = exportWindow(st)
  const fps = st.projectFps
  const count = Math.ceil((recordTo - recordFrom) * fps - 1e-8)
  if (!Number.isFinite(count) || count < 1 || count > 65534) throw new Error('Choose an In/Out range of 1–65,534 frames.')

  // Stored entries avoid recompressing PNG data. Convert each chunk to a Blob
  // immediately so the JS heap only needs one frame buffer at a time.
  const parts: Blob[] = []
  let bytes = 0
  const zip = new Zip((err, chunk) => {
    if (err) throw err
    bytes += chunk.byteLength
    if (bytes > MAX_ARCHIVE) throw new Error('Frame ZIP exceeds 256 MB. Choose a shorter In/Out range.')
    parts.push(new Blob([chunk]))
  })

  let time = recordFrom
  const ownsTransport = (live: typeof st) => live.projectGeneration === st.projectGeneration &&
    live.activeSequenceId === st.activeSequenceId && !live.is3DMode && live.playhead === time &&
    !live.playing && !live.scrubbing && !live.visualPreview && live.monitorMode === 'program'
  const check = () => {
    opts.signal?.throwIfAborted()
    const live = useEditor.getState()
    if (!ownsTransport(live) || live.clips !== st.clips || live.tracks !== st.tracks || live.assets !== st.assets ||
        live.transitions !== st.transitions || live.projectFps !== fps || live.sequenceSettings !== st.sequenceSettings ||
        live.sequenceBackground !== st.sequenceBackground || live.drawingStrokes !== st.drawingStrokes ||
        live.paintLayers !== st.paintLayers || live.exportRange !== st.exportRange) {
      throw new Error('The timeline changed during frame export. Please export again.')
    }
  }

  usePerformanceSettings.setState({ exporting: true, fullSizeStill: true })
  try {
    useEditor.setState({ playing: false, visualPreview: null, monitorMode: 'program', playhead: time })
    for (let i = 0; i < count; i++) {
      check()
      time = recordFrom + i / fps
      if (i) st.setPlayhead(time)
      opts.onStatus?.(`Rendering frame ${i + 1} of ${count}`)
      await waitForProgramFrame(check, true)
      check()
      const frame = await exportProgramFramePng()
      const data = new Uint8Array(await frame.arrayBuffer())
      check()
      const entry = new ZipPassThrough(`frame-${String(i + 1).padStart(6, '0')}.png`)
      zip.add(entry)
      entry.push(data, true)
      opts.onProgress?.((i + 1) / count)
    }
    check()
    zip.end()
    opts.onStatus?.('Frames ready')
    return new Blob(parts, { type: 'application/zip' })
  } finally {
    const live = useEditor.getState()
    usePerformanceSettings.setState({ exporting: false, fullSizeStill: false })
    if (ownsTransport(live)) {
      useEditor.setState({
        playhead: Math.min(st.playhead, live.duration), playing: st.playing, monitorMode: st.monitorMode,
        visualPreview: live.clips === st.clips ? st.visualPreview : null,
      })
    }
  }
}
