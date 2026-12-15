// This contract is shared by the browser and scripts/python/train_cuts.py.
export const SHOT_WIDTH = 16
export const SHOT_HEIGHT = 12
export const SHOT_FEATURE_COUNT = 12
const PIXELS = SHOT_WIDTH * SHOT_HEIGHT

/** Compare downsampled RGBA frames, ignoring alpha. */
export function frameDifference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let sum = 0, changed = 0, chroma = 0
  // Per-channel integral histogram distance tolerates shifts across bin edges.
  const histogram = new Int16Array(3 * 16)
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i] - b[i], g = a[i + 1] - b[i + 1], bl = a[i + 2] - b[i + 2]
    const delta = Math.abs(r) + Math.abs(g) + Math.abs(bl)
    sum += delta
    if (delta > 3 * 30) changed++
    chroma += Math.max(r, g, bl) - Math.min(r, g, bl)
    for (let c = 0; c < 3; c++) {
      histogram[c * 16 + (a[i + c] >> 4)]++
      histogram[c * 16 + (b[i + c] >> 4)]--
    }
  }
  let distance = 0
  for (let i = 0; i < histogram.length; i += 16) {
    let cumulative = 0
    for (let j = i; j < i + 16; j++) {
      cumulative += histogram[j]
      distance += Math.abs(cumulative)
    }
  }
  return [sum / (PIXELS * 3 * 255), distance / (PIXELS * 3 * 15), changed / PIXELS, chroma / (PIXELS * 510)]
}

/** Is the boundary between b and c a cut? Compare with local motion on either side. */
export function shotFeatures(a: Uint8ClampedArray, b: Uint8ClampedArray, c: Uint8ClampedArray, d: Uint8ClampedArray) {
  const left = frameDifference(a, b), right = frameDifference(c, d)
  const middle = frameDifference(b, c), span = frameDifference(a, d)
  return [
    ...middle.map(v => Math.log1p(v * 20)),
    ...middle.map((v, i) => v / (.01 + v + (left[i] + right[i]) / 2)),
    ...middle.map((v, i) => v / (.01 + v + span[i])),
  ]
}
