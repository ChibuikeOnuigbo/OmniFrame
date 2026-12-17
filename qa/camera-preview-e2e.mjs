// Camera cache vs the independent offline PNG path on a moving clip and a raised mask.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { unzipSync } from 'fflate'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const dir = 'qa-output/camera-preview'
mkdirSync(dir, { recursive: true })
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const fixture = execFileSync(ffmpeg.path, [
  '-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=2',
  '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libvpx','-threads','2',
  '-b:v','1M','-g','12','-c:a','libvorbis','-shortest','-f','webm','pipe:1',
])
const browser = await chromium.launch({ executablePath: await chrome.executablePath(),
  args: ['--use-gl=swiftshader','--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
const id = name => page.getByTestId(name)
const errors = []
page.on('pageerror', e => errors.push(e.message))
const menu = async button => {
  await page.locator('[data-testid="timeline-clip"][data-kind="video"]').first().click({ button: 'right' })
  await id(button).click()
}
const info = () => page.evaluate(() => window.cache.usePreviewCache.getState())
try {
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', {waitUntil:'networkidle'})
  await id('studio-scene').waitFor()
  await page.evaluate(async source => {
    const store = window.__omniframe_store
    const get = store.getState
    get().newProject()
    get().setCustomSequenceDimensions(320,180)
    get().setProjectFps(24)
    get().setPreviewQuality('medium')
    const data = new Blob([Uint8Array.from(atob(source), c => c.charCodeAt(0))], { type:'video/webm' })
    get().addAsset({id:'movie',name:'Movie',kind:'video',url:URL.createObjectURL(data),width:320,height:180,duration:2,size:data.size})
    get().addClipToTrack(get().ensureTrack('video'),'movie',0)
    const shape = document.createElement('canvas')
    shape.width = 320
    shape.height = 180
    const ctx = shape.getContext('2d')
    ctx.fillStyle = '#ff9b4d'
    ctx.fillRect(0,0,320,180)
    get().addAsset({id:'still',name:'Matte',kind:'image',url:shape.toDataURL(),width:320,height:180,duration:2,size:1400})
    const track = get().createTrack('video')
    get().addClipToTrack(track,'still',0)
    const key = (time,centerX) => ({time,centerX,centerY:.5,width:.26,height:.48,rotation:0,easing:'linear'})
    get().setClipProp(get().selectedClipId, {duration:2, mask:{...key(0,.35),enabled:true,shape:'ellipse',
      feather:1,expansion:0,opacity:1,inverted:false,keyframes:[key(0,.35),key(2,.75)]}})
    get().setTrackDepths([{id:track,depth:48}])
    get().addScene3DObject({id:'object',name:'Cube',type:'cube',position:{x:0,y:0,z:.65},
      scale:{x:.32,y:.32,z:.12},rotation:{x:0,y:0,z:0},color:'#3179ff',metalness:0,roughness:.8})
    store.setState({is3DMode:true,sceneGridVisible:false,playhead:0})
    window.cache = await import('/src/lib/previewCache.ts')
    window.perf = await import('/src/lib/performanceSettings.ts')
    window.perf.usePerformanceSettings.getState().setPreviewFps(30)
  }, fixture.toString('base64'))
  await id('blender-mode-camera').click()
  await page.evaluate(() => {
    const get = window.__omniframe_store.getState
    get().addCameraMove('left')
    get().setPlayhead(.25)
    get().setExportIn()
    get().setPlayhead(1.25)
    get().setExportOut()
    get().setPlayhead(.75)
  })
  await menu('ctx-render-preview')
  await id('preview-cancel').click()
  assert.equal((await info()).progress, null)
  await page.waitForTimeout(300)
  const frame = () => id('three-canvas-element').evaluate(canvas => canvas.toDataURL())
  const before = await frame()
  await menu('ctx-render-marked')
  await page.waitForFunction(() => window.cache.usePreviewCache.getState().progress === null, null, {timeout:60000})
  const { range, error } = await info()
  assert.equal(error, '')
  assert.deepEqual([range.scene,range.marked,range.start,range.end,range.count],[true,true,.25,1.25,24])
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().playhead),.75)
  assert.ok(before === await frame(), 'Sampling changed the paused camera')
  const lines = await id('preview-range').evaluateAll(items => items.map(el => [el.style.left,el.style.width]))
  assert.deepEqual(lines,[['12.5%','50%'],['12.5%','50%']])
  await page.screenshot({path:dir+'/marked.png'})
  await id('export-options-toggle').click()
  const [file] = await Promise.all([page.waitForEvent('download'), id('export-frames-option').click()])
  const zip = unzipSync(readFileSync(await file.path()))
  const names = Object.keys(zip).sort()
  assert.equal(names.length,24)
  const diffs = []
  for (const [i,name] of names.entries()) {
    const data = Buffer.from(zip[name])
    const {diff,shot} = await page.evaluate(async ({i,src}) => {
      const state = window.__omniframe_store.getState()
      const t = .25 + i/24
      const ref = new Image()
      ref.src = 'data:image/png;base64,'+src
      await ref.decode()
      const snap = {...state,playing:true,playhead:t}
      let bitmap
      const deadline = performance.now()+2000
      while (!(bitmap=window.cache.previewBitmap(t,snap))) {
        if (performance.now()>deadline) throw Error('Missing preview frame '+i)
        await new Promise(resolve=>setTimeout(resolve,8))
      }
      const c = document.createElement('canvas')
      c.width = 320
      c.height = 180
      const ctx = c.getContext('2d',{willReadFrequently:true})
      const pixels = img => {
        ctx.drawImage(img,0,0)
        return ctx.getImageData(0,0,320,180).data
      }
      const a = pixels(ref), b = pixels(bitmap)
      let error = 0
      for (let j=0;j<a.length;j++) if (j%4 !== 3) error += Math.abs(a[j]-b[j])
      return {diff:error/(320*180*3),shot:i%6===0?c.toDataURL().split(',')[1]:null}
    },{i,src:data.toString('base64')})
    if (shot) {
      writeFileSync(dir+'/cache-'+i+'.png',Buffer.from(shot,'base64'))
      writeFileSync(dir+'/export-'+i+'.png',data)
    }
    diffs.push(diff)
  }
  console.log(JSON.stringify({range,diffs}))
  assert.ok(Math.max(...diffs)<7,'Cached camera and exported frames diverged')
  const bypass = await page.evaluate(() => {
    const s = {...window.__omniframe_store.getState(),playing:true}
    const hit = (t,patch) => !!window.cache.previewBitmap(t,{...s,...patch})
    return [hit(0),hit(1.25),hit(.8,{previewQuality:'full'}),hit(.6,{playing:false}),
      hit(.6,{is3DMode:false}),hit(.6,{activeBlenderMode:'sculpt'}),hit(.6,{scrubbing:true})]
  })
  assert.ok(bypass.every(v=>!v))
  // The last sampled image was at the far end. A paused rewind should
  // prepare frame zero without replacing the live camera until Play.
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(.25))
  await page.waitForTimeout(400)
  const rewind = await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    const paused = !!window.cache.previewBitmap(s.playhead, s)
    const ready = !!window.cache.previewBitmap(s.playhead, {...s, playing:true})
    s.play()
    return {paused,ready}
  })
  assert.deepEqual(rewind,{paused:false,ready:true})
  await id('camera-preview').waitFor({timeout:5000})
  await page.waitForFunction(() => window.__omniframe_store.getState().playhead>=1.35)
  await id('camera-preview').waitFor({state:'hidden'})
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.pause()
    s.setPlayhead(.55)
    s.moveSceneCamera({...s.sceneCamera.view,x:.2})
  })
  assert.equal((await info()).range,null)
  // The same marks span the end of one clip and the start of the next in 2D.
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setIs3DMode(false)
    s.splitAt(1)
  })
  await menu('ctx-render-marked')
  await page.waitForFunction(() => window.cache.usePreviewCache.getState().progress === null)
  const flat = await info()
  assert.equal(flat.error,'')
  assert.equal(flat.range.scene,false)
  const sections = await id('preview-range').evaluateAll(items => items.map(el => [el.style.left,el.style.width]))
  assert.deepEqual(sections.sort(),[['0%','25%'],['0%','25%'],['25%','75%'],['25%','75%']])
  await menu('ctx-clear-preview')
  assert.equal((await info()).range,null)
  assert.deepEqual(errors,[])
  console.log('PASS camera preview, animated mask, 24 moving PNG comparisons, seek and mode bypass, marks across cuts, cancel, clear and edit invalidation')
} catch (e) {
  await page.screenshot({path:dir+'/failure.png'})
  console.error(errors, await info().catch(()=>null))
  throw e
} finally { await browser.close() }
