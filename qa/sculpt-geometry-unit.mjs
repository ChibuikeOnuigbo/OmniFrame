import assert from 'node:assert/strict'
import * as THREE from 'three'
import { loadAppTs } from '../tools/mcp/appRender.mjs'
const { sculptGeometry, extendSculptGeometry } = await loadAppTs('src/lib/sculptGeometry.ts')
const { validateSculptDabs, MAX_SCULPT_DABS } = await loadAppTs('src/lib/sculptData.ts')
const { validateImportedProject } = await loadAppTs('src/lib/projectValidation.ts')
const dab = { mode:'raise', point:{x:0,y:0,z:.8}, normal:{x:0,y:0,z:1}, radius:.6, strength:1 }
const vertices = geometry => Array.from(geometry.getAttribute('position').array)
const base = sculptGeometry(THREE,{type:'sphere'})
const raised = sculptGeometry(THREE,{type:'sphere',sculptDabs:[dab]})
const carved = sculptGeometry(THREE,{type:'sphere',sculptDabs:[{...dab,mode:'carve'}]})
const flat = sculptGeometry(THREE,{type:'sphere',sculptDabs:[{...dab,mode:'flatten'}]})
const b=vertices(base),r=vertices(raised),c=vertices(carved),f=vertices(flat)
assert.notDeepEqual(r,b,'raise must change actual vertices')
for(let i=0;i<b.length;i+=3){
 const distance=Math.hypot(b[i],b[i+1],b[i+2]-.8)
 assert.equal(r[i],b[i]);assert.equal(r[i+1],b[i+1])
 if(distance>=dab.radius)assert.equal(r[i+2],b[i+2],'outside brush remains unchanged')
 assert.ok(r[i+2]>=b[i+2] && c[i+2]<=b[i+2],'raise/carve opposite displacement')
 assert.ok(Math.abs(f[i+2]-.8)<=Math.abs(b[i+2]-.8)+1e-7,'flatten approaches tangent plane')
}
assert.deepEqual(vertices(sculptGeometry(THREE,{type:'sphere',sculptDabs:[{...dab,strength:0}]})),b)
assert.deepEqual(vertices(sculptGeometry(THREE,{type:'sphere',sculptDabs:[dab]})),r,'deterministic replay')
const bump = { ...dab, point: { x:0, y:0, z:0 }, radius: .12 }
const soften = { ...bump, mode: 'smooth', radius: .16 }
const ridge = sculptGeometry(THREE, { type: 'plane', sculptDabs: [bump] })
const softened = sculptGeometry(THREE, { type: 'plane', sculptDabs: [bump, soften] })
assert.ok(softened.boundingBox.max.z > 0 && softened.boundingBox.max.z < ridge.boundingBox.max.z, 'smooth reduces a raised peak')
const peak = vertices(ridge), soft = vertices(softened)
for (let i = 0; i < peak.length; i += 3) {
  assert.ok(peak[i] === soft[i] && peak[i+1] === soft[i+1], 'smoothing keeps tangent coordinates')
  if (Math.hypot(peak[i], peak[i+1], peak[i+2]) >= soften.radius) assert.equal(peak[i+2], soft[i+2])
}
ridge.dispose()
softened.dispose()
const immutable=JSON.stringify(dab)
for(const type of ['cube','sphere','torus','plane','diamond']){
 const g=sculptGeometry(THREE,{type,sculptDabs:Array.from({length:MAX_SCULPT_DABS},(_,i)=>({...dab,mode:['raise','carve','flatten'][i%3]}))})
 assert.ok(vertices(g).every(v=>Number.isFinite(v)&&Math.abs(v)<=8))
 assert.ok(Array.from(g.getAttribute('normal').array).every(Number.isFinite));assert.ok(Number.isFinite(g.boundingSphere.radius));g.dispose()
 const initial = [dab]
 const next = [...initial, { ...dab, mode: 'carve' }, { ...dab, mode: 'flatten' }, { ...dab, mode: 'smooth' }]
 const live = sculptGeometry(THREE, { type, sculptDabs: initial })
 const replay = sculptGeometry(THREE, { type, sculptDabs: next })
 const position = live.getAttribute('position')
 assert.equal(extendSculptGeometry(live, [], initial), false, 'first dab requires detailed topology')
 assert.equal(extendSculptGeometry(live, initial, next), true)
 assert.equal(live.getAttribute('position'), position, 'retain vertex buffer during drag')
 assert.deepEqual(vertices(live), vertices(replay))
 assert.deepEqual(live.getAttribute('normal').array, replay.getAttribute('normal').array)
 assert.deepEqual(live.boundingBox, replay.boundingBox)
 assert.deepEqual(live.boundingSphere, replay.boundingSphere)
 // Split face indices and texture seams must agree after smoothing.
 const original = sculptGeometry(THREE, { type, sculptDabs: [{...dab, strength:0}] })
 const v = vertices(original), w = vertices(live), seams = new Map()
 for (let i = 0; i < v.length; i += 3) {
   const key = v.slice(i, i+3).map(x => Math.round(x*1e6)).join(',')
   if (seams.has(key)) assert.ok(Math.hypot(...w.slice(i,i+3).map((x,j) => x-seams.get(key)[j])) < 1e-6, type + ' split seam')
   else seams.set(key, w.slice(i, i+3))
 }
 original.dispose()
 assert.equal(extendSculptGeometry(live, next, initial), false, 'undo requires replay')
 assert.equal(extendSculptGeometry(live, next, [...structuredClone(next), dab]), false, 'project replacement requires replay')
 assert.throws(() => extendSculptGeometry(live, next, [...next, dab, { ...dab, radius: NaN }]))
 assert.deepEqual(vertices(live), vertices(replay), 'invalid batch leaves geometry untouched')
 live.dispose()
 replay.dispose()
}
assert.equal(JSON.stringify(dab),immutable)
const obj={id:'s',name:'Sculpt',color:'#ffffff',type:'sphere',position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},sculptDabs:[dab]}
const doc={assets:[],tracks:[],clips:[],scene3DObjects:[obj]}
validateImportedProject(doc,{})
const malformed=[null,{},[null],[{...dab,mode:'unknown'}],[{...dab,normal:{x:0,y:0,z:0}}],[{...dab,point:{x:Infinity,y:0,z:0}}],[{...dab,radius:NaN}],[{...dab,radius:0}],[{...dab,strength:2}],[{...dab,strength:'1'}],Array(MAX_SCULPT_DABS+1).fill(dab)]
for(const strokes of malformed){
 assert.throws(()=>validateSculptDabs(strokes))
 assert.throws(()=>validateImportedProject({...doc,scene3DObjects:[{...obj,sculptDabs:strokes}]},{}))
}
for(const override of [{type:'wheel'},{modelUrl:'/test.glb'}])assert.throws(()=>validateImportedProject({...doc,scene3DObjects:[{...obj,...override}]},{}))
assert.throws(()=>sculptGeometry(THREE,{type:'wheel'}))
for(const g of [base,raised,carved,flat])g.dispose()
console.log('PASS sculpt footprint, direction, flattening, determinism, zero strength, incremental mesh/replay parity, 5 bounded primitives at capacity, 13 invalid project cases')

