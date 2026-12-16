/** Perspective framing in degrees; independent of Three.js for validation/tests. */
function validProjection(fov: number, aspect: number): void {
  if (!Number.isFinite(fov) || fov <= 0 || fov >= 179 || !Number.isFinite(aspect) || aspect <= 0) throw new Error('Invalid camera projection')
}

export function sphereFitDistance(radius: number, fov: number, aspect: number, padding = 1.15): number {
  validProjection(fov, aspect)
  if (!Number.isFinite(radius) || radius < 0 || !Number.isFinite(padding) || padding < 1) throw new Error('Invalid camera bounds')
  const halfVertical = fov * Math.PI / 360
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect)
  return Math.max(.2, radius * padding / Math.sin(Math.min(halfVertical, halfHorizontal)))
}

/** Orbit angles are radians. The target and distance use the scene's world units. */
export interface CameraView {
  x: number; y: number; z: number
  radius: number; theta: number; phi: number
}
export type CameraEase = 'linear' | 'smooth' | 'hold'
export interface CameraKey {
  time: number
  view: CameraView
  ease: CameraEase
}
export interface SceneCamera {
  view: CameraView
  keys: CameraKey[]
}

function validView(value: unknown): value is CameraView {
  const p = value as CameraView
  return !!p && [p.x, p.y, p.z, p.radius, p.theta, p.phi].every(n => Number.isFinite(n) && Math.abs(n) <= 1e7)
    && p.radius >= .01 && p.phi > 0 && p.phi < Math.PI
}

export function validSceneCamera(value: unknown): value is SceneCamera {
  const camera = value as SceneCamera
  if (!camera || !validView(camera.view) || !Array.isArray(camera.keys)) return false
  let previous = -1
  for (const key of camera.keys) {
    if (!key || !Number.isFinite(key.time) || key.time < 0 || key.time <= previous ||
      !['linear', 'smooth', 'hold'].includes(key.ease) || !validView(key.view)) return false
    previous = key.time
  }
  return true
}

// First key strictly after time. Random seeks and reverse playback share this lookup.
export function nextCameraKey(keys: CameraKey[], time: number) {
  let lo = 0, hi = keys.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (keys[mid].time <= time) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function cameraKeyIndex(keys: CameraKey[], time: number, fps: number) {
  const right = nextCameraKey(keys, time)
  const a = right > 0 ? time - keys[right - 1].time : Infinity
  const b = right < keys.length ? keys[right].time - time : Infinity
  return Math.min(a, b) < .5 / fps ? (a <= b ? right - 1 : right) : -1
}

export function sampleCamera(camera: SceneCamera, time: number): CameraView {
  const { keys } = camera
  if (!keys.length) return camera.view
  const right = nextCameraKey(keys, time)
  if (!right) return keys[0].view
  const a = keys[right - 1], b = keys[right]
  if (!b || a.ease === 'hold' || time === a.time) return a.view
  const u = (time - a.time) / (b.time - a.time)
  const t = a.ease === 'smooth' ? u * u * (3 - 2 * u) : u
  const mix = (x: number, y: number) => x + (y - x) * t
  const from = a.view, to = b.view
  const turn = to.theta - from.theta
  return {
    x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z),
    // Follow the short arc across the +/-pi seam and dolly at a constant scale ratio.
    theta: from.theta + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
    phi: mix(from.phi, to.phi),
    radius: from.radius * Math.pow(to.radius / from.radius, t),
  }
}

export function putCameraKey(keys: CameraKey[], time: number, fps: number, view: CameraView): CameraKey[] {
  const index = cameraKeyIndex(keys, time, fps)
  const result = keys.slice()
  if (index >= 0) result[index] = { ...keys[index], view }
  else {
    const at = nextCameraKey(keys, time)
    result.splice(at, 0, { time, view, ease: keys[at - 1]?.ease ?? 'smooth' })
  }
  return result
}

