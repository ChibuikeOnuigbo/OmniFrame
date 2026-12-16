import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--use-gl=swiftshader'] })
const dir = 'qa-output/depth-overlap'
mkdirSync(dir, { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))

const id = name => page.getByTestId(name)
const pixels = async () => {
  await page.waitForTimeout(550)
  return await id('three-canvas-element').evaluate(c => {
    const image = document.createElement('canvas')
    image.width = c.width
    image.height = c.height
    const ctx = image.getContext('2d')
    ctx.drawImage(c, 0, 0)
    return [.1,.5,.9].map(x => Array.from(ctx.getImageData(c.width*x, c.height/2, 1, 1).data).slice(0,3))
  })
}
const rgb = (value, expected) => assert.ok(value.every((v,i) => Math.abs(v-expected[i]) <= 3), JSON.stringify({value,expected}))
try {
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', {waitUntil:'networkidle'})
  await id('studio-scene').waitFor()
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const get = store.getState
    get().newProject()
    get().setCustomSequenceDimensions(960,540)
    get().setProjectFps(24)
    const add = (name, color) => {
      const track = get().createTrack('video')
      const canvas = document.createElement('canvas')
      canvas.width = 960
      canvas.height = 540
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0,0,960,540)
      if (name === 'Lifted') ctx.clearRect(0,0,240,540)
      get().addAsset({id:name,kind:'image',name,url:canvas.toDataURL(),width:960,height:540,duration:5,size:4000})
      get().addClipToTrack(track,name,0)
      return track
    }
    add('Background','#802020')
    window.front = add('Lifted','#00c000')
    window.clip = get().selectedClipId
    get().setClipProp(window.clip, {duration: 2})
    get().setTrackDepths([{id:window.front,depth:48}])
    get().addScene3DObject({id:'object',name:'Blue',type:'cube',position:{x:0,y:0,z:.65},
      scale:{x:.32,y:.32,z:.12}, rotation:{x:0,y:0,z:0},color:'#0066ff',metalness:0,roughness:.8})
    store.setState({is3DMode:true,sceneGridVisible:false,playhead:0})
  })
  await id('blender-mode-camera').click()
  await page.getByLabel('Frame video plane').click()
  const base = [128,32,32], green = [0,192,0]
  const front = await pixels()
  rgb(front[0],base)
  rgb(front[1],green)
  rgb(front[2],green)
  const change = depth => page.evaluate(depth => window.__omniframe_store.getState().setTrackDepths([{id:window.front,depth}]),depth)
  await change(12)
  const behind = await pixels()
  rgb(behind[0],base)
  rgb(behind[2],green)
  assert.ok(behind[1][2] > behind[1][0]+40, JSON.stringify(behind))
  await page.screenshot({path: dir+'/behind.png'})
  await change(48)
  await page.evaluate(()=>window.__omniframe_store.getState().setClipProp(window.clip,{blendMode:'screen'}))
  rgb((await pixels())[2],[128,200,32])
  await page.evaluate(()=>window.__omniframe_store.getState().setClipProp(window.clip,{blendMode:'lighter'}))
  rgb((await pixels())[2],[128,224,32])
  await page.evaluate(()=>window.__omniframe_store.getState().toggleTrackHidden(window.front))
  rgb((await pixels())[2],base)
  await page.evaluate(()=>{
    const s=window.__omniframe_store.getState()
    s.toggleTrackHidden(window.front)
    s.toggleTrackLock(window.front)
    s.setPlayhead(2.5)
  })
  await change(0)
  assert.equal(await page.evaluate(()=>window.__omniframe_store.getState().tracks[0].sceneDepth),48)
  rgb((await pixels())[2],base)
  await page.evaluate(()=>window.__omniframe_store.getState().setPlayhead(0))
  rgb((await pixels())[2],[128,224,32])
  await id('settings-button').click()
  await page.getByRole('button',{name:/Playback & Performance/}).click()
  await id('performance-profile-laptop').click()
  await page.getByRole('button',{name:'Close settings'}).click()
  const canvasWidth = width => page.waitForFunction(w => document.querySelector('#of-canvas')?.width === w, width, {timeout:5000})
  await canvasWidth(854)
  await page.evaluate(()=>window.__omniframe_store.getState().play())
  await canvasWidth(426)
  await page.evaluate(()=>window.__omniframe_store.getState().pause())
  await canvasWidth(854)
  await page.evaluate(()=>{
    const s=window.__omniframe_store.getState()
    s.setPreviewQuality('full')
    s.play()
  })
  await canvasWidth(960)
  await page.evaluate(()=>window.__omniframe_store.getState().pause())
  assert.deepEqual(errors,[])
  console.log('PASS overlay and mesh order, cutout, Screen, Add, hidden and locked tracks, end trim, laptop play, pause and full size', {front,behind})
} catch (e) {
  await page.screenshot({path:dir+'/failure.png'})
  console.log(errors)
  throw e
} finally {await browser.close()}
