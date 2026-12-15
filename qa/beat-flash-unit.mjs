import assert from 'node:assert/strict'
import { Sequence, makeClip, renderFrame, loadAppTs, FXI } from '../tools/mcp/appRender.mjs'

const { effectFilterString } = await loadAppTs('src/lib/effectFilter.ts')
const { compactEffect, sanitizeEffect } = await loadAppTs('src/lib/customEffects.ts')
const { queryFxCatalog, fxCatalogById, paramsForPatch } = await loadAppTs('src/lib/effectCatalog.ts')
const { splitFxInstances, trimFxInstances, mergeFxInstances } = FXI
const a = fxCatalogById('black-flash').patch
const b = fxCatalogById('black-flash-2').patch
assert.equal(queryFxCatalog({ q: 'blackflash', collection: 'essentials' }).total, 2)
const filter = (clip, t) => effectFilterString(mergeFxInstances(clip, t))
const level = (effect, t) => {
  const text = effectFilterString({ ...effect, flashClock: t })
  return brightness(text)
}
const brightness = text => {
  return text ? Number(text.match(/brightness\(([^)]+)/)[1]) : 1
}
for (const patch of [a, b]) {
  assert.deepEqual(sanitizeEffect(compactEffect(patch)), patch)
  assert.equal(paramsForPatch(patch).length, 6)
  assert.equal(level(patch, 0), 1 - patch.blackFlash)
  for (const bpm of [30, 66, 96, 120]) {
    const effect = { ...patch, flashTempo: bpm, flashPhase: 25 }
    const period = 60 / bpm
    assert.equal(level(effect, period * 0.25), 1 - patch.blackFlash)
    assert.equal(level(effect, period * 0.95), 1)
    assert.ok(Math.abs(level(effect, period * 1.25) - level(effect, period * 0.25)) < 1e-8)
    assert.equal(level({ ...effect, flashMode: 'once' }, period * 1.25), 1)
    for (let n = -20; n < 80; n++) {
      const t = n / 80 * period
      assert.ok(Math.abs(level(effect, t) - level(effect, t + period)) < 1e-8)
    }
  }
  assert.equal(effectFilterString({ ...patch, blackFlash: 0 }), '')
  assert.equal(effectFilterString({ ...patch, flashClock: .48, blur: 5 }), 'blur(5px)')
}
assert.deepEqual(sanitizeEffect({ ...b, blackFlash: 9, flashTempo: 300, flashWidth: -10, flashMode: 'unsafe' }),
  { ...b, blackFlash: 1, flashTempo: 120, flashWidth: 20 })
assert.doesNotMatch(effectFilterString({ ...b, flashTempo: NaN, flashWidth: Infinity }), /NaN|Infinity/)
const bar = { id: 'beat', enabled: true, inP: 0.5, duration: 3, params: a,
  keys: { blackFlash: [{ t: 0, v: 0.4 }, { t: 2.5, v: 1 }] } }
const clip = { start: 3, duration: 4, fxInstances: [bar, { ...bar, id: 'warp', inP: 0, params: { turbulent: .3 } }] }
const before = JSON.stringify(clip)
assert.equal(filter(clip, 0), '')
assert.equal(filter(clip, .5), 'brightness(0.6)')
assert.equal(filter(clip, 3.5), '')
const { right } = splitFxInstances(clip.fxInstances, 1.25)
const trimmed = trimFxInstances(clip.fxInstances, 1.25, 2)
for (let n = 0; n < 32; n++) {
  const compare = bars => filter({ ...clip, fxInstances: bars }, n / 16)
  assert.equal(compare(trimmed), filter(clip, 1.25 + n / 16))
  assert.ok(Math.abs(brightness(compare(right)) - brightness(compare(trimmed))) < 1e-9)
}
assert.equal(JSON.stringify(clip), before)
const seq = new Sequence({ w: 64, h: 36 })
const fixture = seq.addClip(makeClip({ id: 'plate', natW: 64, natH: 36, start: 0, duration: 4, draw: x => {
  x.fillStyle = '#e09050'
  x.fillRect(0, 0, 64, 36)
} }))
const pixel = t => [...renderFrame(seq, t).getContext('2d').getImageData(32, 18, 1, 1).data]
const clean = pixel(.45)
fixture.effects = a
const dip = pixel(0)
assert.deepEqual(pixel(.45), clean)
assert.ok(dip[0] < 60 && dip[0] > 35 && dip[3] === 255)
fixture.effects = b
const hit = pixel(0)
assert.ok(hit[0] < dip[0] && hit[0] - hit[2] < dip[0] - dip[2])
fixture.effectSourceOffset = .625
assert.deepEqual(pixel(0), hit)
console.log('PASS flash filters, catalog, saved presets, phase, trim, split, stack order and headless pixels', { clean, dip, hit })
