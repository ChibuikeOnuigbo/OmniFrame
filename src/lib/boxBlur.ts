type Frame = Pick<ImageData, 'width' | 'height' | 'data'>

/** Separable box kernel with clamped edges and premultiplied alpha. */
export function applyBoxBlur(image: Frame, radius: number): void {
  const { data } = image
  forEachBoxRow(image, radius, (start, totals, area) => {
    const stride = totals.length
    for (let x = 0; x < stride; x += 4) {
      const i = start + x
      const alpha = totals[x + 3]
      data[i] = alpha ? totals[x] / alpha : 0
      data[i + 1] = alpha ? totals[x + 1] / alpha : 0
      data[i + 2] = alpha ? totals[x + 2] / alpha : 0
      data[i + 3] = alpha / area
    }
  })
}

/** The visitor can edit the current row in place. Sums contain R×A, G×A, B×A and A. */
export function forEachBoxRow(image: Frame, radius: number, visit: (start: number, sums: Uint32Array, area: number) => void): void {
  if (!Number.isFinite(radius)) return
  const r = Math.max(0, Math.min(64, Math.round(radius)))
  const { width: w, height: h, data } = image
  if (!r || !w || !h) return

  // Stream horizontal sums into a ring. The largest channel total at r=64
  // is 129² × 255², so exact premultiplied sums fit in Uint32 throughout.
  const span = r * 2 + 1
  const stride = w * 4
  const rows = Math.min(h, span)
  const horizontal = new Uint32Array(rows * stride)
  const totals = new Uint32Array(stride)

  function addRow(y: number, copies: number) {
    const rowStart = y * stride
    const slot = (y % rows) * stride
    let rr = 0, gg = 0, bb = 0, aa = 0
    for (let x = -r; x <= r; x++) {
      const i = rowStart + Math.max(0, Math.min(w - 1, x)) * 4
      const alpha = data[i + 3]
      rr += data[i] * alpha
      gg += data[i + 1] * alpha
      bb += data[i + 2] * alpha
      aa += alpha
    }
    for (let x = 0; x < w; x++) {
      const i = x * 4
      horizontal[slot + i] = rr
      horizontal[slot + i + 1] = gg
      horizontal[slot + i + 2] = bb
      horizontal[slot + i + 3] = aa
      totals[i] += rr * copies
      totals[i + 1] += gg * copies
      totals[i + 2] += bb * copies
      totals[i + 3] += aa * copies
      // Advance once per pixel, keeping all four accumulators local.
      const left = rowStart + Math.max(0, x - r) * 4
      const right = rowStart + Math.min(w - 1, x + r + 1) * 4
      const a = data[left + 3], b = data[right + 3]
      rr += data[right] * b - data[left] * a
      gg += data[right + 1] * b - data[left + 1] * a
      bb += data[right + 2] * b - data[left + 2] * a
      aa += b - a
    }
  }

  for (let row = 0; row <= Math.min(r, h - 1); row++) {
    const topCopies = row === 0 ? r : 0
    const bottomCopies = row === h - 1 ? r - row : 0
    addRow(row, 1 + topCopies + bottomCopies)
  }

  for (let y = 0; y < h; y++) {
    visit(y * stride, totals, span * span)
    if (y === h - 1) break
    // Subtract before reusing the oldest slot. At the bottom the last
    // source row has already been read, so re-add its cached sums.
    const outgoing = (Math.max(0, y - r) % rows) * stride
    for (let i = 0; i < stride; i++) totals[i] -= horizontal[outgoing + i]
    const next = y + r + 1
    if (next < h) addRow(next, 1)
    else {
      const last = ((h - 1) % rows) * stride
      for (let i = 0; i < stride; i++) totals[i] += horizontal[last + i]
    }
  }
}
