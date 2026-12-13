import type { ClipEffect } from '../types'

const bounded = (value: number | undefined, fallback: number, low = 0, high = 1) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value!)) : fallback

export function hasFinishingGrade(e: ClipEffect): boolean {
  return bounded(e.rgbLevels, 0) > 0 || bounded(e.splitToning, 0) > 0
}

// Fixed-size scratch space for synchronous passes, independent of frame size.
// Rebuild from the evaluated keys each time, including when scrubbing backwards.
const curve = new Uint8ClampedArray(256)
const tones = new Float32Array(256 * 4)

function applyLevels(data: Uint8ClampedArray, e: ClipEffect, amount: number) {
  const a = bounded(e.levelsInBlack, 0, 0, 255)
  const b = bounded(e.levelsInWhite, 255, 0, 255)
  const low = Math.min(a, b), high = Math.max(a, b)
  const exponent = 1 / bounded(e.levelsGamma, 1, .1, 5)
  const black = bounded(e.levelsOutBlack, 0, 0, 255)
  const white = bounded(e.levelsOutWhite, 255, 0, 255)
  for (let i = 0; i < curve.length; i++) {
    // Coincident input handles make a threshold. Reversed outputs invert.
    const t = i < low ? 0 : i >= high ? 1 : (i - low) / (high - low)
    const target = black + (white - black) * Math.pow(t, exponent)
    curve[i] = i + amount * (target - i)
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    data[i] = curve[data[i]]
    data[i + 1] = curve[data[i + 1]]
    data[i + 2] = curve[data[i + 2]]
  }
}

function tint(color: string | undefined, fallback: number) {
  const rgb = typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : fallback
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255
  const y = .2126 * r + .7152 * g + .0722 * b
  return { r: r - y, g: g - y, b: b - y, y }
}

// Trace black → swatch → white at a given Rec.709 luma. Both endpoints
// are neutral and the intervening colors stay in gamut without clipping.
function chromaScale(y: number, swatchY: number) {
  return y === 0 || y === 255 ? 0 : y < swatchY ? y / swatchY : (255 - y) / (255 - swatchY)
}

function applySplitToning(data: Uint8ClampedArray, e: ClipEffect, amount: number) {
  const dark = tint(e.splitShadows, 0x167889)
  const light = tint(e.splitHighlights, 0xffb462)
  const shadows = amount * bounded(e.splitShadowStrength, .35)
  const highlights = amount * bounded(e.splitHighlightStrength, .25)
  const pivot = .5 - .35 * bounded(e.splitBalance, 0, -1, 1)
  for (let y = 0; y <= 255; y++) {
    const t = Math.max(0, Math.min(1, (y / 255 - pivot) * 2 + .5))
    const mix = t * t * (3 - 2 * t)
    const s = (1 - mix) * shadows, h = mix * highlights
    const ds = s * chromaScale(y, dark.y), dh = h * chromaScale(y, light.y)
    const gray = y * (s + h)
    tones[4 * y] = gray + ds * dark.r + dh * light.r
    tones[4 * y + 1] = gray + ds * dark.g + dh * light.g
    tones[4 * y + 2] = gray + ds * dark.b + dh * light.b
    tones[4 * y + 3] = 1 - s - h
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const j = Math.round(.2126 * r + .7152 * g + .0722 * b) * 4
    const retain = tones[j + 3]
    data[i] = r * retain + tones[j]
    data[i + 1] = g * retain + tones[j + 1]
    data[i + 2] = b * retain + tones[j + 2]
  }
}

export function applyFinishingGrade(data: Uint8ClampedArray, e: ClipEffect) {
  const levels = bounded(e.rgbLevels, 0), toning = bounded(e.splitToning, 0)
  if (levels) applyLevels(data, e, levels)
  if (toning) applySplitToning(data, e, toning)
}
