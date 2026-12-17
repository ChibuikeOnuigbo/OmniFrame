import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--use-gl=swiftshader'] })
const dir = 'qa-output/track-depth'
mkdirSync(dir, { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
const id = name => page.getByTestId(name)
const state = () => page.evaluate(() => {
  const s = window.__omniframe_store.getState()
  return { camera: s.sceneCamera, grid: s.sceneGridVisible, time: s.playhead, history: s.past.length }
})
const frame = () => id('three-canvas-element').evaluate(canvas => canvas.toDataURL())
const seek = async time => {
  await page.evaluate(time => window.__omniframe_store.getState().setPlayhead(time), time)
  await page.waitForTimeout(250)
}
const download = async name => {
  await id('export-options-toggle').click()
  const [file] = await Promise.all([page.waitForEvent('download'), id(name).click()])
  return file.path()
}

const depth = () => page.evaluate(() => window.__omniframe_store.getState().tracks.map(t => t.sceneDepth ?? 0))
const button = name => page.getByRole('button', { name, exact: true })
function locate(data, channels) {
  const counts = [0,0,0], totals = [0,0,0]
  for (let i = 0; i < 320*180; i++) for (let c = 0; c < 3; c++) {
    const p = i * channels
    if (data[p+c] < 135 || data[p+(c+1)%3] > 82 || data[p+(c+2)%3] > 82) continue
    counts[c]++
    totals[c] += i % 320
  }
  assert.ok(counts.every(n => n > 300), 'Missing depth target ' + JSON.stringify(counts))
  assert.ok(counts[1] < 1100, 'Mask lost on middle layer')
  return totals.map((sum,c) => sum / counts[c])
}
try {
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await id('studio-scene').waitFor()
  await page.evaluate(() => {
    const get = window.__omniframe_store.getState
    get().newProject()
    get().setCustomSequenceDimensions(320,180)
    get().setProjectFps(24)
    for (const [i,color] of ['#f00','#0f0','#00f'].entries()) {
      const c = document.createElement('canvas')
      c.width = 320
      c.height = 180
      const ctx = c.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(i === 1 ? 100 : 148, 38 + i*42, i === 1 ? 120 : 24, 20)
      const name = ['Street', 'Arch', 'Window'][i]
      const track = get().createTrack('video')
      get().addAsset({ id: name, name, kind: 'image', width: 320, height: 180, size: 1400, url: c.toDataURL(), duration: 1 })
      get().addClipToTrack(track, name, 0)
      const clip = get().clips.find(c => c.trackId === track)
      const mask = i === 1 ? {shape:'rectangle',centerX:.5,centerY:.5,width:24/320,height:.35,
        enabled:true, rotation:0,opacity:1,expansion:0,feather:0,inverted:false} : undefined
      get().setClipProp(clip.id, {duration: 1, mask})
    }
    get().setPlayhead(0)
    get().setIs3DMode(true)
  })
  await id('blender-mode-camera').click()
  await button('Frame video plane').click()
  await id('grid-toggle-btn').click()
  await seek(0)
  await button('Layer depth').click()
  await button('Spread layers').click()
  assert.deepEqual(await depth(), [48,24,0])
  await page.getByLabel('V2 depth').selectOption('12')
  assert.deepEqual(await depth(), [48,12,0])
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  assert.deepEqual(await depth(), [48,24,0])
  await button('Reset depth').click()
  assert.deepEqual(await depth(), [0,0,0])
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  assert.deepEqual(await depth(), [48,24,0])
  await page.screenshot({path: dir + '/panel.png'})
  await button('Slide right').click()
  const camera = (await state()).camera
  assert.deepEqual(camera.keys.map(k => k.time), [0,1])
  await seek(.25)
  const reference = await frame()
  await seek(.875)
  assert.notEqual(await frame(), reference)
  await seek(.25)
  assert.equal(await frame(), reference, 'reverse seek')
  await page.evaluate(async () => {
    const get = window.__omniframe_store.getState
    window.fixture = await get().saveOmniProject('Depth')
    get().newProject()
    await get().loadOmniProject(new File([window.fixture], 'Depth.omni'))
  })
  await id('scene-camera-controls').waitFor()
  await page.waitForTimeout(550)
  assert.deepEqual(await depth(), [48,24,0])
  assert.equal(await frame(), reference, 'depth and camera after reopen')
  await page.setViewportSize({width:1100,height:720})
  await button('Layer depth').click()
  assert.equal(await button('Slide right').count(), 0)
  await page.screenshot({path: dir + '/narrow.png'})
  await page.keyboard.press('Escape')
  await page.getByRole('dialog',{name:'Layer depth'}).waitFor({state:'detached'})
  const files = unzipSync(readFileSync(await download('export-frames-option')))
  const centers = Object.keys(files).sort().map(name => locate(PNG.sync.read(Buffer.from(files[name])).data, 4))
  assert.equal(centers.length, 24)
  const F = 1 + Math.SQRT2
  for (const [i, row] of centers.entries()) {
    const t = i / 24
    const x = camera.keys[0].view.x * (1 - 2 * t*t*(3-2*t))
    for (const [k, d] of [0,.24,.48].entries()) {
      const z = .001 + d * (F - .001)
      const expected = 159.5 - x * 90 * F / (.84 * F - z)
      assert.ok(Math.abs(expected-row[k]) < 1.1, JSON.stringify({i,k,row,expected}))
    }
  }
  const webm = await download('export-fixed-webm')
  const rgb = execFileSync(ffmpeg.path, ['-v','error','-i',webm,'-vsync','0','-f','rawvideo','-pix_fmt','rgb24','-'], { maxBuffer: 6e6 })
  const size = 320*180*3
  assert.equal(rgb.length, size*24)
  for (let i = 0; i < 24; i++) {
    const points = locate(rgb.subarray(i*size), 3)
    assert.ok(points.every((x,j) => Math.abs(centers[i][j]-x)<1.2))
  }
  assert.equal((await state()).time,.25)
  // Corrupt only the test archive. Production builds do not serve node_modules.
  await page.addScriptTag({ path: resolve('node_modules/fflate/umd/index.js') })
  const valid = await page.evaluate(async () => {
    const store = window.__omniframe_store
    const { zipSync, unzipSync, strFromU8, strToU8 } = window.fflate
    const files = unzipSync(new Uint8Array(await window.fixture.arrayBuffer()))
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    manifest.state.tracks[0].sceneDepth = 999
    files['manifest.json'] = strToU8(JSON.stringify(manifest))
    const before = store.getState()
    try { await before.loadOmniProject(new File([zipSync(files)], 'Invalid.omni')) }
    catch (error) { return error.message.includes('track depth') && store.getState() === before }
    return false
  })
  assert.equal(valid, true)
  assert.deepEqual(errors, [])
  console.log('PASS 72 perspective measurements, masked WebM and PNG agreement, undo, reverse seek, save, invalid depth', centers[0], centers[23])
} catch (e) {
  await page.screenshot({path:dir+'/failure.png'})
  console.error(errors)
  throw e
} finally {
  await browser.close()
}
