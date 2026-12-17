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
const dir = 'qa-output/camera-path'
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
function center(bytes, channels) {
  let sum = 0, count = 0
  for (let i = 0; i < 320 * 180; i++) {
    if (bytes[i * channels] > 90) { sum += i % 320; count++ }
  }
  assert.ok(count > 200, 'geometry absent from camera frame')
  return sum / count
}
try {
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await id('studio-scene').waitFor()
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    c.getContext('2d').fillRect(0, 0, 320, 180)
    s().addAsset({ id: 'black', kind: 'image', url: c.toDataURL(), width: 320, height: 180, name: 'Plate', duration: 1, size: 500 })
    s().addClipToTrack(s().ensureTrack('video'), 'black', 0)
    const id = s().clips[0].id
    s().setClipProp(id, { duration: 1 })
    s().setClipKeyframe(id, 'wheel_rotation', 0, 0, 'linear')
    s().addScene3DObject({
      id: 'cube', type: 'cube', name: 'Test cube', position: { x: 0, y: 0, z: .4 },
      scale: { x: .35, y: .35, z: .005 }, rotation: { x: 0, y: 0, z: 0 },
      color: '#ffc469', metalness: 0, roughness: 1,
    })
    s().setPlayhead(0)
    s().setIs3DMode(true)
  })
  await id('blender-mode-camera').click()
  await page.getByRole('button', { name: 'Frame video plane' }).click()
  await id('grid-toggle-btn').click()
  await page.waitForTimeout(300)
  const initial = await state()
  assert.equal(initial.grid, false)
  assert.ok(Math.abs(initial.camera.view.radius - (1 + Math.SQRT2)) < 1e-6)
  await id('blender-mode-object').click()
  await id('blender-mode-camera').click()
  assert.deepEqual((await state()).camera, initial.camera, 'switching tools must preserve framing')
  await id('toggle-camera-key').click()
  await page.getByLabel('Camera easing').selectOption('linear')
  const start = await state()
  const canvas = id('three-canvas-wrapper')
  const rect = await canvas.boundingBox()
  const checkToolbar = async box => {
    const controls = await id('scene-camera-controls').boundingBox()
    const tools = await page.locator('.scene-tools').boundingBox()
    assert.ok(controls.y + controls.height <= box.y && tools.y >= box.y + box.height,
      'camera controls must stay outside the frame')
  }
  await checkToolbar(rect)
  assert.ok(Math.abs(rect.width / rect.height - 16 / 9) < .01)
  await seek(.75)
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(x + 46, y, { steps: 9 })
  await page.mouse.up({ button: 'right' })
  const end = await state()
  assert.equal(end.history, start.history + 1, 'one camera gesture must use a single undo step')
  assert.equal(end.camera.keys.length, 2)
  assert.ok(end.camera.keys[1].view.x < -.4)
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  assert.deepEqual((await state()).camera, start.camera)
  await page.evaluate(() => window.__omniframe_store.getState().redo())
  assert.deepEqual((await state()).camera, end.camera)
  await page.getByTitle('Previous camera keyframe').click()
  assert.equal((await state()).time, 0)
  await page.getByTitle('Next camera keyframe').click()
  assert.equal((await state()).time, .75)
  await id('toggle-camera-key').click()
  assert.equal((await state()).camera.keys.length, 1)
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  await seek(.375)
  const middle = await frame()
  await page.screenshot({ path: dir + '/camera.png' })
  await page.evaluate(async () => {
    const s = window.__omniframe_store.getState
    window.fixture = await s().saveOmniProject('Moving camera')
    s().newProject()
    if (s().sceneCamera || !s().sceneGridVisible) throw Error('camera leaked into a new project')
    await s().loadOmniProject(new File([window.fixture], 'Camera.omni'))
  })
  await id('scene-camera-controls').waitFor()
  await page.waitForTimeout(550)
  assert.deepEqual((await state()).camera, end.camera)
  assert.equal((await state()).grid, false)
  assert.ok((await frame()) === middle, 'reopening must restore the same camera pixels')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setLeftOpen(false)
    s.setRightOpen(false)
  })
  await page.waitForTimeout(450)
  const narrow = await canvas.boundingBox()
  await checkToolbar(narrow)
  assert.ok(Math.abs(narrow.width / narrow.height - 16 / 9) < .015)
  assert.deepEqual((await state()).camera, end.camera)
  await page.screenshot({ path: dir + '/narrow.png' })
  const zip = unzipSync(readFileSync(await download('export-frames-option')))
  const centers = Object.keys(zip).sort().map(name => center(PNG.sync.read(Buffer.from(zip[name])).data, 4))
  assert.equal(centers.length, 24)
  assert.ok(centers[18] - centers[0] > 50)
  // Use a thin target. A thick cube exposes its side during a pan, shifting its silhouette.
  const { x: offset, radius } = end.camera.keys[1].view
  const delta = -offset * 90 / ((radius - .4) * Math.tan(Math.PI / 8))
  for (const [i, x] of centers.entries()) {
    const projected = 159.5 + delta * Math.min(i / 18, 1)
    assert.ok(Math.abs(x - projected) < 1, `frame ${i} has center ${x}, expected ${projected}`)
  }
  assert.ok(centers.slice(18).every(x => x === centers[18]))
  const webm = await download('export-fixed-webm')
  const rgb = execFileSync(ffmpeg.path, ['-v','error','-i',webm,'-vsync','0','-f','rawvideo','-pix_fmt','rgb24','-'], { maxBuffer: 6e6 })
  const size = 320 * 180 * 3
  assert.equal(rgb.length, size * 24)
  for (let i = 0; i < 24; i++) assert.ok(Math.abs(center(rgb.subarray(i * size), 3) - centers[i]) < 1)
  assert.equal((await state()).time, .375)
  // Corrupt only the test archive. Production builds do not serve node_modules.
  await page.addScriptTag({ path: resolve('node_modules/fflate/umd/index.js') })
  const checked = await page.evaluate(async () => {
    const store = window.__omniframe_store
    const { zipSync, unzipSync, strFromU8, strToU8 } = window.fflate
    const files = unzipSync(new Uint8Array(await window.fixture.arrayBuffer()))
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    const keys = manifest.state.sceneCamera.keys
    keys[1].time = keys[0].time
    files['manifest.json'] = strToU8(JSON.stringify(manifest))
    const before = store.getState()
    try { await before.loadOmniProject(new File([zipSync(files)], 'Invalid.omni')) }
    catch (error) { return error.message.includes('3D camera') && store.getState() === before }
    return false
  })
  assert.equal(checked, true, 'invalid keys must be rejected atomically')
  // The imported rectangle has a translated parent and a non-uniformly scaled child.
  // It should be 1.6 world units wide, centered on the scene pivot after reopening.
  await page.evaluate(async () => {
    const s = window.__omniframe_store.getState
    const points = new Float32Array([-2,-1,0, 2,-1,0, 2,1,0, -2,-1,0, 2,1,0, -2,1,0])
    const uri = 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...new Uint8Array(points.buffer)))
    const model = {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
      nodes: [{ translation: [50, -90, 72], children: [1] }, { scale: [3, 2, 1], mesh: 0 }],
      buffers: [{ uri, byteLength: points.byteLength }],
      bufferViews: [{ buffer: 0, byteLength: points.byteLength }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: [-2,-1,0], max: [2,1,0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ emissiveFactor: [1, 0, 0] }],
    }
    const modelUrl = 'data:model/gltf+json;base64,' + btoa(JSON.stringify(model))
    s().updateScene3DObject('cube', { modelUrl, name: 'Offset card', scale: { x: 1, y: 1, z: 1 } })
    const packed = await s().saveOmniProject('Offset')
    s().newProject()
    await s().loadOmniProject(new File([packed], 'Offset.omni'))
  })
  await id('scene-camera-controls').waitFor()
  await page.waitForTimeout(600)
  const models = unzipSync(readFileSync(await download('export-frames-option')))
  const names = Object.keys(models).sort()
  assert.equal(names.length, 24)
  for (const i of [0, 9, 18]) {
    const { data } = PNG.sync.read(Buffer.from(models[names[i]]))
    const projected = 159.5 + delta * i / 18
    assert.ok(Math.abs(center(data, 4) - projected) < 1)
    const width = Array.from({ length: 320 }, (_, x) => data[(90 * 320 + x) * 4]).filter(red => red > 90).length
    assert.ok(Math.abs(width - 1.6 * 90 / ((radius - .4) * Math.tan(Math.PI / 8))) < 2)
  }
  console.log('PASS offset glTF after reopen and 3D frame export')
  assert.deepEqual(errors, [])
  console.log('PASS camera gesture history, 24 PNG/WebM positions, resize, grid, save/open and invalid keys', centers)
} catch (err) {
  await page.screenshot({ path: dir + '/failure.png' })
  throw err
} finally { await browser.close() }
