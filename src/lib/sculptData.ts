import type { SculptDab } from '../types'
export const MAX_SCULPT_DABS = 256
export const MAX_GRAB_DISTANCE = 4
export const SCULPT_BRUSHES = ['raise', 'carve', 'grab', 'smooth', 'inflate', 'deflate', 'flatten', 'pinch'] as const
export function validateSculptDabs(value: unknown): asserts value is SculptDab[] | undefined {
  if (value === undefined) return
  if (!Array.isArray(value) || value.length > MAX_SCULPT_DABS) throw new Error('Sculpt strokes exceed the supported limit')
  for (const dab of value) {
    if (!dab || !SCULPT_BRUSHES.includes(dab.mode)) throw new Error('Invalid sculpt brush')
    if (dab.mode === 'grab') {
      const v = dab.offset
      if (!v || ![v.x, v.y, v.z].every(Number.isFinite) || Math.hypot(v.x, v.y, v.z) > MAX_GRAB_DISTANCE + 1e-6) {
        throw new Error('Invalid sculpt grab offset')
      }
    } else if (dab.offset !== undefined) throw new Error('Unexpected sculpt grab offset')
    if (dab.mirrorX !== undefined && typeof dab.mirrorX !== 'boolean') throw new Error('Invalid sculpt symmetry')
    for (const key of ['point', 'normal']) {
      if (!dab[key] || !['x', 'y', 'z'].every(axis => typeof dab[key][axis] === 'number' && Number.isFinite(dab[key][axis]) && Math.abs(dab[key][axis]) <= 20)) throw new Error('Invalid sculpt coordinates')
    }
    const length = Math.hypot(dab.normal.x, dab.normal.y, dab.normal.z)
    if (Math.abs(length - 1) > .001 || !Number.isFinite(dab.radius) || dab.radius < .02 || dab.radius > 2 || !Number.isFinite(dab.strength) || dab.strength < 0 || dab.strength > 1) throw new Error('Invalid sculpt brush settings')
  }
}
