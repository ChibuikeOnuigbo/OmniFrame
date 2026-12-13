import type { ClipEffect } from '../types'
import { forEachBoxRow } from './boxBlur'

const bounded = (value: number | undefined, fallback: number, low: number, high: number) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value!)) : fallback

export function hasDetailGrade(e: ClipEffect) {
  return bounded(e.lumaUnsharp, 0, 0, 3) > 0 || bounded(e.chromaDenoise, 0, 0, 1) > 0
}

// Limit chroma correction along its original direction to keep all channels
// in gamut. Per-channel clipping would move luma in saturated regions.
function limitMix(value: number, delta: number, mix: number) {
  const target = value + delta * mix
  return target < 0 ? -value / delta : target > 255 ? (255 - value) / delta : mix
}

type Frame = Pick<ImageData, 'width' | 'height' | 'data'>

export function applyDetailGrade(image: Frame, e: ClipEffect) {
  const sharpen = bounded(e.lumaUnsharp, 0, 0, 3)
  const denoise = bounded(e.chromaDenoise, 0, 0, 1)
  const sharpRadius = Math.round(bounded(e.unsharpRadius, 2, 1, 24))
  const noiseRadius = Math.round(bounded(e.denoiseRadius, 2, 1, 24))
  const threshold = bounded(e.unsharpThreshold, 3, 0, 64)
  const tolerance = bounded(e.denoiseTolerance, 48, 1, 128)
  const { data } = image

  // At equal radii the two corrections use the same neighborhood. Denoise
  // preserves luma, so its result can be sharpened in the same row pass.
  function pass(radius: number, noise: number, sharp: number) {
    forEachBoxRow(image, radius, (start, sums) => {
      for (let x = 0; x < sums.length; x += 4) {
        const i = start + x
        if (!data[i + 3]) continue
        const weight = 1 / sums[x + 3]
        let r = data[i], g = data[i + 1], b = data[i + 2]
        let dr = sums[x] * weight - r, dg = sums[x + 1] * weight - g, db = sums[x + 2] * weight - b
        const dy = .2126 * dr + .7152 * dg + .0722 * db
        if (noise) {
          // Remove the luma component of the residual. Fade out smoothing
          // from half tolerance to full tolerance at strong color edges.
          dr -= dy
          dg -= dy
          db -= dy
          const distance = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db))
          if (distance < tolerance) {
            let mix = noise * Math.min(1, 2 - 2 * distance / tolerance)
            mix = limitMix(r, dr, mix)
            mix = limitMix(g, dg, mix)
            mix = limitMix(b, db, mix)
            r += mix * dr
            g += mix * dg
            b += mix * db
          }
        }
        if (sharp && Math.abs(dy) > threshold) {
          // Soft threshold avoids a jump near the noise floor. Limit the
          // common offset so sharpening cannot shift hue by clipping RGB.
          // Round once so ties on odd and even channels move equally.
          const lift = Math.round(sharp * (dy < 0 ? -dy - threshold : threshold - dy))
          const offset = Math.max(-Math.min(r, g, b), Math.min(255 - Math.max(r, g, b), lift))
          r += offset
          g += offset
          b += offset
        }
        data[i] = r
        data[i + 1] = g
        data[i + 2] = b
      }
    })
  }

  if (denoise && sharpen && noiseRadius === sharpRadius) pass(noiseRadius, denoise, sharpen)
  else {
    if (denoise) pass(noiseRadius, denoise, 0)
    if (sharpen) pass(sharpRadius, 0, sharpen)
  }
}
