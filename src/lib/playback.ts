import { pruneIdleMedia } from './idleMediaCache'
import { detachAudioElement } from './audioBus'
import { effectFilterString } from './effectFilter'
import { blendAt } from './blendModes'
import { DepthBuffers } from './trackDepth'
import { previewBitmap } from './previewCache'
import { proxySource } from './mediaProxies'
import { previewFrameTime } from './previewPerformance'
import { previewMetrics, previewRenderFps, usePerformanceSettings } from './performanceSettings'
import { applyCanvasDeformation, hasDeformation } from './deformation'
// OmniFrame preview engine.
//
// This is the real renderer. It runs its own requestAnimationFrame loop and
// reads editor state imperatively (useEditor.getState()), so per-frame
// playback never triggers React re-renders of the whole tree. That is what
// keeps scrubbing/dragging smooth instead of "taking 2 seconds and blinking".
//
// Compositing model (a real, if foundational, one):
//   - each media asset gets one cached <video>/<audio>/<img> element
//   - for the current playhead we find the active clip on every track
//   - video tracks are drawn in z-order (later track = on top) onto the canvas
//   - audio tracks are synced/played in lock-step
//   - drift is corrected by occasional currentTime seeks, not per-frame seeks

import { applyPatchUnder } from './patchUnder'

/** AM-named procedural family: warped local time + auto-shake offset. */
function evalClipPfx(clip: import('../types').Clip, time: number): ReturnType<typeof evaluateClipAnimation> {
  // Effect instances dropped on the clip join its own effects for the
  // procedural pass too (oscillate/auto-shake/strobe/echo are keyframeable
  // from the Effects tab exactly like the pixel engines).
  const eff = mergeFxInstances(clip, fxLocalTime(clip, time))
  const t2 = pfxLocalTime(eff, time, clip.start, clip.duration)
  const ev = evaluateClipAnimation(clip, t2)
  const sh = pfxShake(eff, time)
    const osc = pfxOscillate(eff, time)
    sh.dx += osc.dx; sh.dy += osc.dy
  ev.x += sh.dx
  ev.y += sh.dy
  return ev
}
import { pfxLocalTime, pfxShake, pfxEchoTimes, pfxMotionBlurSamples , pfxOscillate } from './proceduralFx'
import { mergeFxInstances, fxLocalTime } from './fxInstances'
import { effectMaskRegions, effectMaskPolygonPath, effectMaskCustomPath, tintEffectMaskFeather, effectMaskFeatherBounds } from './effectMask'
import { curvePlaybackRate, remapClipLocal } from './speedCurves'
import { useEditor } from '../store'
import type { Clip, ClipAdjustmentMask, ClipEffect, ClipVisualMask, MediaAsset, RigPart, RigResolvedPart, Track, Transition } from '../types'
import { clamp } from './time'
import { renderAllPaintLayers } from './drawingEngine'
import { evaluateClipAnimation, rotationXYMatrix } from './animation/CurveEngine'

/** Applies orthographic Rotation X/Y (3-axis flip) to the current transform. */
function applyRotationXY(ctx: CanvasRenderingContext2D, rotationX?: number, rotationY?: number): void {
  if (!rotationX && !rotationY) return
  const m = rotationXYMatrix(rotationX || 0, rotationY || 0)
  ctx.transform(m.a, m.b, m.c, m.d, 0, 0)
}
import { applyLutStackToCanvas, clearProjectLuts, resolveLutRef, whenLutsLoaded, type LutStackItem } from './lutEngine'
import { applyPixelGrade, hasPixelGrade } from './pixelGrade'
import { applyClipFxLayers, hasClipFxLayers, drawReplaceBg, drawParticleFx } from './particleFx'
import { drawDeviceScene, rigAt, hasDeviceOverlay, ensureKeyedDevice, drawDeviceOverlay, type DeviceKind } from './device3d'
import {drawObjectTransition} from './object3d'
import {defaultDeviceModel} from './transitionAssetCatalog'
import { evalNumKeys, evalColorKeys, type CharRange } from './textRuns'
import { applyGlitchNG, hasNg } from './glitchNG'
import { inheritedWorld } from './parentChain'
import { resolveRig, stablePartSeed } from './rigging'
import { drawPuppetWarp } from './puppetWarp'
import { getLayeredArtworkInfo, toCanvasCompositeOperation } from './layeredArtworkMetadata'
import type { VisualPreview } from './visualPreview'
import { drawPillarFamily } from './pillarRenderers'
import { drawMotionTransition, isMotionTransition } from './motionTransitions'
import { PILLAR_DEF_BY_TYPE } from './transitionPresets'
import { applyLightComposite } from './lightFx'

import { PW, PH } from './previewSpace'
export { PW, PH }

const videoCache = new Map<string, HTMLVideoElement>()
const audioCache = new Map<string, HTMLAudioElement>()
const committedFrames = new WeakMap<HTMLCanvasElement, ReturnType<typeof useEditor.getState>>()

/** A canvas can still show the previous playhead while a seek or grade is pending. */
export function isPreviewFrameReady(canvas: HTMLCanvasElement, requireFullSize = true): boolean {
  const state = useEditor.getState()
  return committedFrames.get(canvas) === state &&
    (!requireFullSize || (canvas.width === state.sequenceSettings.width && canvas.height === state.sequenceSettings.height))
}

// A hidden host keeps media elements in the document so every browser
// reliably decodes frames for drawImage / captureStream.
let hostEl: HTMLElement | null = null
function mediaHost(): HTMLElement {
  if (!hostEl) {
    hostEl = document.createElement('div')
    hostEl.dataset.playbackMediaHost = ''
    hostEl.style.cssText =
      'position:absolute;left:-99999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;'
    document.body.appendChild(hostEl)
  }
  return hostEl
}

function needsOriginalMedia(): boolean {
  return usePerformanceSettings.getState().fullSizeStill || useEditor.getState().previewQuality === 'full'
}

function getVideo(asset: MediaAsset): HTMLVideoElement {
  const source = proxySource(asset, needsOriginalMedia())
  let v = videoCache.get(asset.id)
  if (!v) {
    v = document.createElement('video')
    v.dataset.playbackCached = 'true'
    v.src = source
    v.preload = 'auto'
    v.muted = false
    v.playsInline = true
    v.loop = false
    videoCache.set(asset.id, v)
    mediaHost().appendChild(v)
  }
  if (v.getAttribute('src') !== source) { v.pause(); v.src = source }
  videoCache.delete(asset.id); videoCache.set(asset.id, v)
  return v
}

function getAudio(asset: MediaAsset): HTMLAudioElement {
  let a = audioCache.get(asset.id)
  if (!a) {
    a = document.createElement('audio')
    a.src = asset.url
    a.preload = 'auto'
    a.loop = false
    audioCache.set(asset.id, a)
    mediaHost().appendChild(a)
  }
  if (a.getAttribute('src') !== asset.url) { a.pause(); a.src = asset.url }
  audioCache.delete(asset.id); audioCache.set(asset.id, a)
  return a
}

function releaseMediaElement(element: HTMLMediaElement): void {
  detachAudioElement(element)
  element.pause()
  element.removeAttribute('src')
  element.load()
  element.remove()
}

function clearProjectMedia(): void {
  videoCache.forEach(releaseMediaElement)
  audioCache.forEach(releaseMediaElement)
  videoCache.clear()
  audioCache.clear()
}

function releaseImage(image: HTMLImageElement) {
  image.onload = null
  image.removeAttribute('src')
}

export function allMediaElements(): HTMLMediaElement[] {
  return [
    ...Array.from(videoCache.values()),
    ...Array.from(audioCache.values()),
  ]
}

function activeClipOnTrack(clips: Clip[], trackId: string, time: number): Clip | undefined {
  return clips.find(
    (c) => !c.hidden && c.trackId === trackId && time >= c.start && time < c.start + c.duration,
  )
}


/** Preserve a parent compound's filter while adding this clip's own filters. */
function applyClipFilter(ctx: CanvasRenderingContext2D, effect?: ClipEffect) {
  const local = effectFilterString(effect)
  if (!local) return
  const inherited = ctx.filter && ctx.filter !== 'none' ? ctx.filter : ''
  ctx.filter = inherited ? `${inherited} ${local}` : local
}

// Pointwise grades have no spatial dependency on pixels beyond the viewport.
// Keep the original padded coordinates for warps, noise, trails and new kernels.
const pointwiseGrades = new Set([
  'brightness', 'contrast', 'saturation', 'grayscale', 'hueRotate', 'sepia', 'invert',
  'blackFlash', 'flashMode', 'flashTempo', 'flashWidth', 'flashPhase', 'flashPunch', 'flashClock',
  'vibrance', 'posterize', 'solarize', 'threshold', 'exposure', 'exposureOffset',
  'gamma', 'colorBalanceR', 'colorBalanceG', 'colorBalanceB', 'shadows', 'highlights',
  'colorTemp', 'hotColor', 'lumaKey', 'chromaKey', 'gradientMap',
  'rgbLevels', 'levelsInBlack', 'levelsInWhite', 'levelsGamma', 'levelsOutBlack', 'levelsOutWhite',
  'splitToning', 'splitShadows', 'splitHighlights', 'splitBalance', 'splitShadowStrength', 'splitHighlightStrength',
])

function needsMargin(ctx: CanvasRenderingContext2D, effects?: ClipEffect) {
  if (!ctx.getTransform().isIdentity || ctx.filter !== 'none') return true
  if (!effects) return false
  if (effects.echo || effects.motionBlur || hasClipFxLayers(effects) || hasDeviceOverlay(effects)) return true
  return hasPixelGrade(effects) && Object.keys(effects).some(key => !pointwiseGrades.has(key))
}

