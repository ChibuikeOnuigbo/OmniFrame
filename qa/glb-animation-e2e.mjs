import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'

// A white square travels right for 12 frames, then holds at its final position.
function makeGlb(external = false) {
  const bytes = Buffer.from(new Float32Array([
    -1,-1,0, 1,-1,0, 1,1,0, -1,-1,0, 1,1,0, -1,1,0,
    0, .5, -1,0,0, 0,0,0,
  ]).buffer)
  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Tile', mesh: 0, translation: [-1, 0, 0] }],
    buffers: [{ byteLength: bytes.length, uri: external ? 'tile.bin' : undefined }],
    bufferViews: [[0,72],[72,8],[80,24]].map(([byteOffset, byteLength]) => ({ buffer: 0, byteOffset, byteLength })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: [-1,-1,0], max: [1,1,0] },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [.5] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    animations: [{ name: 'Entrance', samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ emissiveFactor: [1, 1, 1] }],
  }))
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32)
  json.copy(padded)
  const words = (...n) => Buffer.from(new Uint32Array(n).buffer)
  return Buffer.concat([words(0x46546c67, 2, 28 + padded.length + bytes.length, padded.length, 0x4e4f534a),
    padded, words(bytes.length, 0x004e4942), bytes])
}

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--use-gl=swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } })
  const id = name => page.getByTestId(name)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    const canvas = document.createElement('canvas')
    canvas.getContext('2d').fillRect(0, 0, 300, 150)
    s().addAsset({ id: 'bg', kind: 'image', url: canvas.toDataURL(), name: 'Background', duration: 1, width: 300, height: 150, size: 500 })
    s().addClipToTrack(s().ensureTrack('video'), 'bg', 0)
    s().setClipProp(s().clips[0].id, { duration: 1 })
  })
  await id('left-tab-threed').click()
  await id('open-3d-asset-library').click()
  const pick = async buffer => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import GLB' }).click()])
    await chooser.setFiles({ name: 'Tile.glb', mimeType: 'model/gltf-binary', buffer })
  }
  await pick(makeGlb().subarray(0, 18))
  await id('asset-library-status').getByText(/Choose a GLB/).waitFor()
  await pick(makeGlb(true))
  await id('asset-library-status').getByText(/embedded/).waitFor()
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().scene3DObjects.length), 0)
  // Tile.glb deliberately shares its name with the moving node, not the scene.
  await pick(makeGlb())
  await id('blender-mode-camera').click()
  await page.getByRole('button', { name: 'Frame video plane' }).click()
  await id('grid-toggle-btn').click()
  await page.evaluate(async () => {
    const s = window.__omniframe_store.getState
    s().updateScene3DObject(s().selected3DObjectId, { scale: { x: .5, y: .5, z: .5 } })
    const project = await s().saveOmniProject('Entrance')
    s().newProject()
    await s().loadOmniProject(new File([project], 'Entrance.omni'))
  })
  await id('scene-camera-controls').waitFor()
  await page.waitForTimeout(550)
  const frame = async t => {
    await page.evaluate(t => window.__omniframe_store.getState().setPlayhead(t), t)
    await page.waitForTimeout(260)
    return id('three-canvas-element').evaluate(c => c.toDataURL())
  }
  const middle = await frame(.25)
  const end = await frame(.5)
  assert.ok(middle !== end, 'imported animation must move')
  assert.ok(end === await frame(.958), 'last pose must hold')
  assert.ok(middle === await frame(.25), 'backward seek must return to the same pose')
  await id('export-options-toggle').click()
  const [file] = await Promise.all([page.waitForEvent('download'), id('export-frames-option').click()])
  const zip = unzipSync(readFileSync(await file.path()))
  const names = Object.keys(zip).sort()
  assert.equal(names.length, 24)
  const centers = []
  for (const [i, name] of names.entries()) {
    const { data, width, height } = PNG.sync.read(Buffer.from(zip[name]))
    assert.deepEqual([width, height], [320, 180])
    const pixels = []
    for (let x = 0; x < 320; x++) if (data[(320 * 90 + x) * 4] > 120) pixels.push(x)
    assert.ok(Math.abs(pixels.length - 123) < 2, `frame ${i}, width ${pixels.length}, from ${pixels[0]} to ${pixels.at(-1)}`)
    const actual = (pixels[0] + pixels.at(-1)) / 2
    const expected = 159.5 - 0.4 * 90 / (Math.SQRT2 * Math.tan(Math.PI / 8)) * Math.max(0, 1 - i / 12)
    assert.ok(Math.abs(actual - expected) < 1, `frame ${i}: ${actual}, expected ${expected}`)
    centers.push(actual)
  }
  assert.deepEqual(errors, [])
  console.log('PASS GLB import, invalid inputs, save/open, seek, final hold and 24 projected frame positions', centers)
} finally { await browser.close() }
