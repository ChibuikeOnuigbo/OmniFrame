import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const run = (args, input) => execFileSync(ffmpeg.path, ['-v','error',...args], { input, maxBuffer: 25e6 })
const output = 'qa-output/slow-motion'
mkdirSync(output, { recursive: true })
const width = 320, height = 180, size = width * height * 3
const frames = Buffer.alloc(48 * size, 20)
for (let i = 0; i < 48; i++) for (let y = 60; y < 120; y++) {
  for (let j = 0; j < 48; j++) {
    const offset = i * size + (y * width + 16 + 4 * i + j) * 3
    frames[offset] = frames[offset + 1] = frames[offset + 2] = j % 10 < 5 ? 220 : 165
  }
}
const fixture = run(['-f','rawvideo','-pix_fmt','rgb24','-s','320x180','-r','24','-i','pipe:0',
  '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libvpx','-threads','2','-b:v','1M','-g','24',
  '-pix_fmt','yuv420p','-c:a','libvorbis','-shortest','-f','webm','pipe:1'], frames)

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = tmpdir() + '/al2023/lib:' + tmpdir()
const browser = await chromium.launch({ executablePath: await chrome.executablePath(),
  args: ['--no-sandbox','--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
const id = name => page.getByTestId(name)
const open = async () => {
  await id('timeline-clip').first().click({ button: 'right' })
  await id('ctx-slow-motion').click()
  await id('slow-motion-dialog').waitFor()
}
const render = async () => {
  await id('slow-render').click()
  await page.waitForFunction(() => !document.querySelector('[data-testid="slow-motion-dialog"]') ||
    !!document.querySelector('dialog [role="alert"]'), null, { timeout: 60000 })
  if (await id('slow-motion-dialog').isVisible()) throw Error(await id('slow-motion-dialog').innerText())
}
const current = () => page.evaluate(() => {
  const state = window.__omniframe_store.getState()
  const clip = state.clips[0]
  return { count: state.assets.length, source: clip.assetId, start: clip.start, inPoint: clip.inPoint,
    duration: clip.duration, effect: clip.effects?.vibrance, volume: clip.volume, history: state.past.length }
})
try {
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await id('studio-scene').waitFor()
  await page.evaluate(bytes => {
    const s = window.__omniframe_store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320,180)
    s().setProjectFps(24)
    s().setZoom(150)
    const blob = new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'video/webm' })
    s().addAsset({ id:'plate', name:'Moving.webm', kind:'video', url:URL.createObjectURL(blob),
      width:320, height:180, duration:2, size:blob.size })
    s().addClipToTrack(s().ensureTrack('video'),'plate',.25)
    s().setClipProp(s().clips[0].id,{ duration:1, inPoint:.25, volume:.7, effects:{ vibrance:.22 } })
  },fixture.toString('base64'))
  const before = await current()
  await open()
  await page.screenshot({path:output+'/dialog.png'})
  await id('slow-render').click()
  await page.getByRole('button',{name:'Cancel',exact:true}).click()
  await page.waitForTimeout(300)
  assert.deepEqual(await current(), before, 'cancel changed the document')
  await open()
  const start = Date.now()
  await render()
  const ms = Date.now() - start
  const after = await current()
  assert.notEqual(after.source, 'plate')
  assert.deepEqual(after,{...before,source:after.source,count:2,inPoint:0,duration:2,history:before.history+1})
  await page.evaluate(()=>window.__omniframe_store.getState().undo())
  assert.deepEqual(await current(),{...before,count:2})
  await page.evaluate(()=>window.__omniframe_store.getState().redo())
  assert.deepEqual(await current(),after)
  assert.ok(await page.evaluate(()=>window.__omniframe_store.getState().assets.at(-1).thumbnail.startsWith('data:image/')))
  const result = await page.evaluate(async () => {
    const s = window.__omniframe_store.getState
    const saved = await s().saveOmniProject('Slow')
    s().newProject()
    await s().loadOmniProject(new File([saved],'Slow.omni'))
    const asset = s().assets.find(a => a.id === s().clips[0].assetId)
    const buf = await (await fetch(asset.url)).arrayBuffer()
    return Array.from(new Uint8Array(buf))
  })
  const movie = Buffer.from(result)
  writeFileSync(output+'/half.webm',movie)
  const decoded = run(['-i','pipe:0','-map','0:v','-vsync','0','-f','rawvideo','-pix_fmt','rgb24','-'], movie)
  assert.equal(decoded.length, size*48)
  const centers = []
  for (let i = 0; i < 48; i++) {
    const xs = []
    for (let x = 0; x < width; x++) if (decoded[size*i + 3*(90*width+x)] > 100) xs.push(x)
    const center = (xs[0]+xs.at(-1))/2
    const expected = 39.5 + 6*4 + Math.min(i,46)*2
    assert.ok(Math.abs(center - expected) < 1.25, `frame ${i}: got ${center}, expected ${expected}`)
    centers.push(center)
  }
  const pcm = run(['-i','pipe:0','-map','0:a','-ac','1','-ar','24000','-f','s16le','-'],movie)
  assert.ok(Math.abs(pcm.length/48000 - 2) < .035)
  let hz = 0
  for(let i=12000;i<36000;i++) if (pcm.readInt16LE(i*2) <= 0 && pcm.readInt16LE(i*2+2) > 0) hz++
  assert.ok(Math.abs(hz-220) < 4, 'slow audio rate: '+hz)
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState
    s().addClipToTrack(s().clips[0].trackId,'plate',2.25)
  })
  await open()
  const modal = id('slow-motion-dialog')
  await modal.getByText(/Insufficient track space/).waitFor()
  assert.equal(await modal.getByLabel('Replace timeline clip').isEnabled(),false)
  await modal.getByLabel('Speed').selectOption('4')
  await modal.getByLabel('Interpolation').selectOption('blend')
  await modal.getByLabel(/Slow audio/).uncheck()
  const blocked = await current()
  await render()
  assert.deepEqual(await current(),{...blocked,count:blocked.count+1})
  assert.equal(await page.evaluate(()=>window.__omniframe_store.getState().assets.at(-1).duration),8)
  await page.evaluate(()=>window.__omniframe_store.setState({exportRange:{in:.75,out:1.25}}))
  await open()
  await modal.getByLabel(/Use In/).check()
  await modal.getByLabel(/Slow audio/).uncheck()
  await render()
  assert.deepEqual(await current(),{...blocked,count:blocked.count+2})
  const crop = await page.evaluate(async()=>{
    const asset = window.__omniframe_store.getState().assets.at(-1)
    return { duration:asset.duration, data:Array.from(new Uint8Array(await (await fetch(asset.url)).arrayBuffer())) }
  })
  assert.equal(crop.duration,1)
  const first = run(['-i','pipe:0','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'], Buffer.from(crop.data))
  let left = 0
  while (left < width && first[3*(width*90+left)]<100) left++
  assert.ok(Math.abs(left-64)<2, 'In/Out did not respect the timeline offset: '+left)
  await open()
  await id('slow-render').click()
  await page.evaluate(()=>window.__omniframe_store.getState().newProject())
  await id('slow-motion-dialog').waitFor({state:'hidden'})
  await page.waitForTimeout(450)
  assert.equal(await page.evaluate(()=>window.__omniframe_store.getState().assets.length),0)
  assert.deepEqual(errors,[])
  console.log('PASS 48 half-speed positions, trim, audio, cancel, undo, save, quarter-speed media copy, project change', { ms, hz, centers })
} catch (e) {
  await page.screenshot({ path: output+'/failure.png' })
  throw e
} finally { await browser.close() }
