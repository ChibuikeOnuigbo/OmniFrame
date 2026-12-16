import assert from 'node:assert/strict'
import {loadAppTs} from '../tools/mcp/appRender.mjs'
const {sphereFitDistance, sampleCamera, putCameraKey, cameraKeyIndex, validSceneCamera}=await loadAppTs('src/lib/sceneCamera.ts')
for(const aspect of [.2,.5,1,16/9,4])for(const radius of [.1,1,20]){
 const d=sphereFitDistance(radius,45,aspect)
 const angle=Math.asin(radius/d)
 assert.ok(angle<Math.PI/8)
 assert.ok(angle<Math.atan(Math.tan(Math.PI/8)*aspect))
}
for(const args of [[NaN,45,1],[1,0,1],[1,45,0],[-1,45,1],[1,45,1,.5]])assert.throws(()=>sphereFitDistance(...args))
console.log('PASS 15 perspective fits and invalid bounds')

const first = { x: 0, y: 1, z: 0, theta: Math.PI - .1, phi: 1, radius: 2 }
const last = { x: 4, y: 3, z: 2, theta: -Math.PI + .1, phi: 2, radius: 8 }
const path = { view: first, keys: putCameraKey(putCameraKey([], 3, 24, last), 1, 24, first) }
assert.ok(validSceneCamera(path))
assert.deepEqual(sampleCamera(path, -1), first)
assert.deepEqual(sampleCamera(path, 4), last)
assert.deepEqual(sampleCamera(path, 2), { x: 2, y: 2, z: 1, theta: Math.PI, phi: 1.5, radius: 4 })
assert.equal(sampleCamera(path, 1.5).x, .625)
assert.equal(cameraKeyIndex(path.keys, 1.001, 24), 0)
assert.equal(cameraKeyIndex(path.keys, 1.05, 24), -1)
const updated = putCameraKey(path.keys, 1.001, 24, last)
assert.equal(updated.length, 2)
assert.equal(updated[0].time, 1)
assert.deepEqual(path.keys[0].view, first)
path.keys[0].ease = 'linear'
assert.equal(sampleCamera(path, 1.5).x, 1)
path.keys[0].ease = 'hold'
assert.deepEqual(sampleCamera(path, 2.999), first)
assert.deepEqual(sampleCamera(path, 3), last)
for (const view of [{ ...first, phi: 0 }, { ...last, radius: -1 }, { ...first, x: NaN }, { ...first, z: Infinity }])
  assert.ok(!validSceneCamera({ ...path, view }))
for (const keys of [path.keys.slice().reverse(), [null], [path.keys[0], path.keys[0]], [{ ...path.keys[0], ease: 'bad' }]])
  assert.ok(!validSceneCamera({ ...path, keys }))
console.log('PASS camera orbit seam, scale, easing, key replacement and validation')
