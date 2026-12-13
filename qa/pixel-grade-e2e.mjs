// Run with Vite on port 5173. Read the actual program monitor after each edit.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import chrome from '@sparticuz/chromium'

const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const state = () => window.__omniframe_store.getState()
    state().newProject()
    state().setCustomSequenceDimensions(320, 180)
    state().setMonitorMode('program')
    const source = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
    const x = source.getContext('2d')
    x.fillStyle = '#ff0000'
    x.fillRect(0, 0, 160, 180)
    x.fillStyle = '#0000ff'
    x.fillRect(160, 0, 160, 180)
    state().addAsset({ id: 'plate', kind: 'image', name: 'Plate', url: source.toDataURL(), duration: 4, width: 320, height: 180, size: 1000 })
    const track = state().ensureTrack('video')
    state().addClipToTrack(track, 'plate', 0)
    state().setClipProp(state().selectedClipId, {
      duration: 4,
      effects: { cardFlip: 0 },
      effectKeys: { cardFlip: [{ t: 0, v: 0 }, { t: 2, v: 1 }] },
    })
    state().setPlayhead(0)
  })
  for (const time of [0, 2, 1]) {
    await page.evaluate(t => window.__omniframe_store.getState().setPlayhead(t), time)
    await page.waitForFunction(t => {
      const c = document.getElementById('of-canvas')
      const pixel = x => c.getContext('2d').getImageData(c.width * x, c.height / 2, 1, 1).data
      const left = pixel(.25), right = pixel(.75)
      if (t === 1) {
        return Math.max(left[0], left[2], right[0], right[2]) < 20 && Math.max(pixel(.5)[0], pixel(.5)[2]) > 100
      }
      return left[t] > 245 && right[2 - t] > 245
    }, time)
  }
  // The text-only catalog preset defaults to fully revealed. An image plate
  // cannot exercise this path, so compare two phases on a real text clip.
  const id = await page.evaluate(() => {
    const state = () => window.__omniframe_store.getState()
    state().addAsset({ id: 'type', kind: 'text', name: 'Sweep', duration: 4, size: 10 })
    state().addClipToTrack(state().ensureTrack('video'), 'type', 5)
    const id = state().selectedClipId
    state().setClipProp(id, {
      duration: 4, textStyle: { text: 'SWEEP', color: '#ffffff', fontSize: 48 },
      effects: { textTransformStart: 0, textTransformEnd: 100, textTransformPhase: 100 },
    })
    state().setPlayhead(6)
    return id
  })
  const brightPixels = (limit) => {
    const c = document.getElementById('of-canvas')
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let count = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 150 && d[i + 2] > 150) count++
    return count > 0 && count < limit && count
  }
  const full = await (await page.waitForFunction(brightPixels, 1e8)).jsonValue()
  await page.evaluate(id => window.__omniframe_store.getState().setClipEffect(id, { textTransformPhase: 20 }), id)
  const partial = await (await page.waitForFunction(brightPixels, full * .5)).jsonValue()
  assert.deepEqual(errors, [])
  console.log('PASS program monitor card flip at 0, 0.5 and 1 half-turn and Text Transform reveal', { full, partial })
} finally {
  await browser.close()
}
