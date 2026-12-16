import type * as Three from 'three'
import type { Scene3DObject, SculptDab } from '../types'
import { validateSculptDabs } from './sculptData'

// The five detailed primitives have fixed topology. Build their one-ring
// neighborhoods once, before any dab moves a vertex. Weld duplicate positions
// for this calculation only, preserving the UV seams and face normals.
const rings = new Map<string, number[][]>()

function buildRings(geometry: Three.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const canonical = new Map<string, number>()
  const keys = Array.from({ length: position.count }, (_, i) => {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map(v => Math.round(v * 1e6)).join(',')
    if (!canonical.has(key)) canonical.set(key, i)
    return canonical.get(key)!
  })
  const edges = keys.map(() => new Set<number>())
  // The octahedron uses unindexed triangles. The other primitives are indexed.
  const indices = geometry.index
  const vertex = (i: number) => keys[indices ? indices.getX(i) : i]
  for (let i = 0; i < (indices?.count ?? keys.length); i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2)
    edges[a].add(b).add(c)
    edges[b].add(a).add(c)
    edges[c].add(a).add(b)
  }
  return keys.map(key => [...edges[key]])
}

/** Deterministic primitive construction shared by the live scene and OBJ export. */
export function sculptGeometry(THREE: typeof Three, object: Pick<Scene3DObject, 'type' | 'sculptDabs'>): Three.BufferGeometry {
  validateSculptDabs(object.sculptDabs)
  const detailed = !!object.sculptDabs?.length
  let geometry: Three.BufferGeometry
  switch (object.type) {
    case 'cube': geometry = new THREE.BoxGeometry(1.2, 1.2, 1.2, detailed ? 20 : 1, detailed ? 20 : 1, detailed ? 20 : 1); break
    case 'sphere': geometry = new THREE.SphereGeometry(.8, 32, 32); break
    case 'torus': geometry = new THREE.TorusGeometry(.7, .28, 24, 48); break
    case 'plane': geometry = new THREE.PlaneGeometry(1.4, 1.4, detailed ? 32 : 1, detailed ? 32 : 1); break
    case 'diamond': geometry = new THREE.OctahedronGeometry(.9, detailed ? 4 : 0); break
    default: throw new Error('Choose a single primitive to sculpt')
  }
  if (detailed && !rings.has(geometry.type)) rings.set(geometry.type, buildRings(geometry))
  applyDabs(geometry, object.sculptDabs ?? [], 0)
  return geometry
}

/** Reuse the live geometry only for an immutable append to the same primitive.
 * The first dab switches to the detailed topology. Undo, edits to the prefix
 * and project loads require a fresh replay from the primitive instead. */
export function extendSculptGeometry(geometry: Three.BufferGeometry, previous?: SculptDab[], next?: SculptDab[]): boolean {
  if (!previous?.length || !next || next.length <= previous.length) return false
  if (!previous.every((dab, index) => dab === next[index])) return false
  validateSculptDabs(next)
  applyDabs(geometry, next, previous.length)
  return true
}

function applyDabs(geometry: Three.BufferGeometry, dabs: SculptDab[], start: number) {
  const positions = geometry.getAttribute('position')
  let heights: Float64Array | undefined
  let reflected: Float64Array | undefined
  for (let index = start; index < dabs.length; index++) {
    const dab = dabs[index]
    const radiusSquared = dab.radius * dab.radius
    const neighbors = dab.mode === 'smooth' ? rings.get(geometry.type) : undefined
    if (neighbors) {
      // Read all heights before writing any positions so traversal order
      // cannot smear the stroke. Smooth only along the local brush normal.
      heights ??= new Float64Array(positions.count)
      if (dab.mirrorX) reflected ??= new Float64Array(positions.count)
      for (let i = 0; i < positions.count; i++) {
        const horizontal = positions.getX(i) * dab.normal.x
        heights[i] = horizontal + positions.getY(i) * dab.normal.y + positions.getZ(i) * dab.normal.z
        if (dab.mirrorX && reflected) reflected[i] = heights[i] - 2 * horizontal
      }
    }
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
      // Choose the closer center once, even where the two footprints overlap.
      // Keep seam vertices on the plane so a mirrored stroke cannot split it.
      const mirror = dab.mirrorX && x * dab.point.x < 0
      const sign = mirror ? -1 : 1
      const nx = sign * dab.normal.x
      const seam = dab.mirrorX && Math.abs(x) < 1e-7
      const dx = x - sign * dab.point.x, dy = y - dab.point.y, dz = z - dab.point.z
      if (dx * dx + dy * dy + dz * dz >= radiusSquared) continue
      const distance = Math.hypot(dx, dy, dz)
      const u = 1 - distance / dab.radius, falloff = u * u * (3 - 2 * u)
      const bound = (v: number) => Math.max(-8, Math.min(8, v))
      if (dab.mode === 'pinch') {
        // Contract the local tangent plane without sinking the surface.
        const h = dx * nx + dy * dab.normal.y + dz * dab.normal.z
        const k = .5 * dab.strength * falloff
        positions.setXYZ(i, seam ? x : bound(x - (dx - h * nx) * k),
          bound(y - (dy - h * dab.normal.y) * k), bound(z - (dz - h * dab.normal.z) * k))
        continue
      }
      let amount: number
      if (dab.mode === 'smooth') {
        const samples = mirror ? reflected : heights
        if (!neighbors || !samples || !neighbors[i].length) continue
        let sum = 0
        for (const j of neighbors[i]) sum += samples[j]
        amount = (sum / neighbors[i].length - samples[i]) * dab.strength * falloff
      } else if (dab.mode === 'flatten') {
        amount = -(dx * nx + dy * dab.normal.y + dz * dab.normal.z) * dab.strength * falloff
      } else {
        amount = (dab.mode === 'carve' ? -1 : 1) * dab.radius * .15 * dab.strength * falloff
      }
      positions.setXYZ(i, seam ? x : bound(x + nx * amount), bound(y + dab.normal.y * amount), bound(z + dab.normal.z * amount))
    }
  }
  if (dabs.length) { positions.needsUpdate = true; geometry.computeVertexNormals() }
  geometry.computeBoundingBox(); geometry.computeBoundingSphere()
}
