// Shared by PreviewEngine, thumbnails and headless rendering. Inputs are
// exact frame-sized scratch surfaces, safe to modify until the next frame.
export type MotionTransition = 'feather_sweep' | 'cascade_push'

export function isMotionTransition(type: string): type is MotionTransition {
  return type === 'feather_sweep' || type === 'cascade_push'
}

function smoothstep(t: number) {
  const p = Math.max(0, Math.min(1, t))
  return p * p * (3 - 2 * p)
}

export function drawMotionTransition(
  ctx: CanvasRenderingContext2D, type: MotionTransition, progress: number,
  from: HTMLCanvasElement, to: HTMLCanvasElement,
) {
  if (progress <= 0 || progress >= 1) {
    ctx.drawImage(progress <= 0 ? from : to, 0, 0)
    return
  }
  const { width: w, height: h } = from
  if (type === 'cascade_push') {
    // Butt adjacent slices at integer coordinates to keep the lower track
    // from leaking through at fractional speeds or odd frame dimensions.
    const count = Math.min(6, h)
    for (let i = 0; i < count; i++) {
      const y = Math.round(h * i / count)
      const height = Math.round(h * (i + 1) / count) - y
      const delay = 0.36 * i / Math.max(1, count - 1)
      const shift = Math.round(w * smoothstep((progress - delay) / 0.64))
      const left = i % 2 === 0
      if (shift < w) ctx.drawImage(from, left ? shift : 0, y, w - shift, height, left ? 0 : shift, y, w - shift, height)
      if (shift > 0) ctx.drawImage(to, left ? 0 : w - shift, y, shift, height, left ? w - shift : 0, y, shift, height)
    }
    return
  }

  // The projection 0.72*x/w + 0.28*y/h spans [0, 1] in any aspect ratio.
  // Start and finish with the whole feather outside the frame.
  const dx = 0.72 / w, dy = 0.28 / h
  const norm2 = dx * dx + dy * dy
  const feather = 0.24
  const edge = (1 + feather) * smoothstep(progress) - feather
  const a = from.getContext('2d')!, b = to.getContext('2d')!
  const ramp = a.createLinearGradient(
    edge * dx / norm2, edge * dy / norm2,
    (edge + feather) * dx / norm2, (edge + feather) * dy / norm2,
  )
  for (let i = 0; i <= 8; i++) ramp.addColorStop(i / 8, `rgba(0,0,0,${smoothstep(i / 8)})`)
  // Complementary weights plus premultiplied addition preserve masks and
  // transparency without punching a dark seam through opaque footage.
  a.save()
  b.save()
  a.fillStyle = b.fillStyle = ramp
  a.globalCompositeOperation = 'destination-in'
  b.globalCompositeOperation = 'destination-out'
  a.fillRect(0, 0, w, h)
  b.fillRect(0, 0, w, h)
  a.globalCompositeOperation = 'lighter'
  a.drawImage(to, 0, 0)
  b.restore()
  a.restore()
  ctx.drawImage(from, 0, 0)
}
