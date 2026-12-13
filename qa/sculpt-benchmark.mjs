// Compare mesh update time with and without incremental stroke replay.
// Run with Node 24 from the repository root. Timings exclude picking and rendering.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { loadAppTs } from '../tools/mcp/appRender.mjs'

const { sculptGeometry, extendSculptGeometry } = await loadAppTs('src/lib/sculptGeometry.ts')
const { MAX_SCULPT_DABS } = await loadAppTs('src/lib/sculptData.ts')

function measure(type, dabs, incremental) {
  const times = []
  let geometry = sculptGeometry(THREE, { type })
  let previous = []
  for (const dab of dabs) {
    const next = [...previous, dab]
    const start = performance.now()
    if (!incremental || !extendSculptGeometry(geometry, previous, next)) {
      geometry.dispose()
      geometry = sculptGeometry(THREE, { type, sculptDabs: next })
    }
    times.push(performance.now() - start)
    previous = next
  }
  const vertices = geometry.getAttribute('position').array.slice()
  geometry.dispose()
  const tail = times.slice(-32).sort((a, b) => a - b)
  return { vertices, median: tail[16], elapsed: times.reduce((a, b) => a + b, 0) }
}

for (const [type, z] of Object.entries({ cube: .6, sphere: .8, torus: .28, plane: 0, diamond: .85 })) {
  const dabs = Array.from({ length: MAX_SCULPT_DABS }, (_, i) => ({
    mode: ['raise', 'carve', 'flatten'][i % 3],
    point: { x: .2 * Math.cos(i / 8) + (type === 'torus' ? .7 : 0), y: .2 * Math.sin(i / 8), z },
    normal: { x: 0, y: 0, z: 1 },
    radius: .35,
    strength: .6,
  }))
  measure(type, dabs.slice(0, 16), false)
  const replay = measure(type, dabs, false)
  const live = measure(type, dabs, true)
  assert.deepEqual(live.vertices, replay.vertices)
  console.log(type, 'replay / live ms, median last 32:', replay.median.toFixed(3), live.median.toFixed(3),
    'total', MAX_SCULPT_DABS, 'dabs:', replay.elapsed.toFixed(1), live.elapsed.toFixed(1))
}
