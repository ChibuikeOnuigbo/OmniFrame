/** Browser memory is bucketed and often capped at 8 GB even on large hosts.
 * Use only strong hints for first-run defaults. Saved choices take priority. */
export function previewDefaults(threads?: number, memoryGB?: number) {
  const limited = (threads && threads <= 4) || (memoryGB && memoryGB <= 4)
    || (threads && threads <= 8 && memoryGB && memoryGB <= 8)
  return limited
    ? { quality: 'medium', fps: 30 } as const
    : { quality: 'high', fps: 60 } as const
}

const browser = typeof navigator === 'undefined' ? undefined : navigator as Navigator & { deviceMemory?: number }
export const initialPreview = previewDefaults(browser?.hardwareConcurrency, browser?.deviceMemory)

function previewCap(quality: string) {
  return quality === 'low' ? 426 : quality === 'medium' ? 854 : quality === 'high' ? 1440 : Infinity
}

/** Keep viewport CSS size and pointer coordinates independent of GPU resolution. */
export function viewportPixelRatio(width: number, height: number, quality: string, deviceRatio: number) {
  if (quality === 'full') return 1
  const longest = Math.max(width, height, 1)
  return Math.min(deviceRatio, quality === 'low' ? 1 : 1.5, previewCap(quality) / longest)
}

/** Preview resolution never enlarges source compositions. Export uses full size. */
export function previewDimensions(width: number, height: number, quality: string) {
  const cap = previewCap(quality)
  const scale = Math.min(1, cap / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Retain fractional frame time on displays that refresh between render slots. */
export function nextRenderTime(now: number, previous: number, fps: number): number | null {
  if (!Number.isFinite(previous)) return now
  const interval = 1000 / fps
  const elapsed = now - previous
  // Small scheduling jitter must not accidentally halve the capture rate.
  if (elapsed + 0.5 < interval) return null
  // Skip missed slots rather than rendering a burst to catch up after a stall.
  return previous + Math.floor((elapsed + 0.5) / interval) * interval
}

/** While paused, redraw edits immediately and poll for decoded media at 4 Hz. */
export function previewFrameTime(now: number, previous: number, playing: boolean, changed: boolean, fps: number) {
  if (changed) return now
  if (!playing) return now - previous >= 250 ? now : null
  return nextRenderTime(now, previous, fps)
}
