import { nextRenderTime } from './previewPerformance'

/** A 30 fps recorder does not need a full render on every display refresh. */
export function nextExportFrameTime(now: number, previous: number): number | null {
  return nextRenderTime(now, previous, 30)
}
