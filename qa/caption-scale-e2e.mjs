// Check normalized caption bounds across preview scales and an actual PNG download.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')

function bounds({ width, height, data }) {
  let left = width, right = -1, top = height, bottom = -1
  for (let i = 0; i < width * height; i++) {
    if (data[4 * i + 1] < 190 || data[4 * i + 2] < 190) continue
    const x = i % width, y = Math.floor(i / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return [left / width, top / height, (right + 1) / width, (bottom + 1) / height]
}

const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const id = name => page.getByTestId(name)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded' })
  await id('studio-scene').waitFor({ timeout: 60000 })
  await page.evaluate(async () => {
    const store = window.__omniframe_store
    const s = store.getState()
    s.newProject()
    s.setCustomSequenceDimensions(1280, 720)
    const cue = '1\n00:00:00,000 --> 00:00:02,000\nThe last ferry crosses the bay at dusk.\nWe can still hear the engine.'
    await s.importSubtitleFile(new File([cue], 'Evening.srt'))
    const c = store.getState().clips[0]
    s.setClipProp(c.id, { textStyle: { ...c.textStyle, color: '#ffffff', backgroundColor: '#00ffff', shadowMode: 'none' } })
    s.setPlayhead(1)
  })
  const boxes = {}
  for (const [quality, width] of [['full', 1280], ['medium', 854], ['low', 426]]) {
    await page.evaluate(quality => window.__omniframe_store.getState().setPreviewQuality(quality), quality)
    await page.waitForFunction(width => {
      const canvas = document.querySelector('#of-canvas')
      if (canvas?.width !== width) return false
      const center = canvas.getContext('2d').getImageData(width / 2, canvas.height * (0.5 + 250 / 720), 1, 1).data
      return center[1] > 190 && center[2] > 190
    }, width, { timeout: 12000 })
    const url = await page.locator('#of-canvas').evaluate(canvas => canvas.toDataURL())
    boxes[quality] = bounds(PNG.sync.read(Buffer.from(url.split(',')[1], 'base64')))
  }
  await id('export-options-toggle').click()
  const download = page.waitForEvent('download')
  await id('subset-export-png-option').click()
  const png = PNG.sync.read(readFileSync(await (await download).path()))
  assert.deepEqual([png.width, png.height], [1280, 720])
  boxes.png = bounds(png)
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().previewQuality), 'low')
  await id('export-options-toggle').click()
  const quick = page.waitForEvent('download')
  await id('subset-export-preview-png').click()
  const preview = PNG.sync.read(readFileSync(await (await quick).path()))
  assert.deepEqual([preview.width, preview.height], [426, 240])
  boxes.preview = bounds(preview)
  console.log('Normalized caption bounds', boxes)
  assert(boxes.full[0] > 0 && boxes.full[2] < 1 && boxes.full[3] < 1)
  for (const [mode, box] of Object.entries(boxes)) {
    assert(box.every((value, i) => Math.abs(value - boxes.full[i]) < 0.01), mode + ' layout changed by more than 1% of the frame')
  }
  // Hold the encoder callback while switching projects, then release it.
  // No download may escape, and the new project's monitor and quality win.
  const cleanup = await page.evaluate(async () => {
    const { exportStillPng } = await import('/src/lib/stillExport.ts')
    const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
    const store = window.__omniframe_store
    // The editor replaces its readback-optimized canvas during a full-size capture.
    const canvas = HTMLCanvasElement.prototype
    const original = canvas.toBlob
    let begin
    const encoding = new Promise(resolve => { begin = resolve })
    try {
      canvas.toBlob = callback => callback(null)
      const fail = await exportStillPng('project').then(() => 'encoded', error => error.message)
      canvas.toBlob = callback => begin(callback)
      const pending = exportStillPng('project').then(() => 'encoded', error => error.message)
      const finish = await Promise.race([encoding, pending.then(result => { throw new Error('Encoder was not held: ' + result) })])
      const concurrent = await exportStillPng('preview').then(() => 'encoded', error => error.message)
      store.getState().newProject()
      store.getState().setPreviewQuality('medium')
      finish(new Blob(['stale']))
      const stale = await pending
      const { fullSizeStill, exporting } = usePerformanceSettings.getState()
      return { fail, concurrent, stale, fullSizeStill, exporting, quality: store.getState().previewQuality }
    } finally {
      canvas.toBlob = original
    }
  })
  assert.match(cleanup.fail, /could not be encoded/)
  assert.match(cleanup.concurrent, /already running/)
  assert.match(cleanup.stale, /changed during export/)
  assert.equal(cleanup.fullSizeStill, false)
  assert.equal(cleanup.exporting, false)
  assert.equal(cleanup.quality, 'medium')
  assert.deepEqual(errors, [])
  console.log('PASS multiline subtitle layout at Full, Medium, Low and PNG export')
} finally {
  await browser.close()
}
