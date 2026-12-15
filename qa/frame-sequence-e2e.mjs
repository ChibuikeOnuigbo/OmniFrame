import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'

const dir = mkdtempSync(join(tmpdir(), 'omni-frames-'))
const file = join(dir, 'ramp.webm')
// Millisecond container timestamps round 1/24 s upward to 42 ms. A decoder
// seeking to exactly 41.667 ms can return frame zero again.
execFileSync(ffmpeg.path, [
  '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=size=320x180:rate=24:duration=1,geq=lum=24+N*8:cb=128:cr=128',
  '-c:v', 'libvpx-vp9', '-threads', '2', '-lossless', '1', '-g', '12', file,
])
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${tmpdir()}/al2023/lib:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(60000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__omniframe_store !== undefined)
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.id = 'ramp'
    input.type = 'file'
    document.body.appendChild(input)
  })
  await page.locator('#ramp').setInputFiles(file)
  const result = await page.evaluate(async () => {
    const { exportFrameSequence } = await import('/src/lib/frameSequence.ts')
    const { unzipSync } = await import('/node_modules/fflate/esm/browser.js')
    const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
    const store = window.__omniframe_store, s = store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    await s().importFiles(document.getElementById('ramp').files)
    s().addClipToTrack(s().ensureTrack('video'), s().assets[0].id, 0)
    s().setPlayhead(.375)
    store.setState({ previewQuality: 'low' })
    const data = await exportFrameSequence()
    const archive = unzipSync(new Uint8Array(await data.arrayBuffer()))
    const values = []
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    for (const png of Object.values(archive)) {
      const image = await createImageBitmap(new Blob([png], { type: 'image/png' }))
      ctx.drawImage(image, 0, 0, 4, 4)
      values.push(ctx.getImageData(1, 1, 1, 1).data[0])
      image.close()
    }
    const state = () => [s().playhead, s().previewQuality, usePerformanceSettings.getState().exporting, usePerformanceSettings.getState().fullSizeStill]
    const restored = state()
    const aborts = []
    for (const change of [() => s().setPlayhead(.7), () => s().newProject()]) {
      try { await exportFrameSequence({ onProgress: change }) }
      catch (err) { aborts.push([err.message, ...state()]) }
    }
    return { values, restored, aborts, clips: s().clips.length }
  })
  console.log(result)
  assert.deepEqual(errors, [])
  assert.equal(result.values.length, 24)
  assert.ok(result.values.every((v, i, values) => i === 0 || v - values[i - 1] >= 6), 'missing or repeated source frame')
  assert.deepEqual(result.restored, [.375, 'low', false, false])
  assert.equal(result.aborts.length, 2)
  for (const [i, [error, playhead, , exporting, fullSize]] of result.aborts.entries()) {
    assert.match(error, /timeline changed/)
    assert.equal(playhead, i === 0 ? .7 : 0)
    assert.ok(!exporting && !fullSize)
  }
  assert.equal(result.clips, 0)
  console.log('PASS all 24 WebM frames in order, manual seek and project replacement during export')
} finally {
  await browser.close()
}
