/** Motion-compensated interpolation for opaque RGBA video frames.
 * Match in both directions on a luma pyramid. At each output time, project
 * those matches onto a common grid before pulling color from the two sources.
 * A pair can produce several output frames without redoing the search. */
type Plane = { data: Uint8Array; w: number; h: number }
type Match = { x: number; y: number; dx: number; dy: number; weight: number }
type Pixels = Uint8ClampedArray

function pyramid(frame: Pixels, w: number, h: number) {
  const luma = new Uint8Array(w * h)
  for (let i = 0; i < luma.length; i++) {
    luma[i] = (77 * frame[4 * i] + 150 * frame[4 * i + 1] + 29 * frame[4 * i + 2]) >> 8
  }
  const levels: Plane[] = [{ data: luma, w, h }]
  const depth = Math.max(w, h) > 720 ? 3 : 2
  for (let level = 1; level <= depth && Math.min(w, h) >= 16; level++) {
    const input = levels[level - 1].data
    const next = new Uint8Array((w >> 1) * (h >> 1))
    let k = 0
    for (let y = 0; y + 1 < h; y += 2) {
      for (let x = 0; x + 1 < w; x += 2) {
        const p = y * w + x
        next[k++] = (input[p] + input[p + 1] + input[p + w] + input[p + w + 1] + 2) >> 2
      }
    }
    w >>= 1
    h >>= 1
    levels.push({ data: next, w, h })
  }
  return levels
}

export function isSceneCut(a: Pixels, b: Pixels) {
  // A pan can change nearly every pixel without changing the palette.
  // Compare color histograms as well as corresponding samples.
  const bins = new Int32Array(512)
  let error = 0, n = 0
  const stride = 4 * Math.max(1, Math.floor(a.length / 4 / 10000))
  for (let i = 0; i < a.length; i += stride) {
    bins[(a[i] >> 5) * 64 + (a[i + 1] >> 5) * 8 + (a[i + 2] >> 5)]++
    bins[(b[i] >> 5) * 64 + (b[i + 1] >> 5) * 8 + (b[i + 2] >> 5)]--
    error += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
    n++
  }
  let difference = 0
  for (const delta of bins) difference += Math.abs(delta)
  return error > 3 * 24 * n && difference > 2 * .46 * n
}

// Compare a 7x7 window at each resolution. Early termination keeps large
// searches cheap on nearly-static footage.
function distance(a: Plane, b: Plane, x: number, y: number, dx: number, dy: number, limit: number) {
  const w = a.w
  if (x + dx < 3 || x + dx >= w - 3 || y + dy < 3 || y + dy >= a.h - 3) return Infinity
  const start = (y - 3) * w + x - 3, offset = dy * w + dx
  let sum = 0
  for (let row = 0; row < 7; row++) {
    const from = start + row * w
    for (let i = from; i < from + 7; i++) sum += Math.abs(a.data[i] - b.data[i + offset])
    if (sum >= limit) break
  }
  return sum
}

function estimate(a: Plane[], b: Plane[], x: number, y: number, reverse: boolean): Match {
  let dx = 0, dy = 0, cost = 0
  for (let level = a.length - 1; level >= 0; level--) {
    const src = a[level], dst = b[level]
    const cx = Math.max(3, Math.min(src.w - 4, x >> level))
    const cy = Math.max(3, Math.min(src.h - 4, y >> level))
    const baseX = dx * 2, baseY = dy * 2
    const radius = level === a.length - 1 ? 6 : 2
    const stationary = distance(src, dst, cx, cy, 0, 0, Infinity)
    dx = dy = 0
    cost = stationary
    if (stationary <= 49 && !baseX && !baseY) continue
    // Test the prediction first. Prefer it on flat regions where the full
    // resolution search alone cannot tell which way the patch moved.
    const predicted = distance(src, dst, cx, cy, baseX, baseY, Infinity)
    if (predicted <= cost + 20) {
      cost = predicted
      dx = baseX
      dy = baseY
    }
    if (cost <= 49) continue
    for (let u = -radius; u <= radius; u++) {
      for (let v = -radius; v <= radius; v++) {
        const bias = 2 * (Math.abs(u) + Math.abs(v))
        const trial = distance(src, dst, cx, cy, baseX + u, baseY + v, cost - bias) + bias
        if (trial < cost) {
          cost = trial
          dx = baseX + u
          dy = baseY + v
        }
      }
    }
  }
  return { x, y, dx: reverse ? -dx : dx, dy: reverse ? -dy : dy, weight: 1 / (1 + (cost / 350) ** 2) }
}

