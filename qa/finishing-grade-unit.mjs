import assert from 'node:assert/strict'
import { applyFinishingGrade, hasFinishingGrade } from '../src/lib/finishingGrade.ts'
import { loadAppTs, makeClip, renderFrame, Sequence } from '../tools/mcp/appRender.mjs'

function grade(pixel, effect) {
  const data = new Uint8ClampedArray(pixel)
  applyFinishingGrade(data, effect)
  return [...data]
}

const levels = { rgbLevels: 1, levelsInBlack: 10, levelsInWhite: 210, levelsGamma: 2, levelsOutBlack: 30, levelsOutWhite: 230 }
assert.deepEqual(grade([9, 60, 211, 127], levels), [30, 130, 230, 127])
assert.deepEqual(grade([10, 60, 210, 255], { ...levels, rgbLevels: .5 }), [20, 95, 220, 255])
assert.deepEqual(grade([10, 60, 210, 255], { ...levels, levelsInWhite: 10 }), [230, 230, 230, 255])
assert.deepEqual(grade([9, 60, 211, 127], { ...levels, levelsInBlack: 210, levelsInWhite: 10 }), [30, 130, 230, 127])
assert.deepEqual(grade([0, 20, 255, 255], { rgbLevels: 1, levelsOutBlack: 255, levelsOutWhite: 0 }), [255, 235, 0, 255])
assert.equal(hasFinishingGrade({ rgbLevels: NaN, splitToning: Infinity }), false)
const tone = { splitToning: 1, splitShadows: '#0000ff', splitHighlights: '#ff0000', splitShadowStrength: 1, splitHighlightStrength: 1 }
const both = { ...levels, ...tone }
const pixel = [31, 60, 37, 154]
assert.deepEqual(grade(pixel, both), grade(grade(pixel, levels), tone), 'levels then toning')
assert.deepEqual(grade([9, 100, 215, 0], both), [9, 100, 215, 0])
assert.deepEqual(grade(pixel, { ...both, rgbLevels: 0, splitToning: 0 }), pixel)
assert.deepEqual(grade(pixel, { ...tone, splitHighlightStrength: 0, splitShadowStrength: 0 }), pixel)
for (const gray of [0, 255]) assert.deepEqual(grade([gray, gray, gray, 211], tone), [gray, gray, gray, 211])
const mid = [128, 128, 128, 255]
assert.equal(grade(mid, { ...tone, splitBalance: 1 })[0], 255)
assert.equal(grade(mid, { ...tone, splitBalance: -1 })[2], 255)
const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b
const catalog = await loadAppTs('src/lib/effectCatalog.ts')
const custom = await loadAppTs('src/lib/customEffects.ts')
const seq = new Sequence({ w: 128, h: 64 })
const clip = makeClip({ id: 'plate', asset: 'photo', name: 'Plate', natW: 128, natH: 64, duration: 3,
  draw(ctx, w, h) { ctx.fillStyle = '#1f3c25'; ctx.fillRect(0, 0, w, h) } })
seq.addClip(clip)
const sample = time => [...renderFrame(seq, time).getContext('2d').getImageData(48, 32, 1, 1).data]
const plain = sample(0)
const results = new Set()
for (const q of ['RGB Levels', 'Split Toning']) {
  const { entries } = catalog.queryFxCatalog({ q, collection: 'essentials', groupPath: ['color', 'correction'] })
  assert.equal(entries.length, 3)
  for (const { id, patch } of entries) {
    assert.equal(catalog.paramsForPatch(patch).length, 6)
    assert.deepEqual(custom.sanitizeEffect(patch), patch)
    assert.deepEqual(grade(pixel, custom.compactEffect(patch)), grade(pixel, patch))
    if (patch.splitToning) {
      for (let i = 0; i < 256; i++) {
        const input = [i, 255 - i, (i * 47) % 256, 128]
        assert.ok(Math.abs(luma(input) - luma(grade(input, patch))) <= 1)
      }
    }
    const amount = Object.keys(patch)[0]
    clip.fxInstances = [{ id: 'fx', enabled: true, catalogId: id, duration: 3, inP: 0, params: patch,
      keys: { [amount]: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } }]
    assert.deepEqual(sample(0), plain)
    assert.deepEqual(sample(.5), grade(plain, { ...patch, [amount]: .5 }))
    const result = sample(1)
    assert.deepEqual(result, grade(plain, patch))
    assert.notDeepEqual(result, plain)
    results.add(result.join(','))
  }
}
assert.equal(results.size, 6)
console.log('PASS six finishing presets, alpha, luma, levels endpoints, custom effects, animated headless frames')

// CPU kernel only. Exclude fixture reset, canvas readback, video decoding and compositing.
const original = new Uint8ClampedArray(960 * 540 * 4)
for (let i = 0; i < original.length; i++) original[i] = i % 4 === 3 ? 255 : (i * 73) % 256
const frame = original.slice()
for (const [name, effect] of Object.entries({ levels, tone, both })) {
  const durations = []
  for (let i = 0; i < 25; i++) {
    frame.set(original)
    const start = performance.now()
    applyFinishingGrade(frame, effect)
    if (i >= 4) durations.push(performance.now() - start)
  }
  console.log(name, 'median 960x540 kernel ms', durations.sort((a, b) => a - b)[10].toFixed(2))
}
