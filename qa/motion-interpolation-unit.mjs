import assert from 'node:assert/strict'
import { motionPair } from '../src/lib/motionInterpolation.ts'
import { markedSource, replacementConflict, slowMotionPlan, slowMotionSize } from '../src/lib/slowMotion.ts'

function tile(width, height, dx, dy) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = 4 * (y * width + x)
    const u = x - dx - width / 3, v = y - dy - height / 2
    const on = Math.abs(u) < 44 && Math.abs(v) < 22
    pixels[p] = on ? 175 + Math.floor(60 * Math.sin(.69 * u + .38 * v)) : 18
    pixels[p + 1] = on ? 125 + 50 * Math.sin(.65 * v) : 24
    pixels[p + 2] = on ? 75 : 32
    pixels[p + 3] = 255
  }
  return pixels
}

for (const [w, h, dx, dy] of [[240,132,8,0],[240,132,-12,4],[320,180,12,6],[640,360,16,0],[854,480,24,12],[1280,720,20,8]]) {
  const a = tile(w, h, 0, 0), b = tile(w, h, dx, dy)
  const truth = tile(w, h, dx / 2, dy / 2)
  const error = frame => frame.reduce((total, n, i) => total + Math.abs(n - truth[i]), 0)
  const out = new Uint8ClampedArray(a.length)
  motionPair(a, b, w, h, 'blend').render(.5, out)
  const blend = error(out)
  const pair = motionPair(a, b, w, h, 'motion')
  assert.equal(pair.cut, false)
  pair.render(.5, out)
  assert.ok(error(out) < .5 * Math.min(blend, error(a)), 'motion should improve over blend and hold')
  pair.render(1, out)
  assert.deepEqual(out, b)
  pair.render(0, out)
  assert.deepEqual(out, a)
}
const a = tile(127, 81, 0, 0)
const out = new Uint8ClampedArray(a.length)
const white = new Uint8ClampedArray(a.length).fill(255)
for (const method of ['motion', 'blend']) {
  const cut = motionPair(a, white, 127, 81, method)
  assert.equal(cut.cut, true)
  cut.render(.99, out)
  assert.deepEqual(out, a)
  cut.render(1, out)
  assert.deepEqual(out, white)
  motionPair(a, a, 127, 81, method).render(.37, out)
  assert.deepEqual(out, a)
}
assert.throws(() => motionPair(a, a, 128, 81, 'motion'))
assert.deepEqual(slowMotionSize(3840, 2160, 640), { width:640, height:360 })
assert.deepEqual(slowMotionSize(720, 1280, 960), { width:540, height:960 })
assert.deepEqual(slowMotionSize(320, 180, 1920), { width:320, height:180 })
assert.equal(slowMotionPlan(30,2,30).valid,true)
assert.equal(slowMotionPlan(15.1,4,30).valid,false)
assert.equal(slowMotionPlan(8,4,60).valid,false)
assert.equal(slowMotionPlan(.5,2,29.97).frames,30)
const clip = {id:'c', trackId:'t', start:2, inPoint:5, duration:4}
const s = {clips:[clip], tracks:[{id:'t'}], transitions:[], linkSets:[]}
assert.deepEqual(markedSource(clip,{in:3,out:9}),{start:6,duration:3})
assert.deepEqual(markedSource(clip,{in:0,out:4}),{start:5,duration:2})
assert.equal(markedSource(clip,{in:6,out:8}),null)
assert.equal(markedSource({...clip,speedCurve:'bounce-out'},{in:3,out:5}),null)
assert.equal(replacementConflict(s,clip,8),'')
assert.equal(replacementConflict({...s,clips:[clip,{...clip,id:'d',start:10}]},clip,8),'')
for (const patch of [
  { tracks:[{id:'t',locked:true}] },
  { linkSets:[{memberIds:['c']}] },
  { transitions:[{toClipId:'c'}] },
  { transitions:[{fromClipId:'c'}] },
  { clips:[clip,{...clip,id:'d',start:7}] },
]) assert.ok(replacementConflict({...s,...patch},clip,8))
assert.ok(replacementConflict(s,{...clip,speedCurve:'bounce-out'},8))
console.log('PASS six moves, hard cuts, endpoints, static odd-sized frames, render caps, In/Out and edit conflicts')
