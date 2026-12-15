// Shared by PreviewEngine, thumbnails and headless rendering. Inputs are
// exact frame-sized scratch surfaces, safe to modify until the next frame.
export type MotionTransition = 'feather_sweep' | 'cascade_push' | 'snap_zoom' | 'bloom_iris' | 'shutter_whip'

export function isMotionTransition(type: string): type is MotionTransition {
  return type === 'feather_sweep' || type === 'cascade_push' || type === 'snap_zoom'
    || type === 'bloom_iris' || type === 'shutter_whip'
}

function smoothstep(t: number) {
  const p = Math.max(0, Math.min(1, t))
  return p * p * (3 - 2 * p)
}

// Complementary weights plus premultiplied addition keep opaque sources
// opaque and allow masked sources to reveal the track underneath the cut.
// The supplied paint is the outgoing weight; from holds the resulting frame.
function blendMotionSources(from: HTMLCanvasElement, to: HTMLCanvasElement, weight: string | CanvasGradient) {
  const a = from.getContext('2d')!, b = to.getContext('2d')!
  a.save()
  b.save()
  a.fillStyle = b.fillStyle = weight
  a.globalCompositeOperation = 'destination-in'
  b.globalCompositeOperation = 'destination-out'
  a.fillRect(0, 0, from.width, from.height)
  b.fillRect(0, 0, from.width, from.height)
  a.globalCompositeOperation = 'lighter'
  a.drawImage(to, 0, 0)
  b.restore()
  a.restore()
}

function smoothRamp(ramp: CanvasGradient, start = 0) {
  for (let i = 0; i <= 8; i++) {
    ramp.addColorStop(i / 8, `rgba(0,0,0,${smoothstep(start + (1 - start) * i / 8)})`)
  }
  return ramp
}

function drawShutterWhip(ctx: CanvasRenderingContext2D, p: number, from: HTMLCanvasElement, to: HTMLCanvasElement) {
  const { width: w, height: h } = from
  const shift = Math.round(h * smoothstep(smoothstep(p)))
  const edge = h - shift
  // Stretch the two edges as they pass the seam. Fixed, integer-aligned
  // crops approximate a directional smear with four draws and no blur pass.
  const smear = Math.min(edge, shift, Math.round(h * 0.12 * Math.sin(Math.PI * p) ** 4))
  if (smear < 2) {
    if (edge > 0) ctx.drawImage(from, 0, shift, w, edge, 0, 0, w, edge)
    if (shift > 0) ctx.drawImage(to, 0, 0, w, shift, 0, edge, w, shift)
    return
  }
  const sample = Math.max(1, Math.round(smear * 0.28))
  if (edge > smear) ctx.drawImage(from, 0, shift, w, edge - sample, 0, 0, w, edge - smear)
  ctx.drawImage(from, 0, h - sample, w, sample, 0, edge - smear, w, smear)
  ctx.drawImage(to, 0, 0, w, sample, 0, edge, w, smear)
  if (shift > smear) ctx.drawImage(to, 0, sample, w, shift - sample, 0, edge + smear, w, shift - smear)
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
  if (type === 'shutter_whip') {
    drawShutterWhip(ctx, progress, from, to)
    return
  }
  if (type === 'snap_zoom') {
    const mix = smoothstep((progress - 0.32) / 0.36)
    const punch = Math.sin(Math.PI * progress) ** 3
    const zoom = 1 + punch * 0.48
    // Push slightly off center as the framing moves through the cut.
    const x = w * (0.5 + 0.1 * (progress - 0.5)), y = h * 0.46
    if (mix > 0 && mix < 1) blendMotionSources(from, to, `rgba(0,0,0,${1 - mix})`)
    ctx.drawImage(mix === 1 ? to : from, x * (1 - zoom), y * (1 - zoom), w * zoom, h * zoom)
    return
  }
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

  if (type === 'bloom_iris') {
    const x = w / 2, y = h / 2
    const feather = Math.min(w, h) * 0.16
    const outer = (Math.hypot(x, y) + feather) * smoothstep(progress)
    // Use a clipped gradient ramp at the opening so its center fades in
    // continuously even before the inner radius reaches zero.
    const inner = outer - feather
    const ramp = from.getContext('2d')!.createRadialGradient(x, y, Math.max(0, inner), x, y, outer)
    blendMotionSources(from, to, smoothRamp(ramp, Math.max(0, -inner / feather)))
    ctx.drawImage(from, 0, 0)
    return
  }

  // The projection 0.72*x/w + 0.28*y/h spans [0, 1] in any aspect ratio.
  // Start and finish with the whole feather outside the frame.
  const dx = 0.72 / w, dy = 0.28 / h
  const norm2 = dx * dx + dy * dy
  const feather = 0.24
  const edge = (1 + feather) * smoothstep(progress) - feather
  const ramp = from.getContext('2d')!.createLinearGradient(
    edge * dx / norm2, edge * dy / norm2,
    (edge + feather) * dx / norm2, (edge + feather) * dy / norm2,
  )
  blendMotionSources(from, to, smoothRamp(ramp))
  ctx.drawImage(from, 0, 0)
}
