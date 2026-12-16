// Run against a Vite development server with a saved 3D camera project.
// Counts displayed scene draws, including repeated source timestamps.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

assert.ok(process.argv[2], 'Pass a .omni project with at least 4.1 seconds of content')
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({
  executablePath: await chrome.executablePath(),
  args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.getByTestId('omni-project-input').setInputFiles(resolve(process.argv[2]))
  await page.getByTestId('scene-camera-controls').waitFor()
  const rows = await page.evaluate(async () => {
    const { usePerformanceSettings, previewMetrics: stats } = await import('/src/lib/performanceSettings.ts')
    const state = window.__omniframe_store.getState
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    const sample = async (quality, draft = false) => {
      state().pause()
      state().setPreviewQuality(quality)
      usePerformanceSettings.getState().setDraft3D(draft)
      state().setPlayhead(.1)
      await sleep(900)
      const canvas = document.querySelector('#of-three-canvas')
      const sceneCount = () => Number(canvas.dataset.renderedFrames)
      const program = stats.presented, scene = sceneCount(), start = performance.now()
      const times = []
      let last = program
      state().play()
      while (state().playing && state().playhead < 4.1) {
        await new Promise(requestAnimationFrame)
        if (stats.presented !== last) times.push(stats.renderMs)
        last = stats.presented
        if (performance.now() - start > 30000) throw new Error('Playback stalled')
      }
      const elapsed = (performance.now() - start) / 1000
      const sceneFrames = sceneCount() - scene
      const row = {
        quality, draft, elapsed, end: state().playhead,
        programFrames: stats.presented - program, sceneFrames, drawsPerSecond: sceneFrames / elapsed,
        width: stats.width, height: stats.height,
      }
      state().pause()
      times.sort((a, b) => a - b)
      await sleep(700)
      return { ...row, pausedWidth: stats.width,
        meanMs: times.reduce((a, b) => a + b, 0) / times.length, medianMs: times[Math.floor(times.length / 2)] }
    }
    return [
      await sample('low'), await sample('medium'), await sample('low'),
      await sample('medium', true), await sample('high', true), await sample('full', true),
    ]
  })
  assert.deepEqual(errors, [])
  for (const row of rows) {
    assert.ok(row.sceneFrames > 0 && row.programFrames > 0 && row.end >= 4.1, JSON.stringify(row))
    assert.equal(row.width, row.draft && row.quality !== 'full' ? rows[0].width : row.pausedWidth)
  }
  console.log(JSON.stringify(rows, null, 2))
} finally {
  await browser.close()
}