// A pinch moves the tangent coordinates without digging a hole. Symmetry
// must affect both halves exactly once, including overlapping footprints.
const pinch = {...dab, mode:'pinch', mirrorX:true, point:{x:.2,y:0,z:0}}
const plane = sculptGeometry(THREE,{type:'plane',sculptDabs:[{...pinch,strength:0}]})
const pinched = sculptGeometry(THREE,{type:'plane',sculptDabs:[pinch]})
const p0 = vertices(plane), p1 = vertices(pinched)
assert.notDeepEqual(p0,p1)
for (let i=0; i<p0.length; i+=3) {
  const col = i/3 % 33, pair = i + (32-2*col)*3
  assert.ok(Math.abs(p1[i]+p1[pair]) < 1e-6 && Math.abs(p1[i+1]-p1[pair+1]) < 1e-6)
  assert.equal(p1[i+2],p0[i+2])
  const radial = (p,i) => Math.hypot(Math.abs(p[i])-.2,p[i+1])
  assert.ok(radial(p1,i) <= radial(p0,i)+1e-6)
}
const mirroredCenter = sculptGeometry(THREE,{type:'sphere',sculptDabs:[{...dab,mirrorX:true}]})
assert.deepEqual(vertices(mirroredCenter),r)
const mirrored = [pinch,...['raise','smooth','flatten','carve'].map(mode => ({...pinch,mode,normal:{x:.6,y:0,z:.8}}))]
assert.ok(extendSculptGeometry(pinched,[pinch],mirrored))
const rebuilt = sculptGeometry(THREE,{type:'plane',sculptDabs:mirrored})
assert.deepEqual(vertices(pinched),vertices(rebuilt))
assert.throws(() => validateSculptDabs([{...pinch,mirrorX:1}]))
for(const g of [plane,pinched,mirroredCenter,rebuilt])g.dispose()
console.log('PASS mirrored sculpt strokes, local pinch, seam, validation and incremental replay')
