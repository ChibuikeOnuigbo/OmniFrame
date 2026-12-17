// The image plate stays black. All visible movement has to come from the 3D scene.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--use-gl=swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 840 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.getByTestId('studio-scene').waitFor()
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const s = store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    canvas.getContext('2d').fillRect(0, 0, 320, 180)
    s().addAsset({ id: 'plate', kind: 'image', name: 'Black', url: canvas.toDataURL(), width: 320, height: 180, duration: 1, size: 500 })
    s().addClipToTrack(s().ensureTrack('video'), 'plate', 0)
    const id = s().clips[0].id
    s().setClipProp(id, { duration: 1 })
    s().setClipKeyframe(id, 'wheel_rotation', 0, 0, 'linear')
    s().setClipKeyframe(id, 'wheel_rotation', 1, 180, 'linear')
    s().addScene3DObject({
      id: 'test', name: 'Bar', type: 'cube', color: '#ffd957', roughness: .7, metalness: .1,
      position: { x: 0, y: 0, z: 1 }, scale: { x: 1.6, y: .25, z: .25 }, rotation: { x: 0, y: 0, z: 0 },
    })
    s().selectClip(id)
    s().setPlayhead(.875)
    s().setIs3DMode(true)
    store.setState({ exportRange: { in: .25, out: .75 } })
  })
  await page.getByTestId('blender-mode-camera').click()
  const download = async id => {
    await page.getByTestId('export-options-toggle').click()
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id).click()])
    return file.path()
  }
  const zip = unzipSync(readFileSync(await download('export-frames-option')))
  const frames = Object.keys(zip).sort().map(name => PNG.sync.read(Buffer.from(zip[name])))
  assert.equal(frames.length, 12)
  const movie = await download('export-fixed-webm')
  const decoded = execFileSync(ffmpeg.path, [
    '-v', 'error', '-i', movie, '-vsync', '0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { maxBuffer: 5e6 })
  const size = 320 * 180
  assert.equal(decoded.length, size * 3 * 12)
  const moments = []
  for (const [index, frame] of frames.entries()) {
    assert.equal(frame.width, 320)
    assert.equal(frame.height, 180)
    let bright = 0, moment = 0, diff = 0
    for (let i = 0; i < size; i++) {
      if (frame.data[4 * i] > 90) {
        bright++
        moment += (i % 320 - 159.5) * (Math.floor(i / 320) - 89.5)
      }
      for (let j = 0; j < 3; j++) diff += Math.abs(frame.data[i * 4 + j] - decoded[(index * size + i) * 3 + j])
    }
    assert.ok(bright > 500, 'geometry is absent')
    assert.ok(diff / (size * 3) < 5, 'WebM does not match PNG pose at ' + index)
    moments.push(moment / bright)
  }
  assert.ok(moments[0] < -200 && Math.abs(moments[6]) < 5 && moments[11] > 200, 'expected 45°, 90° and 127.5° poses')
  assert.equal(new Set(moments.map(m => m.toFixed(2))).size, 12)
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const unsubscribe = store.subscribe((s, previous) => {
      if (s.playhead === previous.playhead || previous.playhead !== .25) return
      unsubscribe()
      s.updateScene3DObject('test', { color: '#b50000' })
    })
  })
  const downloads = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await page.getByTestId('export-options-toggle').click()
  await page.getByTestId('export-frames-option').click()
  await page.getByRole('status').filter({ hasText: 'timeline changed' }).waitFor()
  assert.deepEqual(downloads, [])
  assert.deepEqual(await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return [s.playhead, s.is3DMode, s.playing]
  }), [.875, true, false])

  // Vite also exposes the private performance flags for a direct assertion.
  if (await page.locator('script[src="/@vite/client"]').count()) {
    const state = await page.evaluate(async () => {
      const { exportFrameSequence } = await import('/src/lib/frameSequence.ts')
      const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
      const s = window.__omniframe_store.getState
      let failure
      try {
        await exportFrameSequence({ onProgress: () => s().updateScene3DObject('test', { color: '#0000b5' }) })
      } catch (err) { failure = err.message }
      return [failure, s().playhead, s().is3DMode, usePerformanceSettings.getState().exporting]
    })
    assert.match(state[0], /timeline changed/)
    assert.deepEqual(state.slice(1), [.875, true, false])
  }
  assert.deepEqual(errors, [])
  console.log('PASS 12 distinct keyed 3D poses, PNG and WebM agreement, In/Out, scene edits and state restoration')
} finally { await browser.close() }
