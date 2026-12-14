import assert from 'node:assert/strict'
import { makeCanvas } from '../tools/mcp/core.mjs'
import { PG, FXI, PFX, makeClip, renderFrame, Sequence, loadAppTs } from '../tools/mcp/appRender.mjs'
import { clearProjectLuts, normalizeImportedCubeLut, resolveLutRef, whenLutsLoaded } from '../src/lib/lutEngine.ts'

const canvas = makeCanvas(128, 64)
const ctx = canvas.getContext('2d')
const sample = (context, x) => [...context.getImageData(x, 32, 1, 1).data]
ctx.fillStyle = '#000000'
ctx.fillRect(0, 0, 128, 64)
PG.applyPixelGrade(canvas, { edgeGlow: 1 })
assert.deepEqual(sample(ctx, 32), [0, 0, 0, 255], 'flat black is not an edge')
PG.applyPixelGrade(canvas, { exposureOffset: 0.2 })
assert.deepEqual(sample(ctx, 32), [51, 51, 51, 255], 'offset alone activates the exposure curve')
ctx.fillStyle = '#806040'
ctx.fillRect(0, 0, 128, 64)
PG.applyPixelGrade(canvas, { vibrance: 0 })
assert.deepEqual(sample(ctx, 32), [112, 96, 80, 255], 'zero vibrance remains an active grade')

const clip = makeClip({
  id: 'plate', name: 'Plate', asset: 'test', natW: 128, natH: 64,
  draw(context, w, h) {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, w / 2, h)
    context.fillStyle = '#0000ff'
    context.fillRect(w / 2, 0, w / 2, h)
  },
})
clip.draw(ctx, 128, 64)
ctx.translate(64, 32)
PG.applyPixelGrade(canvas, { cardFlip: 1 })
assert.equal(ctx.getTransform().e, 64, 'restore the caller transform')
assert.deepEqual(sample(ctx, 8), [0, 0, 255, 255])
assert.deepEqual(sample(ctx, 120), [255, 0, 0, 255])
PG.applyPixelGrade(canvas, { cardFlip: 0.5 })
assert.equal(sample(ctx, 8)[3], 0, 'edge-on shading must not fill transparent pixels')
assert.ok(sample(ctx, 64)[3] > 0)

// Shared aura buffers must be clean after another clip reuses or resizes them.
const { applyActionFx } = await loadAppTs('src/lib/actionFx.ts')
function auraPixels(w, h, left, offset) {
  const plate = makeCanvas(w, h)
  const context = plate.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(left, 0, w / 2, h)
  context.translate(offset, offset)
  applyActionFx(plate, { aura: 1, auraThreshold: 0.55, auraRadius: 32 }, 0.5)
  assert.equal(context.getTransform().e, offset)
  return context.getImageData(0, 0, w, h).data
}
const aura = auraPixels(320, 180, 0, 0)
auraPixels(320, 180, 160, 8)
assert.deepEqual(auraPixels(320, 180, 0, 77), aura)
auraPixels(200, 480, 170, 0)
assert.deepEqual(auraPixels(320, 180, 0, 51), aura)

const seq = new Sequence({ w: 128, h: 64 })
seq.addClip(clip)
clip.effects = { cardFlip: 1 }
for (const time of [0, 1]) {
  const output = renderFrame(seq, time).getContext('2d')
  assert.deepEqual(sample(output, 8), [0, 0, 255, 255], 'headless render flips exactly once')
  assert.deepEqual(sample(output, 120), [255, 0, 0, 255])
}

// The headless frame must contain actual LUT pixels before renderFrame returns.
const invertCube = 'LUT_3D_SIZE 2\n1 1 1\n0 1 1\n1 0 1\n0 0 1\n1 1 0\n0 1 0\n1 0 0\n0 0 0\n'
clip.effects = {}
clip.adjustment = {
  luts: [{ id: 'imported-invert', cubeText: normalizeImportedCubeLut(invertCube), enabled: true, intensity: 1 }],
}
const graded = renderFrame(seq, 0).getContext('2d')
assert.deepEqual(sample(graded, 8), [0, 255, 255, 255], 'headless LUT renders cyan from red')
assert.deepEqual(sample(graded, 120), [255, 255, 0, 255], 'headless LUT renders yellow from blue')
clip.adjustment.luts[0].cubeText = 'LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1'
assert.deepEqual(sample(renderFrame(seq, 0).getContext('2d'), 8), [255, 0, 0, 255], 'same ID with a new cube must not reuse the old grade')
const ref = { text: clip.adjustment.luts[0].cubeText }
resolveLutRef(ref)
await whenLutsLoaded()
assert.equal(resolveLutRef(ref).size, 2)
clearProjectLuts()
assert.equal(resolveLutRef(ref), undefined, 'a new project starts with a cold cube cache')
clearProjectLuts()
await new Promise(resolve => setImmediate(resolve))
assert.equal(resolveLutRef(ref), undefined, 'old loads cannot repopulate the new project')
resolveLutRef({ text: 'broken' })
await whenLutsLoaded()
assert.equal(resolveLutRef({ text: 'broken' }), undefined)
assert.equal(await whenLutsLoaded(), false, 'failed cube must not trigger a parse on every frame')

const { fxCatalogById } = await loadAppTs('src/lib/effectCatalog.ts')
const retro = fxCatalogById('ofx-000007')
const fps = Number(retro.name.match(/(\d+)fps/)[1])
assert.equal(retro.patch.timeQuantization, 1 / fps)
assert.equal(fxCatalogById('vs-flicker-text').patch.timeQuantization, 1 / 8)
clip.effects = { timeQuantization: 8 }
assert.equal(FXI.mergeFxInstances(clip, 0.75).timeQuantization, 8)
clip.fxInstances = [{ id: 'saved', catalogId: retro.id, inP: 0, duration: 2, enabled: true, params: { timeQuantization: 12 } }]
const saved = FXI.mergeFxInstances(clip, 0.75)
assert.equal(saved.timeQuantization, 12, 'the new recipe defaults never overwrite saved values')
assert.equal(PFX.pfxLocalTime(saved, 0.75, 0, 2), 0)
console.log('PASS pixel grades, aura buffer reuse, transform restoration, card flip parity, headless LUT rendering, strobe defaults and saved effect parameters')
