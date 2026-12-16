import type { Track } from '../types'
import type { CameraView, SceneCamera } from './sceneCamera'

// Four shared transparent surfaces bound GPU usage regardless of track count.
// Values are percentages of the distance from the base plane to the fill camera.
export const DEPTHS = [0, 12, 24, 36, 48] as const
export type TrackDepth = typeof DEPTHS[number]
export const isTrackDepth = (n: unknown): n is TrackDepth => DEPTHS.some(d => n === d)
export const BASE_Z = .001
export const FILL_DISTANCE = 1 / Math.tan(Math.PI / 8)

export function depthPlacement(depth: TrackDepth) {
  const t = depth / 100
  return { z: BASE_Z + t * (FILL_DISTANCE - BASE_Z), scale: 1 - t }
}

export function spreadDepths(tracks: Track[]) {
  const visible = tracks.filter(t => t.type === 'video' && !t.hidden)
  return visible.map((t, index) => ({
    id: t.id,
    depth: DEPTHS[visible.length < 2 ? 0 : Math.round((visible.length - 1 - index) * 4 / (visible.length - 1))],
  }))
}

export type CameraMove = 'left' | 'right' | 'push'
export function depthMove(move: CameraMove, start: number, end: number, aspect: number): SceneCamera {
  const pan = move === 'push' ? 0 : (move === 'left' ? -1 : 1) * aspect * .105
  const pose = (x: number, distance: number): CameraView => ({
    x, y: 0, z: 0, theta: 0, phi: Math.PI / 2, radius: FILL_DISTANCE * distance,
  })
  const view = pose(-pan, pan ? .84 : 1)
  return { view, keys: [
    { time: start, view, ease: 'smooth' },
    { time: end, view: pose(pan, pan ? .84 : .76), ease: 'smooth' },
  ] }
}

export interface DepthSurface {
  depth: TrackDepth
  ctx: CanvasRenderingContext2D
  blend: GlobalCompositeOperation
}
const committed = new WeakMap<HTMLCanvasElement, ReadonlyMap<TrackDepth, DepthSurface>>()
export function depthSurfaces(canvas: HTMLCanvasElement) { return committed.get(canvas) }

// Keep the published textures intact while a decoder is seeking. Reuse the
// previous front buffer for the next frame only after every layer is ready.
export class DepthBuffers {
  private front = new Map<TrackDepth, DepthSurface>()
  private back = new Map<TrackDepth, DepthSurface>()
  private used = new Set<TrackDepth>()
  begin() { this.used.clear() }

  layer(depth: TrackDepth, w: number, h: number, blend: GlobalCompositeOperation) {
    let surface = this.back.get(depth)
    if (!surface) {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Cannot create a layer surface.')
      surface = { depth, ctx, blend }
      this.back.set(depth, surface)
    }
    if (!this.used.has(depth)) {
      surface.ctx.clearRect(0, 0, w, h)
      surface.blend = blend
      this.used.add(depth)
    }
    return surface.ctx
  }

  commit(canvas: HTMLCanvasElement) {
    for (const map of [this.front, this.back]) for (const [key, surface] of map) {
      if (!this.used.has(key)) {
        surface.ctx.canvas.width = 0
        map.delete(key)
      }
    }
    const old = this.front
    this.front = this.back
    this.back = old
    if (this.front.size) committed.set(canvas, this.front)
    else committed.delete(canvas)
  }

  clear(canvas: HTMLCanvasElement) {
    this.used.clear()
    this.commit(canvas)
  }
}