function bilinear(plane: Float32Array, i: number, stride: number, x: number, y: number) {
  return (plane[i] + x * (plane[i + 1] - plane[i])) * (1 - y) +
    (plane[i + stride] + x * (plane[i + stride + 1] - plane[i + stride])) * y
}

function color(frame: Pixels, p: number, stride: number, x: number, y: number) {
  return (frame[p] + x * (frame[p + 4] - frame[p])) * (1 - y) +
    (frame[p + stride] + x * (frame[p + stride + 4] - frame[p + stride])) * y
}

export function motionPair(a: Pixels, b: Pixels, width: number, height: number, method: 'motion' | 'blend') {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 ||
      a.length !== 4 * width * height || b.length !== a.length) throw new Error('Incompatible video frames.')
  const cut = isSceneCut(a, b)
  const matches: Match[] = []
  const step = Math.max(8, Math.ceil(Math.max(width, height) / 80))
  const cols = Math.ceil(width / step) + 1, rows = Math.ceil(height / step) + 1
  if (!cut && method === 'motion' && Math.min(width, height) >= 8) {
    const first = pyramid(a, width, height), last = pyramid(b, width, height)
    for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
      matches.push(estimate(first, last, x, y, false), estimate(last, first, x, y, true))
    }
  }
  const vx = new Float32Array(cols * rows), vy = new Float32Array(cols * rows), weights = new Float32Array(cols * rows)
  function grid(t: number) {
    vx.fill(0)
    vy.fill(0)
    weights.fill(0)
    for (let k = 0; k < matches.length; k++) {
      const m = matches[k]
      const dt = k % 2 ? t - 1 : t
      const gx = (m.x + m.dx * dt) / step, gy = (m.y + m.dy * dt) / step
      const x0 = Math.floor(gx), y0 = Math.floor(gy)
      for (let y = y0; y <= y0 + 1; y++) for (let x = x0; x <= x0 + 1; x++) {
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue
        const i = y * cols + x
        const w = m.weight * (1 - Math.abs(x - gx)) * (1 - Math.abs(y - gy))
        vx[i] += w * m.dx
        vy[i] += w * m.dy
        weights[i] += w
      }
    }
    for (let i = 0; i < weights.length; i++) if (weights[i]) {
      vx[i] /= weights[i]
      vy[i] /= weights[i]
    }
  }
  function render(t: number, out: Pixels) {
    if (out.length !== a.length || !Number.isFinite(t)) throw new Error('Invalid interpolation target.')
    if (t >= 1) return out.set(b)
    if (cut || t <= 0) return out.set(a)
    if (!matches.length) {
      for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * t
      return
    }
    grid(t)
    for (let y = 0; y < height; y++) {
      const gy = Math.floor(y / step), fy = y / step - gy
      for (let x = 0; x < width; x++) {
        const gx = Math.floor(x / step), fx = x / step - gx, i = gy * cols + gx
        const dx = bilinear(vx, i, cols, fx, fy), dy = bilinear(vy, i, cols, fx, fy)
        const p = (y * width + x) * 4
        const ax = Math.min(width - 1, Math.max(0, x - t * dx)), ay = Math.min(height - 1, Math.max(0, y - t * dy))
        const bx = Math.min(width - 1, Math.max(0, x + (1 - t) * dx)), by = Math.min(height - 1, Math.max(0, y + (1 - t) * dy))
        const x0 = Math.min(width - 2, Math.floor(ax)), y0 = Math.min(height - 2, Math.floor(ay))
        const x1 = Math.min(width - 2, Math.floor(bx)), y1 = Math.min(height - 2, Math.floor(by))
        const ai = 4 * (y0 * width + x0), bi = 4 * (y1 * width + x1)
        // If the estimated motion makes the two samples disagree more than
        // their stationary equivalents, fall back to a plain temporal blend.
        let residual = 0, stationary = 0
        for (let c = 0; c < 3; c++) {
          const start = color(a, ai + c, width * 4, ax - x0, ay - y0)
          const end = color(b, bi + c, width * 4, bx - x1, by - y1)
          residual += Math.abs(start - end)
          stationary += Math.abs(a[p + c] - b[p + c])
          out[p + c] = start + (end - start) * t
        }
        const fallback = stationary <= 3 ? 1 : Math.min(1, residual / stationary)
        for (let c = 0; c < 3; c++) {
          out[p + c] += (a[p + c] + (b[p + c] - a[p + c]) * t - out[p + c]) * fallback
        }
        out[p + 3] = 255
      }
    }
  }
  return { render, cut }
}
