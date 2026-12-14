// Run with node qa/detail-grade-unit.mjs from the repository root.
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { loadAppTs, makeClip, renderFrame, Sequence } from '../tools/mcp/appRender.mjs'

const { applyDetailGrade, hasDetailGrade } = await loadAppTs('src/lib/detailGrade.ts')
const catalog = await loadAppTs('src/lib/effectCatalog.ts')
const custom = await loadAppTs('src/lib/customEffects.ts')
function grade(pixels, effect, width = pixels.length) {
  const data = new Uint8ClampedArray(pixels.flat())
  applyDetailGrade({ width, height: pixels.length / width, data }, effect)
  return pixels.map((_, i) => [...data.slice(4 * i, 4 * i + 4)])
}
const gray = (v, alpha = 255) => [v, v, v, alpha]
const sharp = { lumaUnsharp: 1, unsharpRadius: 1, unsharpThreshold: 0 }
const noise = { chromaDenoise: 1, denoiseRadius: 1, denoiseTolerance: 64 }
const both = { ...sharp, ...noise }
const edge = [gray(60), gray(120), gray(120)]
assert.deepEqual(grade(edge, sharp), [gray(40), gray(140), gray(120)])
assert.deepEqual(grade(edge, sharp, 1), grade(edge, sharp), 'vertical and horizontal parity')
assert.deepEqual(grade(edge, { ...sharp, unsharpThreshold: 21 }), edge)
assert.deepEqual(grade(edge, { ...sharp, unsharpRadius: 2 }), [gray(36), gray(144), gray(132)])
assert.deepEqual(grade([gray(60), gray(120, 85)], sharp), [gray(51), gray(156, 85)], 'premultiplied mean')
const alpha = [[0, 255, 0, 0], [26, 19, 80, 115], [255, 0, 0, 0]]
assert.deepEqual(grade(alpha, { ...both, unsharpRadius: 24, denoiseRadius: 24 }), alpha)
assert.equal(hasDetailGrade({ lumaUnsharp: NaN, chromaDenoise: Infinity }), false)
assert.deepEqual(grade(edge, { ...both, lumaUnsharp: 0, chromaDenoise: 0 }), edge)
const chroma = [gray(128), [158, 119, 128, 255], gray(128)]
assert.deepEqual(grade(chroma, noise), Array(3).fill([138, 125, 128, 255]))
assert.deepEqual(grade(chroma, { ...noise, denoiseTolerance: 5 }), chroma)
assert.deepEqual(grade(edge, noise), edge)
const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b
const colors = Array.from({ length: 300 }, (_, i) => [i * 17 % 256, i * 49 % 256, i * 113 % 256, i % 256])
for (const [i, pixel] of grade(colors, { ...noise, denoiseTolerance: 128 }, 15).entries()) {
  assert.ok(Math.abs(luma(colors[i]) - luma(pixel)) <= .501, 'denoise preserves luma to rounding')
  assert.equal(colors[i][3], pixel[3])
}
for (const [i, pixel] of grade(colors, { ...sharp, lumaUnsharp: 3 }, 15).entries()) {
  const delta = pixel.slice(0, 3).map((value, c) => value - colors[i][c])
  assert.equal(new Set(delta).size, 1, 'common luma lift even at gamut limits')
}
const mixed = { ...both, unsharpRadius: 2 }
assert.deepEqual(grade(colors, mixed, 15), grade(grade(colors, noise, 15), { ...sharp, unsharpRadius: 2 }, 15))

const seq = new Sequence({ w: 128, h: 64 })
const clip = makeClip({ id: 'detail', asset: 'photo', name: 'Steps', natW: 128, natH: 64, duration: 3,
  draw(ctx, w, h) {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#404040'
    ctx.fillRect(0, 0, 48, h)
    ctx.fillStyle = '#9e7780'
    ctx.fillRect(80, 0, 1, h)
  } })
seq.addClip(clip)
const sample = t => [...renderFrame(seq, t).getContext('2d').getImageData(0, 32, 128, 1).data]
const plain = sample(0)
const patches = []
for (const q of ['sharpen', 'color noise reduction']) {
  const { entries } = catalog.queryFxCatalog({ q, collection: 'essentials', groupPath: ['color', 'detail'] })
  assert.equal(entries.length, 1)
  const { id, patch } = entries[0]
  patches.push(patch)
  assert.equal(catalog.paramsForPatch(patch).length, 3)
  assert.deepEqual(custom.sanitizeEffect(patch), patch)
  const exported = custom.serializeCustomEffect({ name: id, effect: patch, luts: [] })
  assert.deepEqual(custom.parseCustomEffectFile(exported).effects[0].effect, patch, 'editable defaults survive compact files')
  assert.deepEqual(grade(colors, custom.compactEffect(patch)), grade(colors, patch))
  const amount = Object.keys(patch)[0]
  clip.fxInstances = [{ id: 'fx', enabled: true, catalogId: id, duration: 3, inP: 0, params: patch,
    keys: { [amount]: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }]
  for (const t of [0, .5, 1, .25]) {
    const expected = new Uint8ClampedArray(plain)
    applyDetailGrade({ data: expected, width: 128, height: 1 }, { ...patch, [amount]: t })
    const result = sample(t)
    assert.deepEqual(result, [...expected])
    if (t > 0) assert.notDeepEqual(result, plain)
  }
}
console.log('PASS detail pixels, alpha, gamut, thresholds, radii, custom effects, search and animated headless frames')

// Interleave tests on a 960×540 photograph. Exclude decode, readback and fixture reset.
const canvas = createCanvas(960, 540), ctx = canvas.getContext('2d')
ctx.drawImage(await loadImage('public/assets/effect-subjects/pexels-car.jpg'), 0, 0, 960, 540)
const frame = ctx.getImageData(0, 0, 960, 540)
const original = frame.data.slice()
const tests = [...patches, Object.assign({}, ...patches)]
const times = tests.map(() => [])
for (let i = 0; i < 25; i++) for (const [j, effect] of tests.entries()) {
  frame.data.set(original)
  const start = performance.now()
  applyDetailGrade(frame, effect)
  if (i >= 4) times[j].push(performance.now() - start)
}
for (const [j, label] of ['unsharp', 'denoise', 'combined'].entries()) {
  console.log(label, 'median 960×540 kernel ms', times[j].sort((a, b) => a - b)[10].toFixed(2))
}