export class PreviewEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private backCanvas: HTMLCanvasElement
  private backCtx: CanvasRenderingContext2D
  private readbackBuffer = false
  private preferReadback = false
  private raf = 0
  private last = 0
  private lastRender = -Infinity
  private lastRenderedState: ReturnType<typeof useEditor.getState> | null = null
  private running = false
  private width: number
  private height: number
  private unsubscribe: (() => void) | null = null
  private unsubscribeMediaReady: (() => void) | null = null
  private usedThisFrame = new Set<HTMLMediaElement>()
  private images = new Map<string, HTMLImageElement>()
  private smallPhotos = new Map<HTMLImageElement, HTMLCanvasElement>()
  private activeImages = new Set<HTMLImageElement>()
  private sampling = false
  private deformedSources = new Map<string, HTMLCanvasElement>()
  private samplePool = new Map<string, HTMLVideoElement | HTMLAudioElement>()

  constructor(canvas: HTMLCanvasElement, width = PW, height = PH, opts: { sampling?: boolean; preferReadback?: boolean } = {}) {
    this.canvas = canvas
    this.width = width
    this.height = height
    canvas.width = width
    canvas.height = height
    this.preferReadback = !!opts.preferReadback || !!opts.sampling
    this.ctx = this.frameContext(canvas, this.preferReadback)
    this.readbackBuffer = this.preferReadback
    this.backCtx = this.createBackBuffer(this.readbackBuffer)
    this.backCanvas = this.backCtx.canvas
    this.sampling = !!opts.sampling
  }

  private frameContext(canvas: HTMLCanvasElement, readback: boolean) {
    const ctx = canvas.getContext('2d', readback ? { alpha: false, willReadFrequently: true } : { alpha: false })
    if (!ctx) throw new Error('2D canvas context unavailable')
    return ctx
  }

  private createBackBuffer(readback: boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = this.width
    canvas.height = this.height
    return this.frameContext(canvas, readback)
  }

  resize(width: number, height: number, canvas = this.canvas, preferReadback = this.preferReadback) {
    if (this.width === width && this.height === height && this.canvas === canvas) return
    this.depthBuffers?.clear(this.canvas)
    committedFrames.delete(this.canvas)
    if (this.canvas !== canvas) {
      this.ctx = this.frameContext(canvas, preferReadback)
      this.canvas = canvas
      this.preferReadback = preferReadback
    }
    this.width = width
    this.height = height
    this.canvas.width = width
    this.canvas.height = height
    this.backCanvas.width = width
    this.backCanvas.height = height
    // Drop export-sized backing stores as soon as the monitor shrinks.
    this.clearScratch()
    this.lastRenderedState = null
  }

  // ---- adjustment layers & LUT rendering -------------------------------

  /** Offscreen canvases used to isolate per-clip/compound LUT grading. */
  private padPool: HTMLCanvasElement[] = []
  private scratchPool: HTMLCanvasElement[] = []
  private scratchInUse = new Set<HTMLCanvasElement>()
  private adjustmentMaskCanvas: HTMLCanvasElement | null = null
  private shapeMatteCanvas: HTMLCanvasElement | null = null
  private effectMaskMatteCanvas: HTMLCanvasElement | null = null
  private effectMaskShapeCanvas: HTMLCanvasElement | null = null
  private effectMaskTintCanvas: HTMLCanvasElement | null = null
  /** One bounded reusable surface avoids a full-canvas allocation per rigged layer. */
  private puppetCanvas: HTMLCanvasElement | null = null
  /** Resolve each PSD rig's hierarchy once per rendered frame. */
  private resolvedArtworkRigCache = new Map<string, Map<string, RigResolvedPart>>()

  private depthBuffers?: DepthBuffers

  private clearScratch() {
    this.depthBuffers?.clear(this.canvas)
    for (const canvas of [...this.padPool, ...this.scratchPool]) canvas.width = 0
    this.padPool = []
    this.scratchPool = []
    this.scratchInUse.clear()
    this.deformedSources.clear()
    this.smallPhotos.forEach(canvas => { canvas.width = 0 })
    this.smallPhotos.clear()
    this.adjustmentMaskCanvas = null
    this.shapeMatteCanvas = null
    this.effectMaskMatteCanvas = null
    this.effectMaskShapeCanvas = null
    this.effectMaskTintCanvas = null
    this.puppetCanvas = null
  }

  /** Nested transforms can bring pixels outside the current frame back into view.
   * Keep a one-frame margin for those draws, but avoid nine times the area for
   * a flat grade or matte whose only destination is the visible frame. */
  private takeScratch(padded = false, sourceWidth = this.width, sourceHeight = this.height): HTMLCanvasElement {
    const pool = padded ? this.padPool : this.scratchPool
    const width = padded ? this.width * 3 : sourceWidth
    const height = padded ? this.height * 3 : sourceHeight
    let canvas = pool.find(item => !this.scratchInUse.has(item))
    if (!canvas) {
      canvas = document.createElement('canvas')
      pool.push(canvas)
    }
    // A transition can temporarily resize a borrowed surface.
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    this.scratchInUse.add(canvas)
    const ctx = canvas.getContext('2d')!
    ctx.resetTransform()
    ctx.filter = 'none'
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, width, height)
    return canvas
  }

  private releaseScratch(c: HTMLCanvasElement) {
    this.scratchInUse.delete(c)
  }

  /**
   * Build a shape matte and multiply it into the scratch canvas alpha.
   * Normal mode keeps the shape region (strength = mask opacity); inverted
   * mode keeps frame − shape. Feather blurs the shape coverage so the
   * boundary falls off smoothly in both modes.
   */
  private applyShapeMatte(
    scratch: HTMLCanvasElement,
    opts: {
      shape: 'ellipse' | 'rectangle'
      centerX: number
      centerY: number
      width: number
      height: number
      rotation?: number
      feather: number
      expansion?: number
      inverted: boolean
      opacity?: number
    },
    coveragePainter?: (shctx: CanvasRenderingContext2D) => void,
  ) {
    if (!this.adjustmentMaskCanvas) this.adjustmentMaskCanvas = document.createElement('canvas')
    if (!this.shapeMatteCanvas) this.shapeMatteCanvas = document.createElement('canvas')
    const matte = this.adjustmentMaskCanvas
    const shapeCanvas = this.shapeMatteCanvas
    for (const c of [matte, shapeCanvas]) {
      if (c.width !== this.width) c.width = this.width
      if (c.height !== this.height) c.height = this.height
    }
    const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))
    const scale = this.width / PW
    const centerX = clamp01(opts.centerX) * this.width
    const centerY = clamp01(opts.centerY) * this.height
    const expandPx = (opts.expansion || 0) * scale
    const width = Math.max(1, clamp01(opts.width) * this.width + expandPx * 2)
    const height = Math.max(1, clamp01(opts.height) * this.height + expandPx * 2)
    const feather = Math.max(0, Math.min(240, opts.feather || 0)) * scale
    const opacity = clamp01(opts.opacity ?? 1)
    const outsideAlpha = opts.inverted ? 1 : 1 - opacity

    // Shape coverage (white, blurred edges), drawn rotated about its center.
    const shctx = shapeCanvas.getContext('2d')!
    shctx.save()
    shctx.setTransform(1, 0, 0, 1, 0, 0)
    shctx.filter = 'none'
    shctx.globalAlpha = 1
    shctx.globalCompositeOperation = 'source-over'
    shctx.clearRect(0, 0, this.width, this.height)
    if (coveragePainter) {
      if (feather > 0) shctx.filter = `blur(${feather}px)`
      coveragePainter(shctx)
      shctx.restore()
    } else {
    shctx.translate(centerX, centerY)
    if (opts.rotation) shctx.rotate(((opts.rotation || 0) * Math.PI) / 180)
    if (feather > 0) shctx.filter = `blur(${feather}px)`
    shctx.fillStyle = '#fff'
    if (opts.shape === 'ellipse') {
      shctx.beginPath()
      shctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2)
      shctx.fill()
    } else {
      shctx.fillRect(-width / 2, -height / 2, width, height)
    }
    shctx.restore()
    }

    const mctx = matte.getContext('2d')!
    mctx.save()
    mctx.setTransform(1, 0, 0, 1, 0, 0)
    mctx.filter = 'none'
    mctx.globalAlpha = 1
    mctx.globalCompositeOperation = 'source-over'
    mctx.clearRect(0, 0, this.width, this.height)
    mctx.fillStyle = `rgba(255, 255, 255, ${outsideAlpha})`
    mctx.fillRect(0, 0, this.width, this.height)
    if (opts.inverted) {
      // Erase the shape coverage at mask strength, leaving frame − shape.
      mctx.globalCompositeOperation = 'destination-out'
      mctx.globalAlpha = opacity
    }
    mctx.drawImage(shapeCanvas, 0, 0)
    mctx.restore()

    const sctx = scratch.getContext('2d')!
    sctx.save()
    sctx.setTransform(1, 0, 0, 1, 0, 0)
    sctx.filter = 'none'
    sctx.globalAlpha = 1
    sctx.globalCompositeOperation = 'destination-in'
    sctx.drawImage(matte, (scratch.width - this.width) / 2, (scratch.height - this.height) / 2)
    sctx.restore()
  }

  /** Effect-region matte for adjustment clips and ordinary clip effect stacks. */
  private applyAdjustmentMask(scratch: HTMLCanvasElement, mask: ClipAdjustmentMask) {
    const regions = effectMaskRegions(mask)
    if (regions.length === 0) return
    if (!this.effectMaskMatteCanvas) this.effectMaskMatteCanvas = document.createElement('canvas')
    if (!this.effectMaskShapeCanvas) this.effectMaskShapeCanvas = document.createElement('canvas')
    const matte = this.effectMaskMatteCanvas
    const shape = this.effectMaskShapeCanvas
    const frameBounds = mask.inverted
      ? { x: 0, y: 0, width: this.width, height: this.height }
      : effectMaskFeatherBounds(regions, this.width, this.height)
    if (matte.width !== frameBounds.width) matte.width = frameBounds.width
    if (matte.height !== frameBounds.height) matte.height = frameBounds.height
    const mctx = matte.getContext('2d')!
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, matte.width, matte.height)
    const ox = Math.max(0, (scratch.width - this.width) / 2)
    const oy = Math.max(0, (scratch.height - this.height) / 2)
    const paintRegion = (region: (typeof regions)[number]) => {
      // Blur in a local surface; only the union matte needs the full frame.
      const bounds = effectMaskFeatherBounds([region], this.width, this.height)
      if (shape.width !== bounds.width) shape.width = bounds.width
      if (shape.height !== bounds.height) shape.height = bounds.height
      const sctx = shape.getContext('2d')!
      sctx.setTransform(1, 0, 0, 1, 0, 0)
      sctx.filter = 'none'; sctx.globalAlpha = 1; sctx.globalCompositeOperation = 'source-over'
      sctx.clearRect(0, 0, shape.width, shape.height)
      const cx = region.centerX * this.width
      const cy = region.centerY * this.height
      const w = Math.max(1, (region.shape === 'circle' ? region.width : region.width) * this.width)
      const h = Math.max(1, (region.shape === 'circle' ? region.width * this.width : region.height * this.height))
      sctx.save()
      sctx.translate(-bounds.x, -bounds.y)
      sctx.translate(cx, cy)
      sctx.rotate(((region.rotation || 0) * Math.PI) / 180)
      sctx.filter = (region.feather || 0) > 0 ? `blur(${region.feather}px)` : 'none'
      sctx.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(1, region.opacity ?? 1))})`
      if (region.shape === 'rectangle') sctx.fillRect(-w / 2, -h / 2, w, h)
      else if (region.shape === 'split') { const reach = Math.hypot(this.width, this.height) * 3; sctx.fillRect(0, -reach, reach, reach * 2) }
      else if (region.shape === 'star' || region.shape === 'hexagon') { effectMaskPolygonPath(sctx, region.shape, w, h); sctx.fill() }
      else if (region.shape === 'text') {
        sctx.font = `700 ${Math.max(8, h)}px ${region.fontFamily || 'sans-serif'}`
        sctx.textAlign = 'center'; sctx.textBaseline = 'middle'
        sctx.fillText(region.text || 'MASK', 0, 0, w)
      } else if (region.shape === 'custom' && region.points?.length && region.points.length >= 3) {
        sctx.restore()
        sctx.save()
        sctx.translate(-bounds.x, -bounds.y)
        sctx.filter = (region.feather || 0) > 0 ? `blur(${region.feather}px)` : 'none'
        sctx.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(1, region.opacity ?? 1))})`
        effectMaskCustomPath(sctx, region.points, this.width, this.height, region.centerX, region.centerY, region.rotation, region.curve)
        sctx.fill()
      } else if (region.shape !== 'custom') {
        sctx.beginPath(); sctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); sctx.fill()
      }
      sctx.restore()
      mctx.drawImage(shape, bounds.x - frameBounds.x, bounds.y - frameBounds.y)
    }
    regions.forEach(paintRegion)
    if (mask.inverted) {
      mctx.globalCompositeOperation = 'source-out'
      mctx.fillStyle = '#fff'; mctx.fillRect(0, 0, matte.width, matte.height)
      mctx.globalCompositeOperation = 'source-over'
    }
    let featherOverlay: HTMLCanvasElement | null = null
    let tintBounds = frameBounds
    if (mask.featherOffset || mask.featherTint) {
      // Inverted mattes fill the frame, but their soft edge is still local.
      if (mask.inverted) tintBounds = effectMaskFeatherBounds(regions, this.width, this.height)
      const localX = tintBounds.x - frameBounds.x, localY = tintBounds.y - frameBounds.y
      const pixels = mctx.getImageData(localX, localY, tintBounds.width, tintBounds.height)
      const tinted = tintEffectMaskFeather(pixels.data, mask.featherColor, mask.featherTint, mask.featherOffset)
      if (mask.featherOffset) mctx.putImageData(pixels, localX, localY)
      if (tinted) {
        if (!this.effectMaskTintCanvas) this.effectMaskTintCanvas = document.createElement('canvas')
        featherOverlay = this.effectMaskTintCanvas
        if (featherOverlay.width !== tintBounds.width) featherOverlay.width = tintBounds.width
        if (featherOverlay.height !== tintBounds.height) featherOverlay.height = tintBounds.height
        const overlay = featherOverlay.getContext('2d')!
        const image = overlay.createImageData(tintBounds.width, tintBounds.height)
        image.data.set(tinted); overlay.putImageData(image, 0, 0)
      }
    }
    const sctx = scratch.getContext('2d')!
    sctx.save()
    sctx.setTransform(1, 0, 0, 1, 0, 0)
    sctx.filter = 'none'
    if (scratch.width !== this.width || scratch.height !== this.height) {
      sctx.clearRect(0, 0, scratch.width, oy)
      sctx.clearRect(0, oy + this.height, scratch.width, scratch.height - oy - this.height)
      sctx.clearRect(0, oy, ox, this.height)
      sctx.clearRect(ox + this.width, oy, scratch.width - ox - this.width, this.height)
    }
    if (!mask.inverted) {
      sctx.clearRect(ox, oy, frameBounds.x, this.height)
      sctx.clearRect(ox + frameBounds.x + frameBounds.width, oy,
        this.width - frameBounds.x - frameBounds.width, this.height)
      sctx.clearRect(ox + frameBounds.x, oy, frameBounds.width, frameBounds.y)
      sctx.clearRect(ox + frameBounds.x, oy + frameBounds.y + frameBounds.height,
        frameBounds.width, this.height - frameBounds.y - frameBounds.height)
    }
    sctx.globalCompositeOperation = 'destination-in'
    sctx.drawImage(matte, ox + frameBounds.x, oy + frameBounds.y)
    if (featherOverlay) {
      sctx.globalCompositeOperation = 'source-over'
      sctx.drawImage(featherOverlay, ox + tintBounds.x, oy + tintBounds.y)
    }
    sctx.restore()
  }

  /** On-screen view region of a clip (canvas px): its placed frame,
   *  narrowed to the Video Mask View window when a shape mask is enabled
   *  (a 100x100 clip masked to 10x10 is a 10x10 target for drawing). */
  private clipViewRect(
    clip: import('../types').Clip,
    st: ReturnType<typeof useEditor.getState>,
    time: number,
  ): { x: number; y: number; w: number; h: number } | null {
    const asset = st.assets.find((a) => a.id === clip.assetId)
    const vw = asset?.width || PW
    const vh = asset?.height || PH
    const cover = Math.max(this.width / vw, this.height / vh)
    const evalT = evalClipPfx(clip, time)
    const w = vw * cover * Math.abs(evalT.scaleX || 1)
    const h = vh * cover * Math.abs(evalT.scaleY || 1)
    const cx = this.width / 2 + evalT.x * (this.width / PW)
    const cy = this.height / 2 + evalT.y * (this.height / PH)
    let rect = { x: cx - w / 2, y: cy - h / 2, w, h }
    const mask = clip.mask
    if (mask?.enabled && (!mask.kind || mask.kind === 'shape')) {
      const eff = this.effectiveMask(mask, Math.max(0, time - clip.start))
      const mx = (eff.centerX - eff.width / 2) * this.width
      const my = (eff.centerY - eff.height / 2) * this.height
      const mw = eff.width * this.width
      const mh = eff.height * this.height
      const ix = Math.max(rect.x, mx)
      const iy = Math.max(rect.y, my)
      const iw = Math.min(rect.x + rect.w, mx + mw) - ix
      const ih = Math.min(rect.y + rect.h, my + mh) - iy
      if (iw <= 0 || ih <= 0) return null
      rect = { x: ix, y: iy, w: iw, h: ih }
    }
    return rect
  }

  /** Mask geometry at a clip-local time, with keyframe interpolation. */
  private effectiveMask(mask: import('../types').ClipVisualMask, localTime: number): import('../types').ClipVisualMask {
    const kfs = [...(mask.keyframes || [])].sort((a, b) => a.time - b.time)
    if (kfs.length === 0) return mask
    const apply = (k: import('../types').MaskViewKeyframe): import('../types').ClipVisualMask => ({
      ...mask,
      centerX: k.centerX,
      centerY: k.centerY,
      width: k.width,
      height: k.height,
      rotation: k.rotation,
      splitPos: k.splitPos ?? mask.splitPos,
    })
    if (localTime <= kfs[0].time) return apply(kfs[0])
    if (localTime >= kfs[kfs.length - 1].time) return apply(kfs[kfs.length - 1])
    let i = 0
    while (i < kfs.length - 2 && kfs[i + 1].time <= localTime) i++
    const a = kfs[i]
    const b = kfs[i + 1]
    const span = Math.max(1e-6, b.time - a.time)
    let t = Math.max(0, Math.min(1, (localTime - a.time) / span))
    if (b.easing === 'smooth') t = t * t * (3 - 2 * t)
    else if (b.easing === 'ease-in') t = t * t
    else if (b.easing === 'ease-out') t = 1 - (1 - t) * (1 - t)
    const lerp = (u: number, v: number) => u + (v - u) * t
    return {
      ...mask,
      centerX: lerp(a.centerX, b.centerX),
      centerY: lerp(a.centerY, b.centerY),
      width: lerp(a.width, b.width),
      height: lerp(a.height, b.height),
      rotation: lerp(a.rotation, b.rotation),
      splitPos: lerp(a.splitPos ?? mask.splitPos ?? 0.5, b.splitPos ?? mask.splitPos ?? 0.5),
    }
  }

  private finishClip(canvas: HTMLCanvasElement, clip: Clip, time: number) {
    if (clip.mask?.enabled) this.applyClipVisualMask(canvas, clip.mask, Math.max(0, time - clip.start))
    if (!clip.patch) return
    // Patch coordinates use sequence pixels. Account for both preview scaling
    // and any margin used to draw children of a transformed compound.
    const { width, height } = useEditor.getState().sequenceSettings
    const w = canvas.width * width / this.width
    const h = canvas.height * height / this.height
    const ctx = canvas.getContext('2d')!
    ctx.resetTransform()
    applyPatchUnder(ctx, clip.patch, { x: (width - w) / 2, y: (height - h) / 2, w, h }, width, height)
  }

  /** Clip Mask: hide part of the clip itself (after its filters/LUTs). */
  private applyClipVisualMask(scratch: HTMLCanvasElement, mask: ClipVisualMask, localTime = 0) {
    if (!mask.enabled) return
    const eff = this.effectiveMask(mask, localTime)
    const kind = eff.kind || 'shape'
    if (kind === 'shape') {
      this.applyShapeMatte(scratch, eff)
      return
    }
    const W = this.width
    const H = this.height
    const coverage = (shctx: CanvasRenderingContext2D) => {
      shctx.fillStyle = '#fff'
      if (kind === 'split') {
        // Infinite dividing line: draggable position + any rotation.
        const angle = ((eff.splitAngle ?? 0) * Math.PI) / 180
        const nx = Math.cos(angle)
        const ny = Math.sin(angle)
        const d = ((eff.splitPos ?? 0.5) - 0.5) * Math.hypot(W, H)
        const px = W / 2 + nx * d
        const py = H / 2 + ny * d
        const diag = Math.hypot(W, H)
        shctx.save()
        shctx.translate(px, py)
        shctx.rotate(angle + Math.PI / 2)
        shctx.fillRect(-diag, -diag, diag * 2, diag)
        shctx.restore()
      } else if (kind === 'custom') {
        const pts = (eff.points || []).map((pt) => ({ x: pt.x * W, y: pt.y * H }))
        if (pts.length >= 3) {
          shctx.beginPath()
          if (eff.curved && pts.length > 2) {
            shctx.moveTo((pts[0].x + pts[pts.length - 1].x) / 2, (pts[0].y + pts[pts.length - 1].y) / 2)
            for (let i = 0; i < pts.length; i++) {
              const p = pts[i]
              const q = pts[(i + 1) % pts.length]
              shctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2)
            }
          } else {
            shctx.moveTo(pts[0].x, pts[0].y)
            for (let i = 1; i < pts.length; i++) shctx.lineTo(pts[i].x, pts[i].y)
          }
          shctx.closePath()
          shctx.fill()
        }
      } else if (kind === 'text') {
        const size = Math.max(8, (eff.fontSize ?? 0.25) * H)
        shctx.font = `700 ${size}px ${eff.fontFamily ? `"${eff.fontFamily}", ` : ''}sans-serif`
        shctx.textAlign = 'center'
        shctx.textBaseline = 'middle'
        shctx.fillText(eff.text || 'MASK', eff.centerX * W, eff.centerY * H)
      }
    }
    this.applyShapeMatte(scratch, { ...eff, shape: 'rectangle' }, coverage)
  }

  private activeVisualPreviewAt(
    time: number,
    st: ReturnType<typeof useEditor.getState> = useEditor.getState(),
  ): VisualPreview | null {
    if (this.sampling) return null
    const preview = st.visualPreview
    return preview && time >= preview.startTime && time <= preview.endTime ? preview : null
  }

  private effectsForRender(clip: Clip, time: number): ClipEffect | undefined {
    const preview = this.activeVisualPreviewAt(time)
    // CapCut-style instances dropped on the clip merge over its own effects
    // (per-property keyframes evaluated at instance-local time).
    const base = mergeFxInstances(clip, fxLocalTime(clip, time))
    if (preview?.kind !== 'clip-effect' || preview.clipId !== clip.id) return base
    if (preview.effect.blackFlash) return { ...base, ...preview.effect, flashClock: time - preview.startTime }
    return { ...base, ...preview.effect }
  }

  private hasPreviewLutFor(clip: Clip, time: number) {
    const preview = this.activeVisualPreviewAt(time)
    return preview?.kind === 'clip-lut' && preview.clipId === clip.id && preview.lut.enabled
  }

  /** Resolve a clip's enabled LUT stack; flags pending loads. */
  private buildLutStack(clip: Clip, time = useEditor.getState().playhead): { stack: LutStackItem[]; pending: boolean } {
    const luts = clip.adjustment?.luts?.filter((l) => l.enabled) ?? []
    const stack: LutStackItem[] = []
    let pending = false
    for (const l of luts) {
      const lut = resolveLutRef({ builtin: l.builtin, text: l.cubeText })
      if (!lut) {
        pending = true
        continue
      }
      stack.push({ lut, intensity: Math.max(0, Math.min(1, l.intensity)) })
    }

    // A LUT audition is composited last, after any currently applied LUTs,
    // without touching the clip's persisted adjustment stack.
    const preview = this.activeVisualPreviewAt(time)
    if (preview?.kind === 'clip-lut' && preview.clipId === clip.id && preview.lut.enabled) {
      const lut = resolveLutRef({ builtin: preview.lut.builtin, text: preview.lut.cubeText })
      if (!lut) pending = true
      else stack.push({ lut, intensity: Math.max(0, Math.min(1, preview.lut.intensity)) })
    }

    if (pending) this.invalidateAfterLutLoad()
    return { stack, pending }
  }
  private pendingLutRedraw = false

  private invalidateAfterLutLoad() {
    if (this.pendingLutRedraw) return
    this.pendingLutRedraw = true
    // Redrawing synchronously from a rejected load can loop indefinitely on
    // an invalid LUT. The next animation frame will pick up successful loads.
    const generation = useEditor.getState().projectGeneration
    whenLutsLoaded().then(loaded => {
      if (generation !== useEditor.getState().projectGeneration) return
      this.pendingLutRedraw = false
      if (loaded) this.lastRenderedState = null
    })
  }

  /**
   * Applies an adjustment-layer clip (LUT stack + filter effects) to the
   * current contents of the target canvas — i.e. everything already drawn
   * below it. Returns true when a LUT is still loading.
   */
  private applyAdjustmentLayer(
    ctx: CanvasRenderingContext2D,
    target: HTMLCanvasElement,
    clip: Clip,
    time = useEditor.getState().playhead,
  ): boolean {
    const { stack, pending } = this.buildLutStack(clip, time)
    const effects = this.effectsForRender(clip, time)
    const effectFilter = effectFilterString(effects)

    // A spatial matte requires grading an isolated copy, then compositing the
    // graded pixels back through the mask. Without a mask we retain the fast
    // in-place path below.
    if (clip.adjustmentMask && (stack.length > 0 || effectFilter || hasPixelGrade(effects) || hasNg(effects) || hasClipFxLayers(effects))) {
      const graded = this.takeScratch()
      const gctx = graded.getContext('2d')!
      try {
        gctx.drawImage(target, 0, 0)
        if (effectFilter) {
          gctx.save()
          gctx.setTransform(1, 0, 0, 1, 0, 0)
          gctx.filter = effectFilter
          gctx.globalAlpha = 1
          gctx.globalCompositeOperation = 'source-over'
          gctx.drawImage(target, 0, 0)
          gctx.restore()
        }
        if (stack.length) applyLutStackToCanvas(graded, stack)
        if (hasPixelGrade(effects)) applyPixelGrade(graded, effects!, Math.round(time * 24))
        if (effects && hasNg(effects)) applyGlitchNG(graded, effects, time)
        if (hasClipFxLayers(effects)) applyClipFxLayers(graded, effects!, time)
        this.applyAdjustmentMask(graded, clip.adjustmentMask)
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.filter = 'none'
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
        ctx.drawImage(graded, 0, 0)
        ctx.restore()
      } finally {
        this.releaseScratch(graded)
      }
      applyLightComposite(ctx, this.width, this.height, effects)
      return pending
    }

    // filter effects (blur/brightness/...): filtered self-draw over the canvas
    if (effectFilter) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.filter = effectFilter
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(target, 0, 0)
      ctx.restore()
    }
    if (stack.length) applyLutStackToCanvas(target, stack)
    this.finishAdjustment(ctx, target, effects, time)
    return pending
  }

  private finishAdjustment(ctx: CanvasRenderingContext2D, target: HTMLCanvasElement, effects: ClipEffect | undefined, time: number) {
    if (!effects) return
    if (hasPixelGrade(effects)) applyPixelGrade(target, effects, Math.round(time * 24))
    if (hasNg(effects)) applyGlitchNG(target, effects, time)
    if (hasClipFxLayers(effects)) applyClipFxLayers(target, effects, time)
    applyLightComposite(ctx, this.width, this.height, effects)
  }

  /** Temporarily grades the already-composited footage below an audition layer. */
  private applyPreviewAdjustmentLayer(
    ctx: CanvasRenderingContext2D,
    target: HTMLCanvasElement,
    preview: Extract<VisualPreview, { kind: 'adjustment-layer' }>,
    time: number,
  ): boolean {
    const filter = effectFilterString(preview.effect?.blackFlash
      ? { ...preview.effect, flashClock: time - preview.startTime } : preview.effect)
    if (filter) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.filter = filter
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(target, 0, 0)
      ctx.restore()
    }
    let pending = false
    if (preview.lut?.enabled) {
      const lut = resolveLutRef({ builtin: preview.lut.builtin, text: preview.lut.cubeText })
      if (lut) {
        applyLutStackToCanvas(target, [{ lut, intensity: Math.max(0, Math.min(1, preview.lut.intensity)) }])
      } else {
        pending = true
        this.invalidateAfterLutLoad()
      }
    }
    this.finishAdjustment(ctx, target, preview.effect, time)
    return pending
  }

  start() {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    if (!this.sampling) {
      const host = mediaHost()
      const onReady = (event: Event) => {
        // Media events do not bubble. Capture only active decoders; thumbnail
        // and evicted media must not wake an otherwise idle program monitor.
        if (event.target instanceof HTMLVideoElement && this.usedThisFrame.has(event.target)) {
          this.lastRenderedState = null
        }
      }
      host.addEventListener('seeked', onReady, true)
      host.addEventListener('loadeddata', onReady, true)
      this.unsubscribeMediaReady = () => {
        host.removeEventListener('seeked', onReady, true)
        host.removeEventListener('loadeddata', onReady, true)
      }
    }
    // Pause decoded media synchronously with state. Waiting for the next rAF
    // made Space/click pause feel delayed under main-thread load.
    this.unsubscribe = useEditor.subscribe((state, previous) => {
      if (state.projectGeneration !== previous.projectGeneration) {
        committedFrames.delete(this.canvas)
        clearProjectMedia()
        clearProjectLuts()
        this.pendingLutRedraw = false
        this.clearImages()
        this.lastRenderedState = null
        this.usedThisFrame.clear()
        this.clearScratch()
      }
      if (state.playing && !previous.playing) this.last = performance.now()
      if ((!state.playing && previous.playing) || (state.scrubbing && !previous.scrubbing)) {
        videoCache.forEach((video) => video.pause())
        audioCache.forEach((audio) => audio.pause())
      }
    })
    this.raf = requestAnimationFrame(this.loop)
  }

  private loop = (ts: number) => {
    // Timeline/audio clocks follow elapsed time even when rendering drops frames.
    const dt = Math.max(0, (ts - this.last) / 1000)
    this.last = ts
    let frameState = useEditor.getState()
    let time = frameState.playhead
    if (frameState.playing && !frameState.scrubbing) {
      time += dt * frameState.speed
      const auditionEnd = !this.sampling ? frameState.visualPreview?.endTime : undefined
      if (auditionEnd !== undefined && frameState.speed > 0 && time >= auditionEnd) {
        // Keep the temporary look active on the last audition frame so the
        // user can inspect it or Apply it after playback pauses.
        time = auditionEnd
        frameState.setPlayhead(time)
        frameState.pause()
      } else if (time >= frameState.duration) {
        time = frameState.duration
        frameState.setPlayhead(time)
        frameState.pause()
      } else if (time <= 0 && frameState.speed < 0) {
        time = 0
        frameState.setPlayhead(time)
        frameState.pause()
      } else {
        frameState.setPlayhead(time)
      }
      frameState = useEditor.getState()
    }
    const fps = previewRenderFps(frameState.projectFps)
    // Playhead updates are expected during playback and must not bypass the cap.
    const changed = !frameState.playing && frameState !== this.lastRenderedState
    const next = this.sampling ? ts : previewFrameTime(ts, this.lastRender, frameState.playing, changed, fps)
    if (next !== null) {
      const begin = performance.now()
      const presented = this.renderFrame(time, frameState)
      this.lastRender = next
      this.lastRenderedState = frameState
      if (!this.sampling) {
        previewMetrics.frames++
        if (presented) previewMetrics.presented++
        previewMetrics.renderMs = performance.now() - begin
        previewMetrics.width = this.width
        previewMetrics.height = this.height
      }
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  /** Flatten visuals only. Keep original, remapped audio on the live timeline. */
  private syncCachedAudio(st: ReturnType<typeof useEditor.getState>, time: number) {
    const sync = (clip: Clip, at: number, muted: boolean, clampTime = false) => {
      if (muted) return
      if (clip.kind === 'compound') {
        const seq = st.sequences.find(s => s.id === clip.sourceSequenceId)
        const innerTime = remapClipLocal(clip, at - clip.start) + clip.inPoint
        for (const track of seq?.tracks ?? clip.originalChildTracks ?? []) {
          if (track.type === 'video' && track.hidden) continue
          const child = activeClipOnTrack(seq?.clips ?? clip.originalChildClips ?? [], track.id, innerTime)
          if (child) sync(child, innerTime, track.muted)
        }
        return
      }
      const asset = st.assets.find(a => a.id === clip.assetId)
      if (!asset || asset.kind === 'image' || !clip.volume) return
      this.syncElement({ ...asset, kind: 'audio' }, at, clip, true, false, st.speed, clampTime)
    }
    for (const track of st.tracks) {
      if (track.muted || (track.type === 'video' && track.hidden)) continue
      const transition = track.type === 'video' && st.transitions.find(tr =>
        tr.trackId === track.id && tr.enabled && time >= tr.startTime && time <= tr.startTime + tr.duration)
      if (transition) {
        const from = st.clips.find(c => c.id === transition.fromClipId)
        const to = st.clips.find(c => c.id === transition.toClipId)
        if (from && to) {
          sync(from, time, false, true)
          sync(to, time, false, true)
          continue
        }
      }
      const clip = activeClipOnTrack(st.clips, track.id, time)
      if (clip) sync(clip, time, false)
    }
  }

  private renderFrame(time: number, st: ReturnType<typeof useEditor.getState>) {
    if (this.depthBuffers && !st.is3DMode) {
      this.depthBuffers.clear(this.canvas)
      this.depthBuffers = undefined
    }
    const bitmap = !this.sampling && previewBitmap(time, st)
    if (bitmap) {
      this.usedThisFrame.clear()
      this.activeImages.clear()
      this.syncCachedAudio(st, time)
      // A cached camera shot is already projected. The 3D viewport displays it
      // directly, keeping the live video plane untouched for the next edit.
      if (!st.is3DMode) this.ctx.drawImage(bitmap, 0, 0, this.width, this.height)
      committedFrames.delete(this.canvas)
      this.releaseInactiveMedia(st)
      return true
    }
    this.resolvedArtworkRigCache.clear()
    // Low and Medium keep both surfaces CPU-friendly. At higher resolutions
    // only switch the working surface during full-frame pixel adjustments.
    const preview = this.activeVisualPreviewAt(time, st)
    const readback = this.preferReadback || (preview?.kind === 'adjustment-layer' && hasPixelGrade(preview.effect))
      || st.clips.some(clip => clip.kind === 'adjustment' && !clip.hidden && !clip.adjustmentMask
        && time >= clip.start && time < clip.start + clip.duration && hasPixelGrade(clip.effects)
        && st.tracks.some(track => track.id === clip.trackId && !track.hidden))
    if (readback !== this.readbackBuffer) {
      const next = this.createBackBuffer(readback)
      this.backCanvas.width = 0
      this.backCtx = next
      this.backCanvas = next.canvas
      this.readbackBuffer = readback
    }
    const ctx = this.backCtx
    ctx.fillStyle = st.sequenceBackground || '#000000'
    ctx.fillRect(0, 0, this.width, this.height)
    this.usedThisFrame.clear()
    this.activeImages.clear()
    let visualPending = false

    // Standard NLE visual compositing: lower tracks drawn first, higher visual tracks composite on top
    const renderTracks = [...st.tracks].reverse()

    const renderTrackContents = (track: Track, ctx: CanvasRenderingContext2D): boolean => {
      const previewTransition = preview?.kind === 'transition' && preview.transition.trackId === track.id
        ? preview.transition
        : null
      const activeTrans = previewTransition || (st.transitions || []).find(
        (tr) =>
          tr.trackId === track.id &&
          tr.enabled &&
          time >= tr.startTime &&
          time <= tr.startTime + tr.duration,
      )

      if (activeTrans && track.type === 'video') {
        const fromClip = st.clips.find((c) => c.id === activeTrans.fromClipId)
        const toClip = st.clips.find((c) => c.id === activeTrans.toClipId)
        const fromAsset = fromClip ? st.assets.find((a) => a.id === fromClip.assetId) || null : null
        const toAsset = toClip ? st.assets.find((a) => a.id === toClip.assetId) || null : null
        if (fromClip && toClip && (fromAsset || fromClip.textStyle) && (toAsset || toClip.textStyle)) {
          this.drawTransition(
            ctx,
            activeTrans,
            fromClip,
            toClip,
            fromAsset,
            toAsset,
            time,
            st,
            track.muted,
          )
          return false
        }
      }

      const clip = activeClipOnTrack(st.clips, track.id, time)
      if (!clip) return false
      // AE/AM null objects render no pixels — they only control children.
      if (clip.kind === 'null') return false
      // Per-clip blend (watermarks: lighten/splice…). Restored by the
      // caller's save/restore around renderTrackContents.
      ctx.globalCompositeOperation = blendAt(clip, time)

      // Adjustment layer: grades everything already drawn (all tracks below)
      if (clip.kind === 'adjustment' && track.type === 'video') {
        return this.applyAdjustmentLayer(ctx, ctx.canvas, clip, time)
      }

      if (clip.kind === 'drawing' && track.type === 'video') {
        // Converted drawing: strokes render here, in track order, with
        // their original payloads — placement changed, appearance didn't.
        const ids = new Set(clip.drawingStrokeIds || [])
        const sts = (st.drawingStrokes || []).filter((x) => ids.has(x.id))
        if (sts.length > 0) {
          ctx.save()
          ctx.globalAlpha *= Math.max(0, Math.min(1, clip.transform?.opacity ?? 1))
          renderAllPaintLayers(ctx, this.width, this.height, sts, st.paintLayers || [], time, st.projectFps || 30)
          ctx.restore()
        }
        return false
      }

      if (clip.kind === 'compound' && track.type === 'video') {
        this.drawCompoundClip(ctx, clip, time, st, track.muted)
        return false
      }

      const asset = st.assets.find((a) => a.id === clip.assetId)
      if (!asset) {
        if (clip.textStyle && track.type === 'video') this.drawTextClip(ctx, clip, time)
        return false
      }
      const el = this.syncElement(asset, time, clip, st.playing && !st.scrubbing, track.muted, st.speed)
      if (!el) return track.type === 'video'
      if (track.type === 'video') {
        const media = asset.kind === 'video' ? el as HTMLVideoElement : null
        if (media && (media.seeking || media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)) {
          // A slowly seeking overlay must not hold every layer underneath it.
          // During live playback draw its last decodable frame, or let the
          // underlying scene advance until the first frame becomes available.
          // Still, cache, export and ordinary opaque video keep atomic commits.
          if (this.sampling || !st.playing || st.scrubbing || usePerformanceSettings.getState().exporting ||
            ctx.globalCompositeOperation === 'source-over') return true
          if (media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false
        }
        this.drawClip(ctx, el as CanvasImageSource, clip, asset, time)
      }
      return false
    }

    // View-as-layers: strokes stamped while the mode was on composite
    // directly above their topmost active anchor clip, clipped to the
    // union of their anchor clips' view regions. Everything else (mode
    // off, unstamped, converted) keeps the classic on-top pass below.
    const layeredOn = Boolean((st as { viewVideosAsLayers?: boolean }).viewVideosAsLayers)
    const layeredByTrack = new Map<string, { stroke: import('../types').DrawingStroke; rects: { x: number; y: number; w: number; h: number }[] }[]>()
    if (layeredOn) {
      for (const stroke of st.drawingStrokes || []) {
        if (!stroke.layered || stroke.convertedClipId || !stroke.anchorClipIds?.length) continue
        const anchors = stroke.anchorClipIds
          .map((id) => st.clips.find((c) => c.id === id))
          .filter((c): c is NonNullable<typeof c> => Boolean(c) && time >= c!.start && time < c!.start + c!.duration)
        if (anchors.length === 0) continue
        const top = anchors.reduce((a, b) =>
          st.tracks.findIndex((t) => t.id === a.trackId) <= st.tracks.findIndex((t) => t.id === b.trackId) ? a : b,
        )
        const rects = anchors.map((c) => this.clipViewRect(c, st, time)).filter((r): r is NonNullable<typeof r> => Boolean(r))
        if (rects.length === 0) continue
        const list = layeredByTrack.get(top.trackId) || []
        list.push({ stroke, rects })
        layeredByTrack.set(top.trackId, list)
      }
    }

    this.depthBuffers?.begin()
    for (const track of renderTracks) {
      if (this.sampling && track.type === 'audio') continue
      if (track.type === 'video' && track.hidden) continue
      let ctx = this.backCtx
      if (st.is3DMode && track.type === 'video' && track.sceneDepth) {
        const current = activeClipOnTrack(st.clips, track.id, time)
        if (!current && !layeredByTrack.has(track.id) && !st.transitions.some(t =>
          t.trackId === track.id && t.enabled && time >= t.startTime && time <= t.startTime + t.duration) &&
          preview?.kind !== 'transition') continue
        this.depthBuffers ??= new DepthBuffers()
        ctx = this.depthBuffers.layer(track.sceneDepth, this.width, this.height, current ? blendAt(current, time) : 'source-over')
      }
      ctx.save()
      if (renderTrackContents(track, ctx)) visualPending = true
      ctx.restore()
      const layeredHere = layeredByTrack.get(track.id)
      if (layeredHere && layeredHere.length > 0) {
        ctx.save()
        ctx.beginPath()
        for (const item of layeredHere) for (const r of item.rects) ctx.rect(r.x, r.y, r.w, r.h)
        ctx.clip()
        renderAllPaintLayers(ctx, this.width, this.height, layeredHere.map((i) => i.stroke), st.paintLayers || [], time, st.projectFps || 30)
        ctx.restore()
      }

      // Virtual adjustment layer: composite after its anchor track, just like
      // a placed layer, but keep it outside clips/history/project data.
      if (preview?.kind === 'adjustment-layer' && preview.afterTrackId === track.id) {
        if (this.applyPreviewAdjustmentLayer(ctx, ctx.canvas, preview, time)) visualPending = true
      }
    }

    // A temporary title is an overlay audition: draw it above the timeline
    // composite without inserting a clip into any track.
    if (preview?.kind === 'text-clip') {
      this.drawTextClip(ctx, preview.clip, time)
    }

    // Composite Paint Layers & Vector Drawing Strokes (on-top pass:
    // converted strokes render inside their clips; layered strokes were
    // composited in-stack above when the mode is on).
    if (st.drawingStrokes && st.drawingStrokes.length > 0) {
      const topStrokes = st.drawingStrokes.filter(
        (x) => !x.convertedClipId && !(layeredOn && x.layered && x.anchorClipIds?.length),
      )
      if (topStrokes.length > 0) {
        renderAllPaintLayers(ctx, this.width, this.height, topStrokes, st.paintLayers || [], time, st.projectFps || 30)
      }
    }

    // Never flash black while Chromium is decoding a newly requested frame.
    // Commit the complete back buffer atomically once all active visuals are ready.
    if (!visualPending) {
      this.depthBuffers?.commit(this.canvas)
      this.ctx.drawImage(this.backCanvas, 0, 0)
      if (!st.playing && this.width === this.canvas.width && this.height === this.canvas.height && this.sampleVisualsReady()) {
        committedFrames.set(this.canvas, st)
      } else {
        committedFrames.delete(this.canvas)
      }
    } else {
      committedFrames.delete(this.canvas)
    }

    this.releaseInactiveMedia(st)
    return !visualPending
  }

  private releaseInactiveMedia(st: ReturnType<typeof useEditor.getState>) {
    if (this.sampling) {
      pruneIdleMedia(this.samplePool, this.usedThisFrame, releaseMediaElement, 4)
      pruneIdleMedia(this.images, this.activeImages, releaseImage, 4)
      return
    }
    // Pause any media element that is no longer part of the active frame.
    const pause = (m: HTMLMediaElement) => {
      if (!this.usedThisFrame.has(m) && !m.paused) m.pause()
    }
    videoCache.forEach(pause)
    audioCache.forEach(pause)
    const limit = st.previewQuality === 'low' ? 4 : st.previewQuality === 'medium' ? 8 : 16
    pruneIdleMedia(videoCache, this.usedThisFrame, releaseMediaElement, limit)
    pruneIdleMedia(audioCache, this.usedThisFrame, releaseMediaElement, limit)
    pruneIdleMedia(this.images, this.activeImages, releaseImage, limit)
  }

  private drawTransition(
    ctx: CanvasRenderingContext2D,
    trans: Transition,
    fromClip: Clip,
    toClip: Clip,
    fromAsset: MediaAsset | null,
    toAsset: MediaAsset | null,
    time: number,
    st: ReturnType<typeof useEditor.getState>,
    trackMuted: boolean,
  ) {
    const fromEl = fromAsset ? this.syncElement(fromAsset, time, fromClip, st.playing && !st.scrubbing, trackMuted, st.speed, true) : null
    const toEl = toAsset ? this.syncElement(toAsset, time, toClip, st.playing && !st.scrubbing, trackMuted, st.speed, true) : null
    const hasFrom = !!fromEl || !!fromClip.textStyle
    const hasTo = !!toEl || !!toClip.textStyle
    if (!hasFrom && !hasTo) return

    const drawFrom = (context: CanvasRenderingContext2D) => {
      if (fromEl && fromAsset) this.drawClip(context, fromEl as CanvasImageSource, fromClip, fromAsset, time)
      else if (fromClip.textStyle) this.drawTextClip(context, fromClip, time)
    }

    const drawTo = (context: CanvasRenderingContext2D) => {
      if (toEl && toAsset) this.drawClip(context, toEl as CanvasImageSource, toClip, toAsset, time)
      else if (toClip.textStyle) this.drawTextClip(context, toClip, time)
    }

    const progress = clamp((time - trans.startTime) / Math.max(0.001, trans.duration), 0, 1)
    if (isMotionTransition(trans.type)) {
      // A video element can exist before it has a decoded frame. Keep the
      // available side visible while its partner loads or fails to decode.
      const readyFrom = hasFrom && (!(fromEl instanceof HTMLVideoElement) || (!fromEl.error && fromEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA))
      const readyTo = hasTo && (!(toEl instanceof HTMLVideoElement) || (!toEl.error && toEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA))
      if (!readyFrom && !readyTo) return
      if (!readyTo || (readyFrom && progress <= 0)) return drawFrom(ctx)
      if (!readyFrom || progress >= 1) return drawTo(ctx)
      const from = this.takeScratch(), to = this.takeScratch()
      try {
        drawFrom(from.getContext('2d')!)
        drawTo(to.getContext('2d')!)
        drawMotionTransition(ctx, trans.type, progress, from, to)
      } finally {
        this.releaseScratch(from)
        this.releaseScratch(to)
      }
      return
    }
    // Pillar-deep families (350 generated presets) + the reworked legacy glitch
    const pillarDef = PILLAR_DEF_BY_TYPE[trans.type]
    if (pillarDef) {
      drawPillarFamily(pillarDef.family, {
        ctx, width: this.width, height: this.height, p: progress, params: pillarDef.params,
        drawFrom, drawTo, hasFrom, hasTo,
        takeScratch: () => this.takeScratch(), releaseScratch: (c) => this.releaseScratch(c),
      })
      return
    }
    if (trans.type === 'glitch') {
      drawPillarFamily('glitch', {
        ctx, width: this.width, height: this.height, p: progress,
        params: { style: 'slice', intensity: 0.8, scan: 0.3, static: 0.4, seed: 7 },
        drawFrom, drawTo, hasFrom, hasTo,
        takeScratch: () => this.takeScratch(), releaseScratch: (c) => this.releaseScratch(c),
      })
      return
    }

    ctx.save()
    switch (trans.type) {
      case 'cross_dissolve': {
        if (hasFrom) {
          ctx.save()
          ctx.globalAlpha = 1 - progress
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'dip_to_black': {
        if (progress < 0.5) {
          if (hasFrom) {
            ctx.save()
            ctx.globalAlpha = 1 - progress * 2
            drawFrom(ctx)
            ctx.restore()
          }
        } else {
          if (hasTo) {
            ctx.save()
            ctx.globalAlpha = (progress - 0.5) * 2
            drawTo(ctx)
            ctx.restore()
          }
        }
        break
      }
      case 'dip_to_white': {
        if (progress < 0.5) {
          if (hasFrom) drawFrom(ctx)
          ctx.fillStyle = `rgba(255, 255, 255, ${progress * 2})`
          ctx.fillRect(0, 0, this.width, this.height)
        } else {
          if (hasTo) drawTo(ctx)
          ctx.fillStyle = `rgba(255, 255, 255, ${(1 - progress) * 2})`
          ctx.fillRect(0, 0, this.width, this.height)
        }
        break
      }
      case 'wipe_left': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(this.width * (1 - progress), 0, this.width * progress, this.height)
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'wipe_right': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, 0, this.width * progress, this.height)
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'slide_left': {
        if (hasFrom) {
          ctx.save()
          ctx.translate(-progress * this.width, 0)
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.translate((1 - progress) * this.width, 0)
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'slide_right': {
        if (hasFrom) {
          ctx.save()
          ctx.translate(progress * this.width, 0)
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.translate(-(1 - progress) * this.width, 0)
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'zoom': {
        if (hasFrom) {
          ctx.save()
          const s = 1.0 + progress * 0.4
          ctx.translate(this.width / 2, this.height / 2)
          ctx.scale(s, s)
          ctx.translate(-this.width / 2, -this.height / 2)
          ctx.globalAlpha = 1 - progress
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          const s = 1.4 - progress * 0.4
          ctx.translate(this.width / 2, this.height / 2)
          ctx.scale(s, s)
          ctx.translate(-this.width / 2, -this.height / 2)
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'zoom_out': {
        if (hasFrom) {
          ctx.save()
          const s = 1.0 - progress * 0.45
          ctx.translate(this.width / 2, this.height / 2)
          ctx.scale(s, s)
          ctx.translate(-this.width / 2, -this.height / 2)
          ctx.globalAlpha = 1 - progress
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          const s = 0.55 + progress * 0.45
          ctx.translate(this.width / 2, this.height / 2)
          ctx.scale(s, s)
          ctx.translate(-this.width / 2, -this.height / 2)
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'film_dissolve': {
        if (hasFrom) { ctx.save(); ctx.globalAlpha = Math.pow(1 - progress, 1.4); drawFrom(ctx); ctx.restore() }
        if (hasTo) { ctx.save(); ctx.globalAlpha = Math.pow(progress, 0.7); drawTo(ctx); ctx.restore() }
        break
      }
      case 'additive_dissolve': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'blur_dissolve': {
        const blurPx = Math.round(Math.sin(progress * Math.PI) * 22)
        if (hasFrom) {
          ctx.save()
          ctx.filter = `blur(${Math.round(progress * 22)}px)`
          ctx.globalAlpha = 1 - progress
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.filter = `blur(${Math.round((1 - progress) * 22)}px)`
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        void blurPx
        break
      }
      case 'light_leak': {
        if (hasFrom) { ctx.save(); ctx.globalAlpha = 1 - progress * 0.6; drawFrom(ctx); ctx.restore() }
        if (hasTo) { ctx.save(); ctx.globalAlpha = 0.4 + progress * 0.6; drawTo(ctx); ctx.restore() }
        const g = ctx.createRadialGradient(this.width * 0.3, this.height * 0.25, 10, this.width * 0.3, this.height * 0.25, this.width * 0.75)
        const a = Math.sin(progress * Math.PI) * 0.65
        g.addColorStop(0, `rgba(255, 214, 150, ${a})`)
        g.addColorStop(0.5, `rgba(255, 140, 60, ${a * 0.55})`)
        g.addColorStop(1, 'rgba(255, 120, 40, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, this.width, this.height)
        break
      }
      case 'wipe_up': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, this.height * (1 - progress), this.width, this.height * progress)
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'wipe_down': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, 0, this.width, this.height * progress)
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'slide_up': {
        if (hasFrom) { ctx.save(); ctx.translate(0, -progress * this.height); drawFrom(ctx); ctx.restore() }
        if (hasTo) { ctx.save(); ctx.translate(0, (1 - progress) * this.height); drawTo(ctx); ctx.restore() }
        break
      }
      case 'slide_down': {
        if (hasFrom) { ctx.save(); ctx.translate(0, progress * this.height); drawFrom(ctx); ctx.restore() }
        if (hasTo) { ctx.save(); ctx.translate(0, -(1 - progress) * this.height); drawTo(ctx); ctx.restore() }
        break
      }
      case 'whip_left':
      case 'whip_right': {
        const dir = trans.type === 'whip_left' ? -1 : 1
        const blurPx = Math.max(0, Math.round(Math.sin(progress * Math.PI) * 26))
        if (hasFrom) {
          ctx.save()
          ctx.filter = `blur(${blurPx}px)`
          ctx.translate(dir * -progress * this.width, 0)
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.filter = `blur(${blurPx}px)`
          ctx.translate(dir * (1 - progress) * this.width, 0)
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'clock_wipe':
      case 'pinwheel': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          const cx = this.width / 2, cy = this.height / 2
          const blades = trans.type === 'pinwheel' ? 2 : 1
          ctx.save()
          ctx.beginPath()
          for (let b = 0; b < blades; b++) {
            const start = -Math.PI / 2 + (b * Math.PI * 2) / blades
            ctx.moveTo(cx, cy)
            ctx.arc(cx, cy, Math.max(this.width, this.height), start, start + (progress * Math.PI * 2) / blades)
            ctx.closePath()
          }
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'checker_wipe': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          const cols = 8, rows = 5
          const cw = this.width / cols, ch = this.height / rows
          ctx.save()
          ctx.beginPath()
          for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
              const parity = (x + y) % 2
              const lp = Math.max(0, Math.min(1, progress * 2 - parity))
              if (lp <= 0) continue
              const insetX = (cw * (1 - lp)) / 2, insetY = (ch * (1 - lp)) / 2
              ctx.rect(x * cw + insetX, y * ch + insetY, cw - insetX * 2, ch - insetY * 2)
            }
          }
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'blinds_h':
      case 'blinds_v': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          const bands = trans.type === 'blinds_h' ? 6 : 9
          ctx.save()
          ctx.beginPath()
          for (let i = 0; i < bands; i++) {
            if (trans.type === 'blinds_h') {
              const bh = this.height / bands
              ctx.rect(0, i * bh, this.width, bh * progress)
            } else {
              const bw = this.width / bands
              ctx.rect(i * bw, 0, bw * progress, this.height)
            }
          }
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'barn_doors': {
        if (hasTo) drawTo(ctx)
        if (hasFrom) {
          // Each door is half the frame sliding outward; the clip region is
          // the door's CURRENT screen rect, so a gap opens in the middle.
          const halfW = this.width / 2
          const doorW = halfW * (1 - progress)
          ctx.save()
          ctx.beginPath(); ctx.rect(0, 0, doorW, this.height); ctx.clip()
          ctx.translate(-progress * halfW, 0)
          drawFrom(ctx)
          ctx.restore()
          ctx.save()
          ctx.beginPath(); ctx.rect(this.width - doorW, 0, doorW, this.height); ctx.clip()
          ctx.translate(progress * halfW, 0)
          drawFrom(ctx)
          ctx.restore()
        }
        break
      }
      case 'center_split': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(this.width / 2 - (progress * this.width) / 2, 0, progress * this.width, this.height)
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'page_turn': {
        if (hasTo) drawTo(ctx)
        if (hasFrom) {
          const edge = this.width * (1 - progress)
          ctx.save()
          ctx.beginPath(); ctx.rect(0, 0, edge, this.height); ctx.clip()
          drawFrom(ctx)
          ctx.restore()
          const g = ctx.createLinearGradient(edge - 46, 0, edge + 6, 0)
          g.addColorStop(0, 'rgba(0,0,0,0)')
          g.addColorStop(1, 'rgba(0,0,0,0.45)')
          ctx.fillStyle = g
          ctx.fillRect(Math.max(0, edge - 46), 0, 52, this.height)
        }
        break
      }
      case 'iris_circle':
      case 'iris_diamond':
      case 'iris_box': {
        if (hasFrom) drawFrom(ctx)
        if (hasTo) {
          const cx = this.width / 2, cy = this.height / 2
          ctx.save()
          ctx.beginPath()
          if (trans.type === 'iris_circle') {
            ctx.arc(cx, cy, progress * Math.max(this.width, this.height) * 0.72, 0, Math.PI * 2)
          } else if (trans.type === 'iris_diamond') {
            const rx = progress * this.width * 0.72, ry = progress * this.height * 0.72
            ctx.moveTo(cx, cy - ry); ctx.lineTo(cx + rx, cy); ctx.lineTo(cx, cy + ry); ctx.lineTo(cx - rx, cy); ctx.closePath()
          } else {
            ctx.rect(cx - (progress * this.width) / 2, cy - (progress * this.height) / 2, progress * this.width, progress * this.height)
          }
          ctx.clip()
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'spin': {
        const cx = this.width / 2, cy = this.height / 2
        if (hasFrom) {
          ctx.save()
          ctx.translate(cx, cy); ctx.rotate(-progress * Math.PI); ctx.scale(1 - progress * 0.6, 1 - progress * 0.6); ctx.translate(-cx, -cy)
          ctx.globalAlpha = 1 - progress
          drawFrom(ctx)
          ctx.restore()
        }
        if (hasTo) {
          ctx.save()
          ctx.translate(cx, cy); ctx.rotate((1 - progress) * Math.PI); ctx.scale(0.4 + progress * 0.6, 0.4 + progress * 0.6); ctx.translate(-cx, -cy)
          ctx.globalAlpha = progress
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'flip_h': {
        const cx = this.width / 2
        if (progress < 0.5) {
          if (hasFrom) {
            ctx.save()
            ctx.translate(cx, 0); ctx.scale(Math.cos(progress * Math.PI), 1); ctx.translate(-cx, 0)
            drawFrom(ctx)
            ctx.restore()
          }
        } else if (hasTo) {
          ctx.save()
          ctx.translate(cx, 0); ctx.scale(Math.cos((1 - progress) * Math.PI), 1); ctx.translate(-cx, 0)
          drawTo(ctx)
          ctx.restore()
        }
        break
      }
      case 'object_arrow_sweep':
      case 'object_shell_whip':
      case 'object_payphone_orbit':
      case 'object_concrete_shatter': {
        const from=this.takeScratch(),to=this.takeScratch()
        try {
          for(const canvas of [from,to]){const x=canvas.getContext('2d')!;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,canvas.width,canvas.height)}
          if(hasFrom)drawFrom(from.getContext('2d')!)
          if(hasTo)drawTo(to.getContext('2d')!)
          drawObjectTransition(ctx,this.width,this.height,trans.type,progress,from,to,trans.parameters||{})
        } finally {this.releaseScratch(from);this.releaseScratch(to)}
        break
      }
      case 'device_phone':
      case 'device_monitor':
      case 'device_laptop':
      case 'device_tv':
      case 'device_tv_crt_knobs':
      case 'device_tv_crt_silver': {
        // 3D device flies in with the incoming clip live on its screen, then
        // the screen expands to the full frame: a true 3D→2D handoff.
        const kind: DeviceKind = trans.type === 'device_phone' ? 'phone' : trans.type === 'device_monitor' ? 'monitor' : trans.type === 'device_laptop' ? 'laptop' : 'tv'
        const inverse = trans.parameters?.motion === 'pullback'
        const deviceRig = rigAt(kind, progress, trans.parameters?.motion)
        if (inverse) {
          if (hasTo) { ctx.save(); ctx.globalAlpha *= 1-deviceRig.fill; drawTo(ctx); ctx.restore() }
        } else if (hasFrom) {
          // A transparent incoming clip must reveal the tracks beneath, not
          // leave the outgoing frame stranded behind its transparent pixels.
          ctx.save(); ctx.globalAlpha *= 1-deviceRig.fill; drawFrom(ctx); ctx.restore()
        }
        if ((inverse && hasFrom) || (!inverse && hasTo)) {
          const scr = this.takeScratch(), sctx = scr.getContext('2d')!
          sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, scr.width, scr.height)
          if(inverse)drawFrom(sctx);else drawTo(sctx)
          ctx.save()
          if(inverse)ctx.globalAlpha *= Math.min(1, Math.max(0, (1-progress)/.18))
          drawDeviceScene(ctx, this.width, this.height, kind, deviceRig, scr, {...trans.parameters,model:trans.parameters?.model||defaultDeviceModel(trans.type)})
          ctx.restore(); this.releaseScratch(scr)
        }
        break
      }
      default: {
        if (hasFrom) drawFrom(ctx)
        break
      }
    }
    ctx.restore()
  }

  /** Live preview: shared per-asset pool. Sampling: dedicated muted elements. */
  private pickVideo(asset: MediaAsset): HTMLVideoElement {
    if (!this.sampling) return getVideo(asset)
    let v = this.samplePool.get(asset.id) as HTMLVideoElement | undefined
    if (!v) {
      v = document.createElement('video')
      v.src = asset.url
      v.preload = 'auto'
      v.muted = true
      v.playsInline = true
      v.loop = false
      mediaHost().appendChild(v)
      this.samplePool.set(asset.id, v)
    }
    if (v.getAttribute('src') !== asset.url) { v.pause(); v.src = asset.url }
    return v
  }

  private pickAudio(asset: MediaAsset): HTMLAudioElement {
    if (!this.sampling) return getAudio(asset)
    let a = this.samplePool.get(asset.id) as HTMLAudioElement | undefined
    if (!a) {
      a = document.createElement('audio')
      a.src = asset.url
      a.preload = 'auto'
      a.muted = true
      a.loop = false
      mediaHost().appendChild(a)
      this.samplePool.set(asset.id, a)
    }
    if (a.getAttribute('src') !== asset.url) { a.pause(); a.src = asset.url }
    return a
  }

  /** Sample an entire sequence without moving the editor playhead. */
  public renderPreviewSample(snapshot: ReturnType<typeof useEditor.getState>) {
    if (!this.sampling || snapshot.playing) throw new Error('Expected a paused sampling engine.')
    return this.renderFrame(snapshot.playhead, snapshot) && this.sampleVisualsReady()
  }

  public renderClipTile(
    clip: Clip,
    time: number,
    st: ReturnType<typeof useEditor.getState> = useEditor.getState(),
  ): boolean {
    const ctx = this.backCtx
    // Trim only between samples, after every active compound layer is known.
    pruneIdleMedia(this.samplePool, this.usedThisFrame, releaseMediaElement, 4)
    pruneIdleMedia(this.images, this.activeImages, releaseImage, 4)
    this.activeImages.clear()
    this.usedThisFrame.clear()
    ctx.filter = 'none'
    ctx.fillStyle = st.sequenceBackground || '#000000'
    ctx.fillRect(0, 0, this.width, this.height)
    if (clip.kind === 'compound') {
      this.drawCompoundClip(ctx, clip, time, st, true)
      return true
    }
    const asset = st.assets.find((a) => a.id === clip.assetId)
    if (!asset) {
      if (clip.textStyle) {
        this.drawTextClip(ctx, clip, time)
        return true
      }
      return false
    }
    if (asset.kind === 'audio') return false
    const el = this.syncElement(asset, time, clip, false, true, 1, true)
    if (!el) return false
    this.drawClip(ctx, el as CanvasImageSource, clip, asset, time)
    return true
  }

  public sampleCanvas(): HTMLCanvasElement {
    return this.backCanvas
  }

  public sampleElements(): HTMLMediaElement[] {
    return [...this.usedThisFrame]
  }

  public sampleVisualsReady(): boolean {
    if (this.pendingLutRedraw) return false
    for (const image of this.activeImages) {
      if (!image.complete || !image.naturalWidth) return false
    }
    for (const element of this.usedThisFrame) {
      if (element instanceof HTMLVideoElement && (element.seeking || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)) return false
    }
    return true
  }

  private clearImages() {
    this.images.forEach(releaseImage)
    this.images.clear()
    this.activeImages.clear()
  }

  // Limit repeated downscaling of multi-megapixel JPEG backgrounds during
  // motion. Budget the total area so four small layers do not continuously
  // evict one another. Six million RGBA pixels cost at most 24 MB.
  private playbackPhoto(image: HTMLImageElement) {
    const existing = this.smallPhotos.get(image)
    if (existing) {
      this.smallPhotos.delete(image)
      this.smallPhotos.set(image, existing)
      return existing
    }
    const w = image.naturalWidth, h = image.naturalHeight
    const scale = 2 * Math.max(this.width / w, this.height / h)
    const width = Math.ceil(w * scale), height = Math.ceil(h * scale)
    if (scale >= .8 || width * height > 2_000_000) return image
    let required = width * height
    for (const photo of this.smallPhotos.values()) required += photo.width * photo.height
    for (const [key, photo] of this.smallPhotos) {
      if (required <= 6_000_000 && this.smallPhotos.size < 12) break
      if (this.activeImages.has(key)) continue
      required -= photo.width * photo.height
      photo.width = 0
      this.smallPhotos.delete(key)
    }
    if (required > 6_000_000 || this.smallPhotos.size >= 12) return image
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return image
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    this.smallPhotos.set(image, canvas)
    return canvas
  }

  /** Load only the plates and cutouts the composition actually uses. */
  private imageFor(url: string): HTMLImageElement {
    const cached = this.images.get(url)
    const image = cached ?? new Image()
    if (cached) {
      this.images.delete(url)
    } else {
      image.onload = () => {
        if (this.activeImages.has(image)) this.lastRenderedState = null
      }
      image.src = url
    }
    this.images.set(url, image)
    this.activeImages.add(image)
    return image
  }

  private seekTo(el: HTMLMediaElement, target: number, tolerance: number) {
    const clamped = Math.max(0, target)
    if (el.seeking || Math.abs(el.currentTime - clamped) <= tolerance) return
    try {
      // The seeked event wakes the monitor at the latest playhead, coalescing
      // rapid scrubs instead of restarting an in-progress seek.
      el.currentTime = clamped
    } catch {
      /* metadata may not be ready yet; the next frame retries */
    }
  }

  private syncElement(
    asset: MediaAsset,
    time: number,
    clip: Clip,
    playing: boolean,
    trackMuted: boolean,
    speed: number,
    allowClamping = false,
  ): HTMLVideoElement | HTMLAudioElement | HTMLImageElement | null {
    if (asset.kind === 'image') {
      const sequence = asset.imageSequence
      if (sequence?.frames?.length) {
        const sourceTime = Math.max(0, clip.inPoint + remapClipLocal(clip, time - clip.start))
        let frameIndex = 0
        let end = sequence.frames.length
        while (frameIndex + 1 < end) {
          const mid = Math.floor((frameIndex + end) / 2)
          if (sequence.frames[mid].time <= sourceTime) frameIndex = mid
          else end = mid
        }
        const img = this.imageFor(sequence.frames[frameIndex].url)
        const next = sequence.frames[frameIndex + Math.sign(speed)]
        if (playing && next) this.imageFor(next.url)
        if (!img.complete || img.naturalWidth === 0) return null
        return img
      }
      const img = this.imageFor(asset.url)
      if (!img.complete || img.naturalWidth === 0) return null
      return img
    }
    const el = (asset.kind === 'video'
      ? this.pickVideo(asset)
      : this.pickAudio(asset)) as HTMLVideoElement | HTMLAudioElement
    const rawTarget = clip.inPoint + remapClipLocal(clip, time - clip.start)
    const srcDur = asset.duration || (el as HTMLVideoElement).duration || 0
    if (!allowClamping && (rawTarget < -0.05 || rawTarget > srcDur + 0.05)) return null
    const target = clamp(rawTarget, 0, Math.max(0, srcDur))
    const usingProxy = asset.kind === 'video' && !this.sampling && proxySource(asset, needsOriginalMedia()) !== asset.url
    if (usingProxy) this.syncElement({ ...asset, kind: 'audio' }, time, clip, playing, trackMuted, speed, allowClamping)
    const muted = this.sampling || trackMuted || usingProxy || clip.volume === 0
    if (el.muted !== muted) el.muted = muted
    if (el.volume !== clip.volume) el.volume = clip.volume
    // HTMLMediaElement does not support negative playbackRate reliably.
    // Reverse transport is driven by the canvas clock and seeks decoded media.
    const curved = playing && speed > 0 && !!clip.speedCurve && clip.speedCurve !== 'linear'
    const rate = curved ? curvePlaybackRate(clip, time - clip.start, speed, target - el.currentTime) : Math.abs(speed)
    if (rate > 0 && el.playbackRate !== rate) el.playbackRate = rate
    this.usedThisFrame.add(el)

    if (playing && speed > 0 && rate > 0) {
      if (el.paused) {
        this.seekTo(el, target, 0.04)
        el.play().catch(() => {})
      } else if (el.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        // Keep the initial decode alive. Repeated seeks before loadeddata
        // can restart the decoder on every tick in WebKitGTK.
        this.seekTo(el, target, curved ? .09 : .18)
      }
    } else {
      if (!el.paused) el.pause()
      // A 20ms scrub tolerance can repeat a frame at 60/120 fps or in slow motion.
      const exact = asset.kind === 'video' && (this.sampling || usePerformanceSettings.getState().fullSizeStill)
      // WebM commonly rounds presentation timestamps to the nearest ms.
      // In Chromium, adding half a millisecond still repeated frames in a
      // 24 fps ramp. Seek just inside the new frame by one timestamp tick.
      // Offset only the decoder request, never effect or transition clocks.
      const sample = exact ? Math.min(target + 0.0011, Math.max(0, srcDur - 0.0001)) : target
      this.seekTo(el, sample, exact ? 0.00001 : 0.02)
    }
    return el
  }

  private drawTextClip(
    ctx: CanvasRenderingContext2D,
    clip: Clip,
    time = useEditor.getState().playhead,
    skipLutIsolation = false,
  ) {
    if (!clip.textStyle) return
    const effNow = this.effectsForRender(clip, time)
    if (!skipLutIsolation && (clip.adjustment?.luts?.some(l => l.enabled) || this.hasPreviewLutFor(clip, time) ||
      clip.mask?.enabled || clip.patch || clip.adjustmentMask || hasNg(effNow) || hasPixelGrade(effNow) || hasClipFxLayers(effNow))) {
      const scratch = this.takeScratch()
      const octx = scratch.getContext('2d')!
      this.drawTextClip(octx, clip, time, true)
      const { stack } = this.buildLutStack(clip, time)
      this.gradeClip(scratch, stack, effNow, time)
      let output = scratch
      let clean: HTMLCanvasElement | null = null
      if (clip.adjustmentMask) {
        clean = this.takeScratch()
        const cleanClip: Clip = { ...clip, effects: undefined, fxInstances: undefined, adjustment: undefined, adjustmentMask: undefined, mask: undefined }
        this.drawTextClip(clean.getContext('2d')!, cleanClip, time, true)
        this.applyAdjustmentMask(scratch, clip.adjustmentMask)
        this.applyAdjustmentMask(clean, { ...clip.adjustmentMask, inverted: !clip.adjustmentMask.inverted })
        clean.getContext('2d')!.drawImage(scratch, 0, 0)
        output = clean
      }
      this.finishClip(output, clip, time)
      ctx.drawImage(output, 0, 0)
      if (clean) this.releaseScratch(clean)
      this.releaseScratch(scratch)
      return
    }
    ctx.save()
    this.applyParentWorld(ctx, clip, time)
    applyClipFilter(ctx, effNow)
    const evalT = evalClipPfx(clip, time)
    ctx.globalAlpha *= Math.max(0, Math.min(1, evalT.opacity ?? clip.transform.opacity))

    const cx = this.width / 2 + evalT.x * (this.width / PW)
    const cy = this.height / 2 + evalT.y * (this.height / PH)

    const t = clip.textStyle
    const scaleFactor = this.width / PW
    // Font sizes are project pixels. A screen-pixel minimum made captions
    // wider in low-resolution previews than in the exported frame.
    const fontSize = Math.max(1, (t.fontSize || 48) * scaleFactor)
    const fontFamily = t.fontFamily || 'sans-serif'
    // Quote single family names (imported fonts often contain spaces);
    // comma stacks like "Georgia, serif" are already valid as-is.
    const generic = /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-(?:sans-serif|serif|monospace|rounded))$/i.test(fontFamily)
    const fam = generic || fontFamily.includes(',') ? fontFamily : `"${fontFamily.replace(/"/g, '')}"`
    ctx.font = `${t.bold ? 'bold ' : ''}${t.italic ? 'italic ' : ''}${fontSize}px ${fam}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Text Randomizer (Alight Motion effects method): glyphs scramble with
    // a per-frame seeded RNG and settle left-to-right into the real text.
    let displayText = t.text || ''
    if (t.randomizer && t.randomizer.untilSec > 0) {
      const local = Math.max(0, time - clip.start)
      if (local < t.randomizer.untilSec) {
        const charset = t.randomizer.charset || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&@$'
        const frame = Math.floor(local * 30)
        const progress = local / t.randomizer.untilSec
        let rngState = (t.randomizer.seed * 2654435761 + frame * 97) >>> 0 || 1
        const rnd = () => { rngState ^= rngState << 13; rngState ^= rngState >>> 17; rngState ^= rngState << 5; return (rngState >>> 0) / 4294967295 }
        const chars = [...displayText]
        const settleAt = progress * 1.3 // settle front runs ahead of progress
        let pos = 0
        displayText = chars.map((ch) => {
          const idx = pos++
          if (ch === ' ' || ch === '\n') return ch
          const settled = idx / Math.max(1, chars.length) < settleAt && rnd() < progress + 0.25
          return settled ? ch : charset[Math.floor(rnd() * charset.length)]
        }).join('')
      }
    }
    const lines = displayText.split('\n')
    const lineHeight = fontSize * 1.3
    const tracking = (t.letterSpacing || 0) * scaleFactor

    let maxLineW = 0
    for (const line of lines) {
      const w = ctx.measureText(line).width + Math.max(0, line.length - 1) * tracking
      if (w > maxLineW) maxLineW = w
    }

    const padX = 24 * scaleFactor
    const padY = 16 * scaleFactor
    const totalH = lines.length * lineHeight
    const boxW = maxLineW + padX * 2
    const boxH = totalH + padY * 2

    // Pivot about the text box (same anchor semantics as media clips).
    ctx.translate(cx, cy)
    const pvx = (evalT.pivotX - 0.5) * boxW
    const pvy = (evalT.pivotY - 0.5) * boxH
    ctx.translate(pvx, pvy)
    ctx.rotate((evalT.rotationZ * Math.PI) / 180)
    applyRotationXY(ctx, evalT.rotationX, evalT.rotationY)
    ctx.scale(evalT.scaleX, evalT.scaleY)
    ctx.translate(-pvx, -pvy)

    // Background pill if configured
    if (t.backgroundColor && t.backgroundColor !== 'transparent') {
      ctx.fillStyle = t.backgroundColor
      const radius = 8 * scaleFactor
      ctx.beginPath()
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, radius)
      } else {
        ctx.rect(-boxW / 2, -boxH / 2, boxW, boxH)
      }
      ctx.fill()
    }

    // Glow / shadow (Photoshop model): outward glow takes the shadow slot;
    // an outer (drop) shadow takes it when there is no outward glow; inward
    // glow / inner shadow are composited inside the glyphs further below.
    const hexA = (hex: string, a: number) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
      if (!m) return hex
      const n = parseInt(m[1], 16)
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a))})`
    }
    const glowActive = !!(t.glowColor && (t.glowBlur || 0) > 0)
    const glowInward = glowActive && t.glowMode === 'inward'
    const shadowInner = t.shadowMode === 'inner'
    const needsInner = glowInward || shadowInner
    if (glowActive && !glowInward) {
      ctx.shadowColor = t.glowColor as string
      ctx.shadowBlur = (t.glowBlur || 18) * scaleFactor
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = 0
    } else if (t.shadowMode === 'outer') {
      ctx.shadowColor = hexA(t.shadowColor || '#000000', t.shadowOpacity ?? 0.6)
      ctx.shadowBlur = (t.shadowBlur ?? 8) * scaleFactor
      ctx.shadowOffsetX = (t.shadowOffsetX ?? 3) * scaleFactor
      ctx.shadowOffsetY = (t.shadowOffsetY ?? 3) * scaleFactor
    } else if (t.shadowMode === 'none' || t.shadowMode === 'inner' || glowActive) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0)'
      ctx.shadowBlur = 0
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = 0
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)'
      ctx.shadowBlur = 10 * scaleFactor
      ctx.shadowOffsetX = 2 * scaleFactor
      ctx.shadowOffsetY = 2 * scaleFactor
    }

    // Board T ("omega change"): per-character-range overrides with their OWN
    // keyframes (CapCut sub-range editing). Ranges may overlap; later wins.
    const ranges = (t as unknown as { charRanges?: CharRange[] }).charRanges
    const localT = Math.max(0, time - clip.start)
    const lineStarts: number[] = []
    { let acc = 0; for (const ln of lines) { lineStarts.push(acc); acc += ln.length + 1 } }
    const charAt = (gpos: number) => {
      if (!ranges || !ranges.length) return null
      const st: Record<string, unknown> = {}
      let ks: Record<string, { t: number; v: number | string; interp?: string; params?: unknown }[]> = {}
      let hit = false
      for (const r of ranges) if (gpos >= r.start && gpos < r.end) {
        hit = true
        Object.assign(st, r.style || {})
        if (r.keys) ks = { ...ks, ...r.keys }
      }
      if (!hit) return null
      const has = (p: string) => st[p] != null || !!ks[p]
      return {
        color: st.color || ks.color ? evalColorKeys(ks.color as never, localT, String(st.color ?? t.color ?? '#ffffff')) : undefined,
        fontSize: has('fontSize') ? evalNumKeys(ks.fontSize as never, localT, Number(st.fontSize ?? t.fontSize ?? 0)) : undefined,
        opacity: has('opacity') ? evalNumKeys(ks.opacity as never, localT, Number(st.opacity ?? 1)) : undefined,
        spacing: has('letterSpacing') ? evalNumKeys(ks.letterSpacing as never, localT, Number(st.letterSpacing ?? 0)) : undefined,
      }
    }
    // Draw text lines (per-glyph when tracking/stroke needs it)
    ctx.fillStyle = t.color || '#ffffff'
    // Text Transform (AM panel: Start % / End % / Phase %) — per-char reveal sweep.
    // Phase 100 = fully revealed (default); keyframe/patch phase 0→100 sweeps chars.
    const ttPhase = effNow?.textTransformPhase
    const ttActive = ttPhase !== undefined && ttPhase < 99.999
    const totalChars = Math.max(1, [...(t.text ?? '')].length)
    const ttQ = (gi: number): number => {
      if (!ttActive || ttPhase === undefined) return 1
      const g = totalChars <= 1 ? 0 : Math.min(1, gi / (totalChars - 1))
      const s0 = (effNow!.textTransformStart ?? 0) / 100
      const s1 = Math.max(s0 + 0.02, (effNow!.textTransformEnd ?? 100) / 100)
      const a0 = s0 + g * (s1 - s0)
      const p = ttPhase / 100
      return Math.max(0, Math.min(1, (p * 1.12 - a0) / 0.12))
    }
    const startY = -(lines.length - 1) * (lineHeight / 2)
    const drawLine = (c2: CanvasRenderingContext2D, line: string, y: number, gstart = 0) => {
      const csArr = ranges && ranges.length ? [...line].map((_, ci) => charAt(gstart + ci)) : null
      if (!tracking && !t.strokeWidth && !csArr && !ttActive) { c2.fillText(line, 0, y); return }
      const chars = [...line]
      const widths = chars.map((ch) => c2.measureText(ch).width)
      const extra = csArr ? csArr.map((cs) => (cs && cs.spacing ? cs.spacing * scaleFactor : 0)) : chars.map(() => 0)
      const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, line.length - 1) * tracking + extra.reduce((a, b) => a + b, 0)
      let x = -total / 2
      ;chars.forEach((ch, ci) => {
        const cs = csArr ? csArr[ci] : null
        const tq = ttQ(gstart + ci)
        if (!t.strokeOnly) {
          if (cs && (cs.color || cs.fontSize || cs.opacity)) {
            c2.save()
            if (cs.opacity != null) c2.globalAlpha = Math.max(0, Math.min(1, c2.globalAlpha * cs.opacity))
            if (cs.color) c2.fillStyle = cs.color
            if (cs.fontSize) c2.font = `${t.bold ? 'bold ' : ''}${t.italic ? 'italic ' : ''}${Math.max(1, cs.fontSize * scaleFactor)}px ${fam}`
            c2.fillText(ch, x + widths[ci] / 2, y)
            c2.restore()
          } else if (tq < 1) {
            c2.save()
            c2.globalAlpha *= tq
            c2.fillText(ch, x + widths[ci] / 2, y + (1 - tq) * fontSize * 0.35)
            c2.restore()
          } else c2.fillText(ch, x + widths[ci] / 2, y)
        }
        if (t.strokeWidth && t.strokeColor) {
          c2.save()
          c2.shadowBlur = 0
          c2.strokeStyle = t.strokeColor
          c2.lineWidth = t.strokeWidth * scaleFactor
          c2.strokeText(ch, x + widths[ci] / 2, y)
          c2.restore()
        }
        x += widths[ci] + tracking + extra[ci]
      })
    }
    // RGB-split chromatic fringes (the reference-edit look): tinted glyph
    // silhouettes offset UNDER the main pass so colour fringes ride the edges
    if ((t.chroma || 0) > 0) {
      const co = (t.chroma as number) * scaleFactor
      const fringes: [number, string][] = [[-co, 'rgba(0, 255, 255, 0.8)'], [co, 'rgba(255, 0, 90, 0.8)']]
      for (const [dx, col] of fringes) {
        ctx.save()
        ctx.translate(dx, 0)
        ctx.shadowColor = 'rgba(0, 0, 0, 0)'
        ctx.shadowBlur = 0
        ctx.shadowOffsetX = 0
        ctx.shadowOffsetY = 0
        ctx.fillStyle = col
        lines.forEach((line, i) => drawLine(ctx, line, startY + i * lineHeight))
        ctx.restore()
      }
    }
    const insideBed = t.insideBed
    const insideVideoRef = t.insideVideo
    let insideVideoEl: HTMLVideoElement | HTMLImageElement | null = null
    if (insideVideoRef) {
      const state = useEditor.getState()
      const asset = state.assets.find((item) => item.id === insideVideoRef || item.url === insideVideoRef || item.name === insideVideoRef)
      if (asset && asset.kind !== 'audio') {
        const carrier = { ...clip, assetId: asset.id, inPoint: t.insideSourceOffset ?? 0, volume: 0 }
        // A matte is a duplicated source layer. Give it an independent media
        // element: sharing the main clip's per-asset decoder makes the two
        // layers fight over currentTime whenever their starts/in-points differ.
        const fillAsset = asset.kind === 'video' ? { ...asset, id: `${asset.id}:text-fill:${clip.id}` } : asset
        const element = this.syncElement(fillAsset, time, carrier, state.playing && !state.scrubbing, true, state.speed, true)
        if (element instanceof HTMLImageElement || (element instanceof HTMLVideoElement && element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)) insideVideoEl = element
      }
    }
    if ((insideBed && insideBed !== 'none') || insideVideoEl) {
      // Text crop: faint base glyphs for legibility, then an animated bed or
      // real imported video confined inside the glyph alpha. The inside-only
      // filter reproduces the duplicate → negative → text-matte workflow.
      ctx.save()
      ctx.globalAlpha *= t.insideBaseAlpha ?? 0.28
      lines.forEach((line, i) => drawLine(ctx, line, startY + i * lineHeight, lineStarts[i]))
      ctx.restore()
      const bw = Math.max(2, Math.ceil(boxW)), bh = Math.max(2, Math.ceil(boxH))
      const boff = document.createElement('canvas')
      boff.width = bw; boff.height = bh
      const bctx = boff.getContext('2d')!
      bctx.font = ctx.font; bctx.textAlign = 'center'; bctx.textBaseline = 'middle'
      bctx.translate(bw / 2, bh / 2)
      lines.forEach((line, i) => drawLine(bctx, line, startY + i * lineHeight, lineStarts[i]))
      bctx.setTransform(1, 0, 0, 1, 0, 0)
      bctx.globalCompositeOperation = 'source-atop'
      if (insideVideoEl) {
        const sw = insideVideoEl instanceof HTMLVideoElement ? insideVideoEl.videoWidth : insideVideoEl.naturalWidth
        const sh = insideVideoEl instanceof HTMLVideoElement ? insideVideoEl.videoHeight : insideVideoEl.naturalHeight
        if (sw > 0 && sh > 0) {
          const coverScale = Math.max(bw / sw, bh / sh)
          bctx.save()
          bctx.filter = `${t.insideInvert ? 'invert(1) ' : ''}brightness(${t.insideBrightness ?? 1}) contrast(${t.insideContrast ?? 1}) saturate(${t.insideSaturation ?? 1})`
          bctx.drawImage(insideVideoEl, (bw - sw * coverScale) / 2, (bh - sh * coverScale) / 2, sw * coverScale, sh * coverScale)
          bctx.restore()
        }
      } else if (insideBed) drawReplaceBg(bctx, bw, bh, localT, insideBed as never)
      const ip = t.insideParticle
      if (ip && ip !== 'none') drawParticleFx(bctx, bw, bh, localT, ip as never, (t as unknown as { insideDensity?: number }).insideDensity ?? 0.6, (t as unknown as { insideTint?: string }).insideTint || '#ffffff')
      ctx.drawImage(boff, -bw / 2, -bh / 2)
    } else if (!needsInner) {
      lines.forEach((line, i) => {
        // double-pass for a stronger glow core
        drawLine(ctx, line, startY + i * lineHeight, lineStarts[i])
        if (glowActive && !glowInward) drawLine(ctx, line, startY + i * lineHeight, lineStarts[i])
      })
    } else {
      // Inward effects: render glyphs offscreen, then let blurred shadows of
      // the glyphs fall INSIDE their own alpha ('source-atop'), like
      // Photoshop's Inner Glow / Inner Shadow. Two passes deepen the light.
      const blurPad = Math.ceil(Math.max(glowInward ? (t.glowBlur || 18) : 0, shadowInner ? (t.shadowBlur ?? 8) : 0) * scaleFactor) + 8
      const offW = Math.max(2, Math.ceil(boxW) + blurPad * 2)
      const offH = Math.max(2, Math.ceil(boxH) + blurPad * 2)
      const off = document.createElement('canvas')
      off.width = offW
      off.height = offH
      const octx = off.getContext('2d')!
      octx.font = ctx.font
      octx.textAlign = 'center'
      octx.textBaseline = 'middle'
      octx.fillStyle = ctx.fillStyle
      octx.translate(offW / 2, offH / 2)
      lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight, lineStarts[i]))
      octx.save()
      octx.globalCompositeOperation = 'source-atop'
      if (glowInward) {
        // NOTE: a transparent fill casts no shadow in canvas — the redraw
        // must carry the glow colour at low alpha; 'source-atop' confines
        // fill + shadow to the glyph interior, strongest at the edges.
        octx.shadowColor = t.glowColor as string
        octx.shadowBlur = (t.glowBlur || 18) * scaleFactor
        octx.shadowOffsetX = 0
        octx.shadowOffsetY = 0
        octx.fillStyle = hexA(t.glowColor as string, 0.35)
        lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight))
        lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight))
        lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight))
      }
      if (shadowInner) {
        octx.shadowColor = hexA(t.shadowColor || '#000000', t.shadowOpacity ?? 0.6)
        octx.shadowBlur = (t.shadowBlur ?? 8) * scaleFactor
        octx.shadowOffsetX = (t.shadowOffsetX ?? 3) * scaleFactor
        octx.shadowOffsetY = (t.shadowOffsetY ?? 3) * scaleFactor
        octx.fillStyle = hexA(t.shadowColor || '#000000', 0.18)
        lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight))
        lines.forEach((line, i) => drawLine(octx, line, startY + i * lineHeight))
      }
      octx.restore()
      ctx.drawImage(off, -offW / 2, -offH / 2)
    }

    ctx.restore()
  }

  private resolveLayeredArtworkRigPart(asset: MediaAsset, state: ReturnType<typeof useEditor.getState>) {
    const documentId = getLayeredArtworkInfo(asset)?.documentId
    if (!documentId) return undefined
    const matchingRigs = (state.rigs || []).filter((rig) => (rig.sourceDocumentId || rig.psdDocumentId) === documentId)
    const rig = matchingRigs.find((candidate) => candidate.id === state.activeRigId) ||
      (matchingRigs.length === 1 ? matchingRigs[0] : undefined)
    if (!rig) return undefined

    let partsByAsset = this.resolvedArtworkRigCache.get(rig.id)
    if (!partsByAsset) {
      partsByAsset = new Map<string, RigResolvedPart>()
      for (const resolved of resolveRig(rig)) {
        if (resolved.part.sourceAssetId) partsByAsset.set(resolved.part.sourceAssetId, resolved)
      }
      this.resolvedArtworkRigCache.set(rig.id, partsByAsset)
    }
    const node = partsByAsset.get(asset.id)
    return node ? { rig, node } : undefined
  }

  private drawPsdPuppetLayer(
    ctx: CanvasRenderingContext2D,
    image: CanvasImageSource,
    asset: MediaAsset,
    part: RigPart,
    time: number,
    drawX: number,
    drawY: number,
    drawWidth: number,
    drawHeight: number,
  ): boolean {
    const pins = part.pins || []
    const hasWarp = pins.some((pin) => Math.abs(pin.dx) > 1e-6 || Math.abs(pin.dy) > 1e-6) ||
      (!!part.sway?.enabled && part.sway.distance > 0 && pins.length > 0)
    if (!hasWarp) return false

    const width = Math.max(1, Math.ceil(drawWidth))
    const height = Math.max(1, Math.ceil(drawHeight))
    const surface = this.puppetCanvas || (this.puppetCanvas = document.createElement('canvas'))
    if (surface.width !== width) surface.width = width
    if (surface.height !== height) surface.height = height

    const surfaceContext = surface.getContext('2d')
    if (!surfaceContext) return false
    surfaceContext.setTransform(1, 0, 0, 1, 0, 0)
    surfaceContext.globalAlpha = 1
    surfaceContext.globalCompositeOperation = 'source-over'
    surfaceContext.filter = 'none'
    surfaceContext.imageSmoothingEnabled = true
    surfaceContext.clearRect(0, 0, width, height)

    const imageWidth = (image as HTMLImageElement).naturalWidth || asset.width
    const imageHeight = (image as HTMLImageElement).naturalHeight || asset.height
    drawPuppetWarp(
      surfaceContext,
      image,
      imageWidth,
      imageHeight,
      pins,
      part.sway,
      Math.max(0, time),
      stablePartSeed(part.id),
      { x: 0, y: 0, width: drawWidth, height: drawHeight },
    )
    ctx.drawImage(surface, drawX, drawY, drawWidth, drawHeight)
    return true
  }

  /** AE/Alight-Motion parenting: pre-apply the parent hierarchy's world motion
   *  (position/rotation/scale gated per link; opacity never inherits). */
  private applyParentWorld(ctx: CanvasRenderingContext2D, clip: Clip, time: number) {
    const st = useEditor.getState()
    const rels = st.parentRelationships
    if (!rels || !rels.length) return
    const w = inheritedWorld(
      rels,
      (id) => {
        const c = st.clips.find((cc) => cc.id === id)
        if (!c) return { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
        const e = evaluateClipAnimation(c, time)
        return { x: e.x, y: e.y, scale: e.scaleX, rotation: e.rotationZ, opacity: e.opacity }
      },
      clip.id,
    )
    if (w.x === 0 && w.y === 0 && w.rot === 0 && w.sx === 1 && w.sy === 1) return
    ctx.translate(this.width / 2, this.height / 2)
    ctx.translate(w.x * (this.width / PW), w.y * (this.height / PH))
    ctx.rotate((w.rot * Math.PI) / 180)
    ctx.scale(w.sx, w.sy)
    ctx.translate(-this.width / 2, -this.height / 2)
  }

  private gradeClip(canvas: HTMLCanvasElement, stack: LutStackItem[], effects: ClipEffect | undefined, time: number) {
    // Pixel operations and the final copy are in bitmap coordinates. An
    // outstanding translation here would apply the frame margin twice.
    canvas.getContext('2d')!.resetTransform()
    if (stack.length) applyLutStackToCanvas(canvas, stack)
    if (!effects) return
    if (hasPixelGrade(effects)) applyPixelGrade(canvas, effects, Math.round(time * 24))
    if (hasNg(effects)) applyGlitchNG(canvas, effects, time)
    if (hasClipFxLayers(effects) || hasDeviceOverlay(effects)) applyClipFxLayers(canvas, effects, time)
  }

  private drawClip(
    ctx: CanvasRenderingContext2D,
    el: CanvasImageSource,
    clip: Clip,
    asset: MediaAsset,
    time: number = 0,
    skipLutIsolation = false,
    skipDeformation = false,
  ) {
    if (!skipDeformation && hasDeformation(clip.deformation)) {
      const sourceWidth=(el as HTMLVideoElement).videoWidth||(el as HTMLImageElement).naturalWidth||asset.width||this.width
      const sourceHeight=(el as HTMLVideoElement).videoHeight||(el as HTMLImageElement).naturalHeight||asset.height||this.height
      // Full-resolution sources for export; preview follows the active canvas budget.
      const ratio=Math.min(1,Math.max(this.width,this.height)/Math.max(sourceWidth,sourceHeight))
      let warped=this.deformedSources.get(clip.id)
      if(!warped){if(this.deformedSources.size>=16)this.deformedSources.delete(this.deformedSources.keys().next().value!);warped=document.createElement('canvas');this.deformedSources.set(clip.id,warped)}
      const width=Math.max(1,Math.round(sourceWidth*ratio)),height=Math.max(1,Math.round(sourceHeight*ratio))
      if(warped.width!==width||warped.height!==height){warped.width=width;warped.height=height}
      const wx=warped.getContext('2d')!;wx.clearRect(0,0,width,height);wx.drawImage(el,0,0,width,height)
      applyCanvasDeformation(warped,clip.deformation!)
      this.drawClip(ctx,warped,clip,asset,time,skipLutIsolation,true)
      return
    }
    // Per-clip LUT grade ("effect placed inside the clip"): render the clip
    // into an isolated scratch canvas, grade it there, composite back so
    // sibling content on the target canvas is untouched. A clip Mask uses the
    // same isolation: it mattes the clip's own graded pixels (only).
    const fxEff = this.effectsForRender(clip, time)
    if (!skipLutIsolation && (clip.adjustment?.luts?.some((l) => l.enabled) || this.hasPreviewLutFor(clip, time) || clip.mask?.enabled || clip.adjustmentMask || hasNg(fxEff) || hasPixelGrade(fxEff) || hasClipFxLayers(fxEff) || hasDeviceOverlay(fxEff) || clip.patch)) {
      const padded = needsMargin(ctx, fxEff)
      const scratch = this.takeScratch(padded)
      const ox = (scratch.width - this.width) / 2
      const oy = (scratch.height - this.height) / 2
      const octx = scratch.getContext('2d')!
      octx.translate(ox, oy)
      this.drawClip(octx, el, clip, asset, time, true, skipDeformation)
      const { stack } = this.buildLutStack(clip, time)
      this.gradeClip(scratch, stack, fxEff, time)
      let output = scratch
      let clean: HTMLCanvasElement | null = null
      if (clip.adjustmentMask) {
        clean = this.takeScratch(padded)
        const cleanClip: Clip = { ...clip, effects: undefined, fxInstances: undefined, adjustment: undefined, adjustmentMask: undefined, mask: undefined }
        const cleanCtx = clean.getContext('2d')!
        cleanCtx.translate(ox, oy)
        this.drawClip(cleanCtx, el, cleanClip, asset, time, true, skipDeformation)
        this.applyAdjustmentMask(scratch, clip.adjustmentMask)
        this.applyAdjustmentMask(clean, { ...clip.adjustmentMask, inverted: !clip.adjustmentMask.inverted })
        cleanCtx.setTransform(1, 0, 0, 1, 0, 0)
        cleanCtx.drawImage(scratch, 0, 0)
        output = clean
      }
      this.finishClip(output, clip, time)
      // The caller already positions the frame, including any parent transform.
      ctx.drawImage(output, -ox, -oy)
      // AM Echo Keyframes / Motion Blur: ghost the rendered clip at past times
      const ghosts = [...pfxEchoTimes(fxEff, time), ...pfxMotionBlurSamples(fxEff, time, (this as unknown as { projectFps?: number }).projectFps || 24)]
      for (const g of ghosts) {
        if (g.time < clip.start) continue
        const gev = evalClipPfx(clip, g.time)
        const vw = (asset.width || this.width) * Math.abs(gev.scaleX || 1)
        const vh = (asset.height || this.height) * Math.abs(gev.scaleY || 1)
        const gx = this.width / 2 + gev.x * (this.width / PW) - vw / 2
        const gy = this.height / 2 + gev.y * (this.height / PH) - vh / 2
        ctx.save()
        ctx.globalAlpha = (ctx.globalAlpha || 1) * g.alpha
        ctx.drawImage(output, gx + this.width, gy + this.height, vw, vh)
        ctx.restore()
      }
      // device overlay lives in FRAME space, so it composites after the pad
      if (hasDeviceOverlay(fxEff)) {
        const kdOv2 = ensureKeyedDevice(fxEff)
        if (kdOv2) {
          ctx.save()
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.filter = 'none'
          ctx.globalAlpha = 1
          drawDeviceOverlay(ctx, this.width, this.height, kdOv2, time)
          ctx.restore()
        }
      }
      if (clean) this.releaseScratch(clean)
      this.releaseScratch(scratch)
      return
    }
    const vw =
      (el as HTMLVideoElement).videoWidth ||
      (el as HTMLImageElement).naturalWidth ||
      asset.width ||
      PW
    const vh =
      (el as HTMLVideoElement).videoHeight ||
      (el as HTMLImageElement).naturalHeight ||
      asset.height ||
      PH
    const cover = Math.max(this.width / vw, this.height / vh)
    const artwork = getLayeredArtworkInfo(asset)
    // A missing PSD mode maps to source-over. Applying it to ordinary
    // footage would turn Screen overlays back into opaque black rectangles.
    const artworkComposite = artwork?.blendMode && !clip.blendMode && !clip.blendKeys?.length
      ? toCanvasCompositeOperation(artwork.blendMode)
      : undefined
    const hasArtworkCanvas = Boolean(artwork && artwork.documentWidth > 0 && artwork.documentHeight > 0)
    // Cropped source layers share one document-space fit and retain their
    // signed offsets rather than independently covering the frame.
    const artworkFit = hasArtworkCanvas
      ? Math.min(this.width / artwork!.documentWidth, this.height / artwork!.documentHeight)
      : null
    const layoutScale = artworkFit ?? cover
    const dw = vw * layoutScale
    const dh = vh * layoutScale
    const drawX = hasArtworkCanvas
      ? -(artwork!.documentWidth * artworkFit!) / 2 + (artwork!.left || 0) * artworkFit!
      : -dw / 2
    const drawY = hasArtworkCanvas
      ? -(artwork!.documentHeight * artworkFit!) / 2 + (artwork!.top || 0) * artworkFit!
      : -dh / 2

    const evalT = evalClipPfx(clip, time)
    ctx.save()
    this.applyParentWorld(ctx, clip, time)
    ctx.globalAlpha *= Math.max(0, Math.min(1, evalT.opacity))
    if (artwork && !artwork.opacityBaked) {
      ctx.globalAlpha *= Math.max(0, Math.min(1, artwork.opacity))
    }
    if (artworkComposite) ctx.globalCompositeOperation = artworkComposite

    // Clip filters stack on top of any enclosing compound filter.
    applyClipFilter(ctx, this.effectsForRender(clip, time))

    const cx = this.width / 2 + evalT.x * (this.width / PW)
    const cy = this.height / 2 + evalT.y * (this.height / PH)
    ctx.translate(cx, cy)
    // Pivot (anchor): rotation/scale hinge on this point of the drawn rect
    // (Krita armature technique). pivot == 0.5/0.5 reproduces centre rotation.
    const pvx = drawX + evalT.pivotX * dw
    const pvy = drawY + evalT.pivotY * dh
    ctx.translate(pvx, pvy)
    ctx.rotate((evalT.rotationZ * Math.PI) / 180)
    applyRotationXY(ctx, evalT.rotationX, evalT.rotationY)
    ctx.scale(evalT.scaleX, evalT.scaleY)
    ctx.translate(-pvx, -pvy)

    const st = useEditor.getState()
    const resolvedPsdPart = artwork ? this.resolveLayeredArtworkRigPart(asset, st) : undefined
    const rigPart = resolvedPsdPart?.node.part
    const isOmniFrameEligible =
      asset.id === 'asset-death-note-vid' ||
      clip.assetId === 'asset-death-note-vid' ||
      asset.id === 'asset-death-note-img' ||
      clip.assetId === 'asset-death-note-img' ||
      asset.id === 'asset-room-chair-towel' ||
      clip.assetId === 'asset-room-chair-towel' ||
      asset.name.toLowerCase().includes('death note') ||
      clip.name.toLowerCase().includes('death note') ||
      asset.name.toLowerCase().includes('room') ||
      clip.name.toLowerCase().includes('room') ||
      asset.name.toLowerCase().includes('chair') ||
      clip.name.toLowerCase().includes('chair')
    if (!rigPart?.hidden) {
      if (!resolvedPsdPart && isOmniFrameEligible && st.omniframeCharacters && st.omniframeCharacters.length > 0) {
        this.drawOmniframeCharacters(ctx, dw, dh, time, st, asset)
      } else {
        const drawSource = () => {
          try {
            const warped = rigPart
              ? this.drawPsdPuppetLayer(ctx, el, asset, rigPart, time - clip.start, drawX, drawY, dw, dh)
              : false
            if (warped) return
            if (el instanceof HTMLVideoElement && ctx.globalCompositeOperation !== 'source-over') {
              // WebKitGTK may copy a decoded video directly over the destination,
              // ignoring Screen and the other canvas blend operations. Stage the
              // pixels on a reusable 2D surface, then blend that surface once.
              const scale = needsOriginalMedia() ? 1 : Math.min(1, Math.max(this.width / vw, this.height / vh) * 1.5)
              const width = Math.max(1, Math.round(vw * scale))
              const height = Math.max(1, Math.round(vh * scale))
              const frame = this.takeScratch(false, width, height)
              try {
                frame.getContext('2d')!.drawImage(el, 0, 0, width, height)
                ctx.drawImage(frame, drawX, drawY, dw, dh)
              } finally {
                this.releaseScratch(frame)
              }
            } else if (el instanceof HTMLImageElement && st.playing && !this.sampling && !artwork &&
              !asset.imageSequence && /\.jpe?g$/i.test(asset.name) && !usePerformanceSettings.getState().exporting &&
              (st.previewQuality === 'low' || st.previewQuality === 'medium') &&
              Math.max(Math.abs(evalT.scaleX), Math.abs(evalT.scaleY)) <= 2) {
              ctx.drawImage(this.playbackPhoto(el), drawX, drawY, dw, dh)
            } else ctx.drawImage(el, drawX, drawY, dw, dh)
          } catch {
            /* not ready */
          }
        }

        if (resolvedPsdPart) {
          const { rig, node } = resolvedPsdPart
          const world = node.world
          const sourceDocumentWidth = Math.max(1, artwork?.documentWidth || rig.canvasWidth || 1)
          const sourceDocumentHeight = Math.max(1, artwork?.documentHeight || rig.canvasHeight || 1)
          const rigScaleX = (artworkFit ?? 1) * (sourceDocumentWidth / Math.max(1, rig.canvasWidth || sourceDocumentWidth))
          const rigScaleY = (artworkFit ?? 1) * (sourceDocumentHeight / Math.max(1, rig.canvasHeight || sourceDocumentHeight))
          const pivotX = drawX + node.part.pivot.x * dw
          const pivotY = drawY + node.part.pivot.y * dh
          ctx.save()
          ctx.globalAlpha *= Math.max(0, Math.min(1, world.opacity ?? 1))
          ctx.translate(pivotX + world.x * rigScaleX, pivotY + world.y * rigScaleY)
          ctx.rotate(((world.rotation || 0) * Math.PI) / 180)
          ctx.scale(world.scale ?? 1, world.scale ?? 1)
          ctx.translate(-pivotX, -pivotY)
          drawSource()
          ctx.restore()
        } else {
          drawSource()
        }
      }
    }

    // Render Title / Text Overlay if clip has text style
    if (clip.textStyle) {
      this.drawTextClip(ctx, clip, time)
    }

    // Green-screen device overlay (AI chroma plates, public/devices/): the
    // keyed plate floats over the composited clip; clip pixels show through
    // the chroma hole. Drawn in project space, above everything of this clip.
    if (hasDeviceOverlay(fxEff)) {
      const kdOv = ensureKeyedDevice(fxEff)
      if (kdOv) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.filter = 'none'
        ctx.globalAlpha = 1
        drawDeviceOverlay(ctx, this.width, this.height, kdOv, time)
        ctx.restore()
      }
    }

    ctx.restore()
  }

  private drawOmniframeCharacters(
    ctx: CanvasRenderingContext2D,
    dw: number,
    dh: number,
    time: number,
    st: ReturnType<typeof useEditor.getState>,
    asset?: any,
  ) {
    const isRoom =
      asset?.id === 'asset-room-chair-towel' ||
      asset?.name?.toLowerCase()?.includes('room') ||
      asset?.name?.toLowerCase()?.includes('chair') ||
      st.omniframeCharacters?.some((c) => c.id.startsWith('char_towel') || c.id.startsWith('char_chair'))

    const bgPath = isRoom
      ? '/assets/room/clean_room_background.png'
      : '/assets/death_note/clean_background.png'

    const bgImg = this.imageFor(bgPath)
    if (bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw, dh)
    } else {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(-dw / 2, -dh / 2, dw, dh)
    }

    const characters = st.omniframeCharacters || []
    for (const char of characters) {
      const evalT = st.evaluateCharacterTransformAtTime(char.id, time)
      if ((evalT.opacity ?? 1) <= 0.01) continue

      let sequenceUrl: string | null = null
      if (!char.recolorUrl && char.cutoutSequence?.length) {
        let sequenceFrame: { time: number; url: string } | undefined
        for (const frame of char.cutoutSequence) {
          if (frame.time > time) break
          sequenceFrame = frame
        }
        if (sequenceFrame) sequenceUrl = sequenceFrame.url
      }
      const imgUrl = char.recolorUrl || sequenceUrl || char.cutoutUrl
      const charImg = this.imageFor(imgUrl)
      if (!charImg.complete || charImg.naturalWidth === 0) continue

      const baseLeft = -dw / 2 + char.bounds.x * dw
      const baseTop = -dh / 2 + char.bounds.y * dh
      const baseW = char.bounds.width * dw
      const baseH = char.bounds.height * dh

      const scale = evalT.scale ?? 1
      const cx = baseLeft + baseW / 2 + (evalT.x ?? 0) * (dw / PW)
      const cy = baseTop + baseH / 2 + (evalT.y ?? 0) * (dh / PH)
      const cw = baseW * scale
      const ch = baseH * scale

      ctx.save()
      ctx.globalAlpha *= Math.max(0, Math.min(1, evalT.opacity ?? 1))
      ctx.translate(cx, cy)
      if (evalT.rotation) {
        ctx.rotate((evalT.rotation * Math.PI) / 180)
      }
      ctx.drawImage(charImg, -cw / 2, -ch / 2, cw, ch)

      // Dynamic tint / recolor if set
      if (char.recolorColor) {
        ctx.save()
        ctx.globalCompositeOperation = 'color'
        ctx.fillStyle = char.recolorColor
        ctx.fillRect(-cw / 2, -ch / 2, cw, ch)
        ctx.restore()
      }

      ctx.restore()
    }
  }

  private drawCompoundClip(
    ctx: CanvasRenderingContext2D,
    clip: Clip,
    time: number,
    st: ReturnType<typeof useEditor.getState>,
    trackMuted: boolean,
    skipLutIsolation = false,
  ) {
    const childSeq = (st.sequences || []).find((s) => s.id === clip.sourceSequenceId)
    const childClips = childSeq ? childSeq.clips : (clip.originalChildClips || [])
    const childTracks = childSeq ? childSeq.tracks : (clip.originalChildTracks || [])

    // Nested adjustment layers (inside this compound) or the compound's own
    // LUT grade require isolated rendering so the grade stays scoped to this
    // compound's pixels only.
    const hasNestedAdjustment = childClips.some((c) => c.kind === 'adjustment')
    const { stack: ownLuts } = this.buildLutStack(clip, time)
    const cFxEff = this.effectsForRender(clip, time)
    if (!skipLutIsolation && (ctx.globalCompositeOperation !== 'source-over' || hasNestedAdjustment || ownLuts.length > 0 || clip.patch || clip.mask?.enabled || clip.adjustmentMask || hasNg(cFxEff) || hasPixelGrade(cFxEff) || hasClipFxLayers(cFxEff) || hasDeviceOverlay(cFxEff))) {
      const padded = needsMargin(ctx, cFxEff)
      const scratch = this.takeScratch(padded)
      const ox = (scratch.width - this.width) / 2
      const oy = (scratch.height - this.height) / 2
      const octx = scratch.getContext('2d')!
      octx.translate(ox, oy)
      this.drawCompoundContents(octx, clip, time, st, trackMuted, childClips, childTracks)
      this.gradeClip(scratch, ownLuts, cFxEff, time)
      let output = scratch
      let clean: HTMLCanvasElement | null = null
      if (clip.adjustmentMask) {
        clean = this.takeScratch(padded)
        const cleanCtx = clean.getContext('2d')!
        cleanCtx.translate(ox, oy)
        const cleanClip: Clip = { ...clip, effects: undefined, fxInstances: undefined, adjustment: undefined, adjustmentMask: undefined, mask: undefined }
        this.drawCompoundContents(cleanCtx, cleanClip, time, st, trackMuted, childClips, childTracks)
        this.applyAdjustmentMask(scratch, clip.adjustmentMask)
        this.applyAdjustmentMask(clean, { ...clip.adjustmentMask, inverted: !clip.adjustmentMask.inverted })
        cleanCtx.setTransform(1, 0, 0, 1, 0, 0)
        cleanCtx.drawImage(scratch, 0, 0)
        output = clean
      }
      this.finishClip(output, clip, time)
      // The caller already positions the frame, including any parent transform.
      ctx.drawImage(output, -ox, -oy)
      if (clean) this.releaseScratch(clean)
      this.releaseScratch(scratch)
      return
    }
    this.drawCompoundContents(ctx, clip, time, st, trackMuted, childClips, childTracks)
  }

  private drawCompoundContents(
    ctx: CanvasRenderingContext2D,
    clip: Clip,
    time: number,
    st: ReturnType<typeof useEditor.getState>,
    trackMuted: boolean,
    childClips: Clip[],
    childTracks: Track[],
  ) {
    const evalT = evalClipPfx(clip, time)
    ctx.save()
    ctx.globalAlpha *= Math.max(0, Math.min(1, evalT.opacity))

    applyClipFilter(ctx, this.effectsForRender(clip, time))

    const cx = this.width / 2 + evalT.x * (this.width / PW)
    const cy = this.height / 2 + evalT.y * (this.height / PH)
    ctx.translate(cx, cy)
    // Compound pivot is a fraction of the whole frame: rotating the compound
    // about a linkage point carries every nested clip with it (FK chain).
    const pvx = (evalT.pivotX - 0.5) * this.width
    const pvy = (evalT.pivotY - 0.5) * this.height
    ctx.translate(pvx, pvy)
    ctx.rotate((evalT.rotationZ * Math.PI) / 180)
    applyRotationXY(ctx, evalT.rotationX, evalT.rotationY)
    ctx.scale(evalT.scaleX, evalT.scaleY)
    ctx.translate(-pvx, -pvy)
    // Children are placed with the same convention as the main timeline:
    // drawClip/drawTextClip translate by (frame/2 + position). Without this
    // shift the compound's centre-origin frame double-translates every
    // child by (+width/2, +height/2) — compounded media used to render in
    // the bottom-right corner (drawing children were unaffected because
    // they paint in absolute frame coordinates).
    ctx.translate(-this.width / 2, -this.height / 2)

    const innerTime = remapClipLocal(clip, time - clip.start) + clip.inPoint

    const renderChildTracks = [...childTracks].reverse()
    for (const childTrack of renderChildTracks) {
      if (childTrack.type === 'video' && childTrack.hidden) continue

      const childClip = activeClipOnTrack(childClips, childTrack.id, innerTime)
      if (!childClip) continue

      ctx.globalCompositeOperation = 'source-over'
      // Nested adjustment layer: grades only what has been drawn inside
      // this compound so far (the scratch canvas when isolated).
      if (childClip.kind === 'adjustment' && childTrack.type === 'video') {
        this.applyAdjustmentLayer(ctx, ctx.canvas, childClip, innerTime)
        continue
      }

      ctx.globalCompositeOperation = blendAt(childClip, innerTime)
      if (childClip.kind === 'compound') {
        this.drawCompoundClip(ctx, childClip, innerTime, st, trackMuted || childTrack.muted)
        continue
      }

      const childAsset = st.assets.find((a) => a.id === childClip.assetId)
      if (!childAsset) {
        if (childClip.textStyle && childTrack.type === 'video') {
          this.drawTextClip(ctx, childClip, innerTime)
        }
        continue
      }

      const el = this.syncElement(childAsset, innerTime, childClip, st.playing && !st.scrubbing, trackMuted || childTrack.muted, st.speed)
      if (!el) continue

      if (childTrack.type === 'video') {
        this.drawClip(ctx, el as CanvasImageSource, childClip, childAsset, innerTime)
      }
    }

    ctx.restore()
  }

  dispose() {
    committedFrames.delete(this.canvas)
    this.running = false
    cancelAnimationFrame(this.raf)
    this.unsubscribe?.()
    this.unsubscribe = null
    this.unsubscribeMediaReady?.()
    this.unsubscribeMediaReady = null
    this.clearImages()
    this.clearScratch()
    if (this.sampling) {
      this.samplePool.forEach(releaseMediaElement)
      this.samplePool.clear()
      return
    }
    videoCache.forEach((v) => v.pause())
    audioCache.forEach((a) => a.pause())
  }
}
