import type * as Three from 'three'
import type { Scene3DObject, SculptDab } from '../types'
import { validateSculptDabs } from './sculptData'

// The five detailed primitives have fixed topology. Build their one-ring
// neighborhoods once, before any dab moves a vertex. Weld duplicate positions
// for this calculation only, preserving the UV seams and face normals.
const rings = new Map<string, { keys: number[]; neighbors: number[][] }>()
const grabBases = new WeakMap<Three.BufferGeometry, { dab: SculptDab; vertices: Float32Array }>()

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
  return { keys, neighbors: keys.map(key => [...edges[key]]) }
}

// Accumulate area-weighted face normals at the welded vertex before
// moving any points. UV duplicates on the torus and hard edges on a box
// must all receive the same displacement, even after earlier deformations.
function surfaceNormals(geometry: Three.BufferGeometry, keys: number[], sums: Float64Array) {
  sums.fill(0)
  const p = geometry.getAttribute('position')
  const index = geometry.index
  const vertex = (i: number) => index ? index.getX(i) : i
  for (let i = 0; i < (index?.count ?? p.count); i += 3) {
    const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2)
    const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a)
    const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a)
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (let j = 0; j < 3; j++) {
      const k = keys[vertex(i + j)] * 3
      sums[k] += x
      sums[k + 1] += y
      sums[k + 2] += z
    }
  }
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

/** Reuse the live mesh for an immutable append or a change to the last
 * Grab displacement. Undo and changes to the earlier strokes rebuild it. */
export function extendSculptGeometry(geometry: Three.BufferGeometry, previous?: SculptDab[], next?: SculptDab[]): boolean {
  if (!previous?.length || !next || next.length < previous.length) return false
  if (next.length === previous.length) {
    const base = grabBases.get(geometry), last = next.length - 1
    if (!base || base.dab !== previous[last] || next[last]?.mode !== 'grab' ||
      !previous.every((dab, i) => i === last || dab === next[i])) return false
    validateSculptDabs([next[last]])
    geometry.getAttribute('position').array.set(base.vertices)
    applyDabs(geometry, next, last, base.vertices)
    return true
  }
  if (!previous.every((dab, index) => dab === next[index])) return false
  validateSculptDabs(next)
  applyDabs(geometry, next, previous.length)
  return true
}

function applyDabs(geometry: Three.BufferGeometry, dabs: SculptDab[], start: number, grabBase?: Float32Array) {
  grabBases.delete(geometry)
  const topology = rings.get(geometry.type)
  let normals: Float64Array | undefined
  const positions = geometry.getAttribute('position')
  let heights: Float64Array | undefined
  let reflected: Float64Array | undefined
  for (let index = start; index < dabs.length; index++) {
    const dab = dabs[index]
    const radiusSquared = dab.radius * dab.radius
    const centeredGrab = dab.mirrorX && Math.abs(dab.point.x) < 1e-7
    const neighbors = dab.mode === 'smooth' ? topology?.neighbors : undefined
    const inflate = dab.mode === 'inflate' || dab.mode === 'deflate'
    if (inflate && topology) {
      normals ??= new Float64Array(positions.count * 3)
      surfaceNormals(geometry, topology.keys, normals)
    }
    if (dab.mode === 'grab' && index === dabs.length - 1) {
      grabBases.set(geometry, { dab, vertices: grabBase ?? new Float32Array(positions.array) })
    }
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
      if (dab.mode === 'grab' && dab.offset) {
        const k = dab.strength * falloff
        positions.setXYZ(i, seam || centeredGrab ? x : bound(x + sign * dab.offset.x * k),
          bound(y + dab.offset.y * k), bound(z + dab.offset.z * k))
        continue
      }
      if (inflate && normals && topology) {
        const k = topology.keys[i] * 3
        const vx = normals[k], vy = normals[k + 1], vz = normals[k + 2]
        const length = Math.hypot(vx, vy, vz)
        if (length < 1e-12) continue
        const amount = (dab.mode === 'inflate' ? 1 : -1) * dab.radius * .15 * dab.strength * falloff / length
        positions.setXYZ(i, seam ? x : bound(x + vx * amount), bound(y + vy * amount), bound(z + vz * amount))
        continue
      }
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
