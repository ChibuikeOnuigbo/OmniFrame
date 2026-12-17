import assert from 'node:assert/strict'
import * as THREE from 'three'
import { loadAppTs } from '../tools/mcp/appRender.mjs'
const { sculptGeometry, extendSculptGeometry } = await loadAppTs('src/lib/sculptGeometry.ts')
const { validateSculptDabs } = await loadAppTs('src/lib/sculptData.ts')
const { validateImportedProject } = await loadAppTs('src/lib/projectValidation.ts')

const xyz = (x, y, z) => ({ x, y, z })
const inflate = { mode: 'inflate', normal: xyz(0, 0, 1), point: xyz(0, 0, .8), radius: .9, strength: 1 }
const grab = { ...inflate, mode: 'grab', offset: xyz(.24, .3, -.1), mirrorX: true }
const mesh = (type, ...sculptDabs) => sculptGeometry(THREE, { type, sculptDabs })
const pos = g => g.getAttribute('position').array

// A curved surface should expand along many directions, even with one brush normal.
const ball = mesh('sphere'), raised = mesh('sphere', inflate), sunk = mesh('sphere', { ...inflate, mode: 'deflate' })
const base = pos(ball), out = pos(raised), into = pos(sunk)
let lateral = 0
for (let i = 0; i < base.length; i += 3) {
  const [x, y, z] = base.subarray(i, i + 3)
  const dist = Math.hypot(x, y, z - .8)
  if (dist >= .9) assert.deepEqual(out.subarray(i, i + 3), base.subarray(i, i + 3))
  if (dist < .85) {
    assert.ok(x * (out[i] - x) + y * (out[i + 1] - y) + z * (out[i + 2] - z) > 0)
    if (Math.abs(out[i] - x) > .01) lateral++
  }
  for (let k = i; k < i + 3; k++) assert.ok(Math.abs(out[k] + into[k] - 2 * base[k]) < 1e-6)
}
assert.ok(lateral > 10)
for (const g of [ball, raised, sunk]) g.dispose()

for (const [type, z] of Object.entries({ sphere: .8, plane: 0, cube: .6, torus: .28, diamond: .9 })) {
  const point = xyz(type === 'torus' ? .7 : .22, 0, z)
  const before = mesh(type, { ...inflate, strength: 0 })
  const center = mesh(type, { ...grab, point: xyz(0, 0, z) })
  assert.notDeepEqual(pos(center), pos(before))
  for (let i = 0; i < pos(before).length; i += 3) assert.equal(pos(center)[i], pos(before)[i])
  const prefix = [{ ...inflate, point, mirrorX: true }, { ...inflate, point, mode: 'deflate', radius: .42 }]
  const live = mesh(type, ...prefix), buffer = pos(live)
  let previous = prefix
  for (let step = 1; step <= 72; step++) {
    const next = [...prefix, { ...grab, point, offset: xyz(step / 180, Math.sin(step / 7) / 3, -.07) }]
    assert.ok(extendSculptGeometry(live, previous, next))
    assert.equal(pos(live), buffer)
    previous = next
  }
  const final = mesh(type, ...previous)
  assert.deepEqual(pos(live), pos(final))
  assert.deepEqual(live.attributes.normal.array, final.attributes.normal.array)
  assert.deepEqual(live.boundingSphere, final.boundingSphere)
  assert.deepEqual(live.boundingBox, final.boundingBox)
  assert.equal(extendSculptGeometry(live, previous, prefix), false)
  assert.equal(extendSculptGeometry(live, previous, structuredClone(previous)), false)
  assert.throws(() => extendSculptGeometry(live, previous, [...prefix, { ...grab, offset: null }]))
  assert.deepEqual(pos(live), pos(final))
  const welded = new Map()
  for (let i = 0; i < buffer.length; i += 3) {
    const key = Array.from(pos(before).subarray(i, i + 3), v => Math.round(v * 1e6)).join(',')
    const v = new THREE.Vector3().fromArray(buffer, i)
    if (welded.has(key)) assert.ok(v.distanceTo(welded.get(key)) < 1e-6, type + ' split seam')
    welded.set(key, v)
  }
  for (const g of [before, center, live, final]) g.dispose()
}
const mirrored = mesh('plane', { ...grab, point: xyz(.35, 0, 0) })
const p = pos(mirrored)
for (let i = 0; i < p.length; i += 3) {
  const j = i + 3 * (32 - 2 * (i / 3 % 33))
  assert.ok(Math.abs(p[i] + p[j]) < 1e-6 && p[i+1] === p[j+1] && p[i+2] === p[j+2])
}
mirrored.dispose()
const obj = { id: 's', name: 'Sculpt', color: '#ffffff', type: 'sphere', position: xyz(0,0,0), rotation: xyz(0,0,0), scale: xyz(1,1,1) }
const check = dab => validateImportedProject({ assets: [], tracks: [], clips: [], scene3DObjects: [{ ...obj, sculptDabs: [dab] }] }, {})
check(grab)
for (const offset of [null, undefined, 3, {}, xyz('1', 0, 0), xyz(NaN, 0, 0), xyz(0, Infinity, 0), xyz(3, 3, 0)]) {
  assert.throws(() => validateSculptDabs([{ ...grab, offset }]))
  assert.throws(() => check({ ...grab, offset }))
}
assert.throws(() => check({ ...inflate, offset: grab.offset }))
console.log('PASS volume direction, symmetry, welded seams, 72 drag samples per primitive, buffer reuse, replay, bounds, validation')
