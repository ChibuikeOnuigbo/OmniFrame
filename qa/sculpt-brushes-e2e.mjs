import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {chromium} from 'playwright'
import chrome,{inflate} from '@sparticuz/chromium'
await inflate(path.resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH=`${os.tmpdir()}/al2023/lib:${os.tmpdir()}:${process.env.LD_LIBRARY_PATH||''}`
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:['--no-sandbox','--use-gl=swiftshader']})
const out=process.env.OUT||'qa-output/sculpt-brushes';fs.mkdirSync(out,{recursive:true})
try{
 const page=await browser.newPage({viewport:{width:1440,height:940}}),errors=[]
 page.on('pageerror',e=>errors.push(String(e)))
 await page.goto(process.env.URL||'http://localhost:5183/#studio',{waitUntil:'networkidle'})
 await page.evaluate(()=>{
  const s=window.__omniframe_store.getState();s.newProject();s.addScene3DObject({id:'sculpt',name:'Sculpt sphere',type:'sphere',position:{x:0,y:0,z:1},rotation:{x:.12,y:.3,z:0},scale:{x:.95,y:1,z:.76},color:'#a3b1c6',roughness:.7,metalness:.1});s.setIs3DMode(true)
 })
 await page.getByTestId('blender-mode-sculpt').click()
 await page.getByTestId('aim-object-btn').click()
 await page.waitForFunction(()=>Number(document.getElementById('of-three-canvas')?.dataset.renderedFrames)>0)
 const canvas=page.locator('#of-three-canvas'),box=await canvas.boundingBox()
 assert.ok(box)
 const panel = page.getByTestId('sculpt-controls')
 const button = name => panel.getByRole('button', { name: new RegExp('^' + name + '$', 'i') })
 const state = () => page.evaluate(() => {
   const s = window.__omniframe_store.getState()
   return { past: s.past.length, busy: s.inInteraction, dabs: s.scene3DObjects[0].sculptDabs ?? [] }
 })
 const setSlider = (label, value) => page.getByLabel('Sculpt ' + label).evaluate((el, value) => {
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
   el.dispatchEvent(new Event('input', { bubbles: true }))
 }, value)
 await setSlider('radius', .63)
 await setSlider('strength', .72)
 await panel.getByText('0.63').waitFor()
 await panel.getByText('72%').waitFor()
 await button('Grab').click()
 await button('Mirror X').click()
 const x = box.x + box.width * .57, y = box.y + box.height * .48
 const initial = await state()
 await page.mouse.click(x, y)
 assert.deepEqual(await state(), initial, 'unmoved Grab must not consume a stroke or history')
 const before = await canvas.evaluate(c => c.toDataURL())
 await page.mouse.move(x, y)
 await page.mouse.down()
 await page.mouse.move(x + 18, y - 18, { steps: 4 })
 const first = await state()
 assert.equal(first.dabs.length, 1)
 assert.ok(first.busy)
 await page.mouse.move(box.x + box.width + 25, y - 64, { steps: 16 })
 await page.mouse.up()
 const after = await state()
 assert.equal(after.busy, false)
 assert.equal(after.past, initial.past + 1)
 assert.equal(after.dabs.length, 1)
 const [grab] = after.dabs
 assert.equal(grab.mode, 'grab')
 assert.equal(grab.radius, .63)
 assert.equal(grab.strength, .72)
 assert.equal(grab.mirrorX, true)
 assert.deepEqual(grab.point, first.dabs[0].point)
 assert.ok(grab.offset.x > first.dabs[0].offset.x + .25, 'stroke follows pointer past silhouette')
 await page.waitForFunction(png => document.getElementById('of-three-canvas').toDataURL() !== png, before)
 await page.screenshot({path: out + '/drag.png'})
 await page.evaluate(() => window.__omniframe_store.getState().undo())
 assert.deepEqual(await state(), initial)
 await page.evaluate(() => window.__omniframe_store.getState().redo())
 assert.deepEqual(await state(), after)

 for (const [brush, modifier, expected] of [
   ['Inflate', '', 'inflate'], ['Inflate', 'Control', 'deflate'],
   ['Deflate', '', 'deflate'], ['Deflate', 'Meta', 'inflate'], ['Grab', 'Shift', 'smooth']
 ]) {
   await button(brush).click()
   if (modifier) await page.keyboard.down(modifier)
   await page.mouse.click(box.x + box.width * .49, box.y + box.height * .58)
   if (modifier) await page.keyboard.up(modifier)
   const current = await state()
   assert.equal(current.dabs.at(-1).mode, expected)
   assert.equal(current.past, initial.past + current.dabs.length)
   assert.equal(current.busy, false)
 }
 const saved = await state()
 assert.equal(saved.dabs.length, 6)
 for (const [width, height] of [[1366, 768], [1200, 700], [1024, 670], [768, 800], [390, 844]]) {
   await page.setViewportSize({ width, height })
   await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
   const toolbar = await page.getByTestId('three-hud-toolbar').boundingBox()
   const controls = await panel.boundingBox()
   assert.ok(controls.y + controls.height <= toolbar.y || controls.x + controls.width <= toolbar.x,
     'transport covers sculpt controls at ' + width + 'px')
   await button('Mirror X').click({ timeout: 3000 })
   await button('Mirror X').click({ timeout: 3000 })
   assert.equal(await button('Mirror X').getAttribute('aria-pressed'), 'true')
   await page.screenshot({ path: out + '/panel-' + width + '.png' })
 }
 await page.setViewportSize({ width: 1440, height: 940 })
 const mesh = async () => {
   await page.getByTestId('export-options-toggle').click()
   const [download] = await Promise.all([
     page.waitForEvent('download'), page.getByTestId('subset-export-obj-option').click(),
   ])
   assert.match(download.suggestedFilename(), /\.obj$/i)
   const obj = fs.readFileSync(await download.path(), 'utf8')
   assert.match(obj, /^v /m)
   assert.match(obj, /^f /m)
   return obj
 }
 const edited = await mesh()
 await page.evaluate(() => window.__omniframe_store.getState().resetSceneSculpt('sculpt'))
 assert.notEqual(edited, await mesh(), 'OBJ menu ignored deformation')
 const result = await page.evaluate(async () => {
   const s = window.__omniframe_store.getState
   s().undo()
   const bundle = await s().saveOmniProject('Brush test')
   s().newProject()
   await s().loadOmniProject(new File([bundle], 'brushes.omni'))
   return { dabs: s().scene3DObjects[0].sculptDabs, bundleBytes: bundle.size }
 })
 result.objBytes = Buffer.byteLength(edited)
 assert.equal(edited, await mesh(), 'reopening changed exported geometry')
 assert.deepEqual(result.dabs, saved.dabs)
 assert.deepEqual(errors, [])
 fs.writeFileSync(out + '/report.json', JSON.stringify(result, null, 2))
 console.log('PASS anchored Grab, Mirror X, slider values, one undo, pointer capture, modifier keys, project reopen', result.bundleBytes, 'bytes, OBJ bytes', result.objBytes)
} finally { await browser.close() }
