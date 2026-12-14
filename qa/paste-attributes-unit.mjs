import assert from 'node:assert/strict'
import { loadAppTs } from '../tools/mcp/appRender.mjs'
const { pasteAttributes, attributeLabels } = await loadAppTs('src/lib/clipAttributes.ts')
const { evaluateClipAnimation, createDefaultClipAnimation } = await loadAppTs('src/lib/animation/CurveEngine.ts')
const { mergeFxInstances } = await loadAppTs('src/lib/fxInstances.ts')

const transform = { x: 1, y: 2, scale: 1, opacity: 1, rotation: 0 }
const source = {
  kind: 'video', trackId: 'v', assetId: 'media-a', id: 'a', start: 12, duration: 4, inPoint: 8,
  transform, animation: createDefaultClipAnimation(transform, 4), volume: 0.25,
  effects: { saturation: 1 }, effectSourceOffset: 2, effectKeys: { saturation: [{ t: 2, v: 0 }, { t: 6, v: 1 }] },
  fxInstances: [{ id: 'first', inP: 1, duration: 3, enabled: true, params: { contrast: 1 }, keys: { contrast: [{ t: 0, v: 1 }, { t: 3, v: 2 }] } }],
  mask: { enabled: true, keyframes: [{ time: 3 }] }, adjustmentMask: { regions: [{ id: 'area' }] },
  adjustment: { luts: [{ id: 'look', intensity: 0.5 }] }, blendKeys: [{ time: 1, mode: 'screen' }],
}
source.animation.curves.position_x.keyframes = [
  { time: 0, id: 'start', value: 50, interpolation: 'linear', outHandle: { dt: 2, dv: 1 } },
  { time: 4, id: 'end', value: 100, interpolation: 'linear' },
]
source.animation.curves.playback_speed.keyframes = [{ time: 0, id: 'old', value: 4 }]
const target = {
  kind: 'video', trackId: 'v', assetId: 'media-b', id: 'b', start: 45, duration: 2, inPoint: 5,
  transform: { ...transform, opacity: 0.1 }, animation: createDefaultClipAnimation(transform, 2),
  speedCurve: 'flash', hidden: true, notes: 'Keep this', volume: 0.95,
}
target.animation.curves.playback_speed.keyframes = [{ time: 0, id: 'keep', value: 1.2 }]
const state = {
  tracks: [{ id: 'v' }, { id: 'locked', locked: true }],
  groups: [{ locked: true, memberIds: ['group'] }],
  clips: [source, target, { ...target, id: 'c', duration: 8 }, { ...target, id: 'group' },
    { ...target, id: 'track', trackId: 'locked' }, { id: 'sound', kind: 'audio', trackId: 'v', volume: 1 }],
}
const before = structuredClone(state)
const ids = state.clips.map(c => c.id)
const edited = pasteAttributes(state, source, ids, Object.keys(attributeLabels), true)
const [a, b, c, group, locked, audio] = edited
assert.equal(a, source)
assert.equal(group, state.clips[3])
assert.equal(locked, state.clips[4])
assert.deepEqual(audio, { ...state.clips[5], volume: 0.25 })
for (const key of ['assetId', 'id', 'start', 'duration', 'inPoint', 'hidden', 'speedCurve', 'notes']) assert.equal(b[key], target[key])
for (const clip of [b, c]) {
  assert.equal(evaluateClipAnimation(clip, clip.start + clip.duration / 2).x, 75)
  assert.equal(evaluateClipAnimation(clip, clip.start).speed, 1.2)
  assert.equal(clip.animation.curves.position_x.keyframes[0].outHandle.dt, clip.duration / 2)
  assert.equal(clip.mask.keyframes[0].time, clip.duration * 0.75)
  assert.equal(clip.blendKeys[0].time, clip.duration * 0.25)
  for (const fraction of [0, .25, .5, .75, .875]) {
    assert.deepEqual(mergeFxInstances(clip, fraction * clip.duration), mergeFxInstances(source, fraction * 4))
  }
}
for (const pick of [c => c.fxInstances[0].id, c => c.adjustment.luts[0].id, c => c.adjustmentMask.regions[0].id,
  c => c.animation.curves.position_x.keyframes[0].id]) assert.equal(new Set([a, b, c].map(pick)).size, 3)
assert.notEqual(b.fxInstances[0].keys, c.fxInstances[0].keys)
assert.notEqual(b.effects, c.effects)
const trimmed = pasteAttributes(state, source, ['b'], ['layers'], false)[1]
assert.equal(trimmed.fxInstances[0].inP, 1)
assert.equal(trimmed.fxInstances[0].duration, 1)
assert.equal(trimmed.animation, target.animation)
assert.equal(pasteAttributes(state, source, ['group', 'track', 'a', 'sound'], ['effects'], true), state.clips)
assert.equal(pasteAttributes(state, source, ['b'], [], true), state.clips)
assert.deepEqual(state, before)
console.log('PASS selective paste, locks, audio, independence, source clocks, curves, masks, effects and LUTs')
