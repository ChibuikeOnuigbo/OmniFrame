import { ChevronLeft, ChevronRight, Diamond, Maximize2 } from 'lucide-react'
import { useEditor } from '../store'
import { DepthControls } from './DepthControls'
import { cameraKeyIndex, nextCameraKey, type CameraEase, type CameraView } from '../lib/sceneCamera'

export function SceneCameraControls({ read, fill }: { read: () => CameraView; fill: () => void }) {
  const camera = useEditor(s => s.sceneCamera)
  const time = useEditor(s => s.playhead)
  const fps = useEditor(s => s.projectFps)
  const keys = camera?.keys ?? []
  const index = cameraKeyIndex(keys, time, fps)
  const next = index >= 0 ? index + 1 : nextCameraKey(keys, time)
  const prev = index >= 0 ? index - 1 : next - 1
  const seek = (i: number) => {
    const s = useEditor.getState()
    s.pause()
    s.setPlayhead(keys[i].time)
  }
  const button = 'flex h-7 w-7 shrink-0 items-center justify-center rounded hover:bg-ink-700 disabled:opacity-30'
  const label = index < 0 ? 'Add camera keyframe' : 'Remove camera keyframe'
  return (
    <div role="group" aria-label="Camera keyframes" data-testid="scene-camera-controls"
      className="scene-camera-controls absolute left-1/2 top-14 z-30 flex max-w-[calc(100%-12px)] -translate-x-1/2 items-center gap-0.5 rounded-lg border border-ink-700 bg-ink-900/95 p-1 text-ink-200">
      <button type="button" className={button} onClick={fill} title="Fill the frame with the video plane" aria-label="Frame video plane">
        <Maximize2 size={14} />
      </button>
      <button type="button" className={button} disabled={!keys[prev]} onClick={() => seek(prev)} title="Previous camera keyframe">
        <ChevronLeft size={15} />
      </button>
      <button type="button" aria-label={label} title={label + '. Moving the camera adds keys after the first one.'}
        data-testid="toggle-camera-key" className={button} onClick={() => useEditor.getState().toggleSceneCameraKey(read())}>
        <Diamond size={14} className={index >= 0 ? 'fill-amber-400 text-amber-400' : ''} />
      </button>
      <button type="button" className={button} disabled={!keys[next]} onClick={() => seek(next)} title="Next camera keyframe">
        <ChevronRight size={15} />
      </button>
      <select className="h-7 min-w-0 rounded border border-ink-700 bg-ink-800 px-1 text-[11px] disabled:opacity-50"
        disabled={index < 0} aria-label="Camera easing" title="Motion to the next keyframe"
        value={keys[index >= 0 ? index : prev]?.ease ?? 'smooth'}
        onChange={e => useEditor.getState().setSceneCameraEase(e.target.value as CameraEase)}>
        <option value="smooth">Smooth</option>
        <option value="linear">Linear</option>
        <option value="hold">Hold</option>
      </select>
      <DepthControls button={button} />
    </div>
  )
}
