import assert from 'node:assert/strict'
import * as THREE from 'three'
import { loadAppTs } from '../tools/mcp/appRender.mjs'
const { sculptGeometry, extendSculptGeometry } = await loadAppTs('src/lib/sculptGeometry.ts')
const median = times => times.sort((a,b) => a - b)[Math.floor(times.length / 2)]
for (const [type, z] of Object.entries({ sphere: .8, cube: .6, plane: 0, torus: .28, diamond: .9 })) {
  const anchor = { radius: .45, strength: .36, normal: { x: 0, y: 0, z: 1 }, point: { x: type === 'torus' ? .7 : .1, y: 0, z } }
  const prefix = Array.from({ length: 192 }, (_, i) => ({
    ...anchor, mode: ['raise', 'carve', 'smooth'][i % 3],
    point: { ...anchor.point, y: .23 * Math.sin(Math.floor(i / 3)) }
  }))
  const sample = i => [...prefix, { ...anchor, mode: 'grab', mirrorX: true, offset: { x: i / 200, y: Math.sin(i / 12) / 3, z: 0 } }]
  const full = sculptDabs => sculptGeometry(THREE, { type, sculptDabs })
  let previous = sample(0)
  const live = full(previous)
  const updates = [], replays = []
  for (let i = 1; i <= 72; i++) {
    const next = sample(i)
    const start = performance.now()
    const ok = extendSculptGeometry(live, previous, next)
    const turn = performance.now()
    const rebuilt = full(next)
    const end = performance.now()
    assert.ok(ok)
    assert.deepEqual(live.attributes.position.array, rebuilt.attributes.position.array)
    rebuilt.dispose()
    previous = next
    if (i > 8) {
      updates.push(turn - start)
      replays.push(end - turn)
    }
  }
  live.dispose()
  console.log(type, '192 earlier dabs, median of 64 samples (ms), live', median(updates).toFixed(3), 'replay', median(replays).toFixed(3))
}
