import assert from 'node:assert/strict'
import { BASE_Z, FILL_DISTANCE, DEPTHS, depthMove, depthPlacement, spreadDepths, isTrackDepth } from '../src/lib/trackDepth.ts'
import { sampleCamera, validSceneCamera } from '../src/lib/sceneCamera.ts'

for (const d of DEPTHS) {
  const { z, scale } = depthPlacement(d)
  assert.ok(z >= BASE_Z && z < FILL_DISTANCE)
  // An object lifted towards the fill camera stays registered in the shot.
  assert.ok(Math.abs(scale / (FILL_DISTANCE - z) - 1 / (FILL_DISTANCE - BASE_Z)) < 1e-9)
}
for (const v of [-1, 3, 49, 100, '12', NaN, Infinity, null, undefined]) assert.equal(isTrackDepth(v), false)
for (let n = 2; n < 80; n++) {
  const tracks = Array.from({ length:n }, (_, i) => ({ type:'video', id: String(i) }))
  const levels = spreadDepths([{type:'video',hidden:true},{type:'audio'}, ...tracks])
  assert.equal(levels.length, n)
  assert.equal(levels[0].depth, 48)
  assert.equal(levels.at(-1).depth, 0)
  for (let j = 1; j < n; j++) assert.ok(levels[j].depth <= levels[j-1].depth)
}
for (const move of ['left','right','push']) for (const aspect of [1,16/9,9/16,2.35]) {
  const camera = depthMove(move, .75, 2.75, aspect)
  assert.ok(validSceneCamera(camera))
  assert.deepEqual(sampleCamera(camera,0), camera.keys[0].view)
  assert.deepEqual(sampleCamera(camera,5), camera.keys[1].view)
  for (let i=0; i<=120; i++) {
    const view = sampleCamera(camera, .75+i/60)
    for (const d of DEPTHS) {
      const plane = depthPlacement(d)
      const visibleHalfWidth = (view.radius - plane.z) * aspect / FILL_DISTANCE
      assert.ok(visibleHalfWidth > 0)
      assert.ok(Math.abs(view.x) + visibleHalfWidth <= plane.scale * aspect)
    }
  }
}
console.log('PASS aligned depths, invalid levels, hidden tracks, all camera presets and 4 aspect ratios')
