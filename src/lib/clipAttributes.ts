import type { Clip, FxKey, GroupInstance, Track } from '../types'
import { createDefaultClipAnimation } from './animation/CurveEngine'
import { uid } from './time'

type Timeline = { clips: Clip[]; tracks: Track[]; groups: GroupInstance[] }

export const attributeLabels = {
  typography: 'Text style',
  effects: 'Clip effects',
  layers: 'Effect layers',
  grade: 'LUT stack',
  motion: 'Transform & opacity',
  blend: 'Blend mode',
  mask: 'Clip mask',
  effectMask: 'Effect mask',
  volume: 'Volume',
}
export type AttributeGroup = keyof typeof attributeLabels

const visual = (clip: Clip) => ['image', 'video', 'compound', 'text'].includes(clip.kind)
const gradeable = (clip: Clip) => visual(clip) || clip.kind === 'adjustment'
const audible = (clip: Clip) => clip.kind === 'audio' || clip.kind === 'video'

// The dialog and the store use the same rules. Never copy the underlying
// asset, clip identity, source window, speed, words or linked project data.
export function canPaste(group: AttributeGroup, from: Clip, to: Clip, fit = true): boolean {
  switch (group) {
    case 'typography': return !!from.textStyle && !!to.textStyle
    case 'effects': return !!from.effects && Object.keys(from.effects).length > 0 && gradeable(to)
    case 'layers': return !!from.fxInstances?.some(layer => fit || layer.inP < to.duration) && ['image', 'video', 'compound'].includes(to.kind)
    case 'grade': return !!from.adjustment?.luts?.length && gradeable(to)
    case 'motion': return visual(from) && visual(to)
    case 'blend': return !!(from.blendMode || from.blendKeys?.length) && visual(to)
    case 'mask': return !!from.mask && visual(to)
    case 'effectMask': return !!from.adjustmentMask && gradeable(to)
    case 'volume': return audible(from) && audible(to)
  }
}

export function attributeTargets(state: Timeline, source: Clip, ids: string[]) {
  const tracks = new Set(state.tracks.filter(t => !t.locked).map(t => t.id))
  const selected = new Set(ids)
  selected.delete(source.id)
  for (const group of state.groups) {
    if (group.locked) for (const id of group.memberIds) selected.delete(id)
  }
  return state.clips.filter(c => selected.has(c.id) && tracks.has(c.trackId))
}

function scaleKeys(fields: Record<string, FxKey[]> | undefined, ratio: number, origin = 0) {
  if (!fields || ratio === 1) return
  for (const keys of Object.values(fields)) {
    for (const key of keys) key.t = origin + (key.t - origin) * ratio
  }
}

const motionChannels = [
  'position_x', 'position_y', 'position_z', 'rotation_x', 'rotation_y', 'rotation_z',
  'scale_x', 'scale_y', 'scale_z', 'opacity', 'pivot_x', 'pivot_y',
]

function copyMotion(source: Clip, target: Clip, ratio: number) {
  target.transform = { ...source.transform }
  if (!source.animation && !target.animation) return
  // Playback speed, wheel animation and custom channels belong to the target.
  const defaults = createDefaultClipAnimation(target.transform, target.duration).curves
  const curves = { ...defaults, ...target.animation?.curves }
  for (const name of motionChannels) {
    const curve = source.animation?.curves[name]
    if (!curve) {
      curves[name] = defaults[name]
      continue
    }
    curves[name] = structuredClone(curve)
    for (const key of curves[name].keyframes) {
      key.id = uid('key')
      key.time *= ratio
      if (key.inHandle) key.inHandle.dt *= ratio
      if (key.outHandle) key.outHandle.dt *= ratio
    }
  }
  target.animation = { curves }
}

function applyGroup(source: Clip, to: Clip, group: AttributeGroup, ratio: number) {
  switch (group) {
    case 'typography': {
      // Retain the destination's glyph runs, embedded footage and text animation.
      if (!to.textStyle || !source.textStyle) return
      const style = { ...to.textStyle }
      for (const key of ['fontFamily', 'fontSize', 'color', 'backgroundColor', 'bold', 'italic',
        'letterSpacing', 'strokeColor', 'strokeWidth', 'strokeOnly', 'glowColor', 'glowBlur',
        'glowMode', 'chroma', 'shadowMode', 'shadowColor', 'shadowBlur', 'shadowOffsetX',
        'shadowOffsetY', 'shadowOpacity'] as const) {
        if (source.textStyle[key] === undefined) delete style[key]
        else Object.assign(style, { [key]: source.textStyle[key] })
      }
      to.textStyle = style
      break
    }
    case 'motion': copyMotion(source, to, ratio); break
    case 'effects':
      to.effects = structuredClone(source.effects)
      to.effectKeys = structuredClone(source.effectKeys)
      to.effectSourceOffset = source.effectSourceOffset
      scaleKeys(to.effectKeys, ratio, source.effectSourceOffset)
      break
    case 'layers':
      to.fxInstances = source.fxInstances?.flatMap(layer => {
        const inP = layer.inP * ratio
        const duration = Math.min(layer.duration * ratio, to.duration - inP)
        if (duration <= 0) return []
        const copy = { ...structuredClone(layer), id: uid('fx'), inP, duration }
        scaleKeys(copy.keys, ratio)
        return [copy]
      })
      break
    case 'grade':
      if (!source.adjustment) return
      to.adjustment = { luts: source.adjustment.luts.map(lut => ({ ...lut, id: uid('lut') })) }
      break
    case 'blend':
      to.blendMode = source.blendMode
      to.blendKeys = source.blendKeys?.map(key => ({ ...key, time: key.time * ratio }))
      break
    case 'mask':
      if (!source.mask) return
      to.mask = structuredClone(source.mask)
      for (const key of to.mask.keyframes ?? []) key.time *= ratio
      break
    case 'effectMask':
      if (!source.adjustmentMask) return
      to.adjustmentMask = structuredClone(source.adjustmentMask)
      for (const region of to.adjustmentMask.regions ?? []) region.id = uid('region')
      break
    case 'volume': to.volume = source.volume; break
  }
}

export function pasteAttributes(
  state: Timeline, source: Clip, ids: string[], groups: AttributeGroup[], fit: boolean,
): Clip[] {
  const edits = new Map<string, Clip>()
  for (const clip of attributeTargets(state, source, ids)) {
    const ratio = fit && source.duration > 0 ? clip.duration / source.duration : 1
    const copy = { ...clip }
    for (const group of groups) {
      if (!canPaste(group, source, clip, fit)) continue
      applyGroup(source, copy, group, ratio)
      edits.set(clip.id, copy)
    }
  }
  return edits.size ? state.clips.map(clip => edits.get(clip.id) ?? clip) : state.clips
}
