// Run against a local Vite dev server. The project is read in a disposable browser context.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const [, , project, name, quality = 'medium'] = process.argv
// Full quality intentionally bypasses the preview cache.
if (!project || !name || !['low', 'medium', 'high'].includes(quality)) {
  throw Error('Usage: node qa/benchmark-project-preview.mjs project.omni "Clip name" [low|medium|high]')
}
const url = new URL(process.env.URL || 'http://localhost:5173/#studio')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local Studio server')
url.hash = 'studio'
const options = { args: ['--autoplay-policy=no-user-gesture-required'] }
if (process.env.PW_EXE) {
  options.executablePath = process.env.PW_EXE
} else if (process.platform === 'linux') {
  await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
  process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  options.executablePath = await chrome.executablePath()
  options.args.push('--use-gl=swiftshader')
}
const browser = await chromium.launch(options)
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url.href, { waitUntil: 'networkidle' })
  await page.getByTestId('studio-scene').waitFor()
  assert.equal(new URL(page.url()).origin, url.origin)
  const generation = await page.evaluate(() => window.__omniframe_store.getState().projectGeneration)
  await page.getByTestId('omni-project-input').setInputFiles(project)
  await page.waitForFunction(g => window.__omniframe_store.getState().projectGeneration !== g, generation)
  await page.waitForFunction(() => window.__omniframe_store.getState().clips.length > 0)
  if (await page.evaluate(() => window.__omniframe_store.getState().is3DMode)) {
    await page.getByTestId('three-canvas-element').waitFor()
    await page.getByTestId('camera-preview').waitFor({ state: 'attached' })
  }
  const report = await page.evaluate(async ({ name, quality }) => {
    const state = window.__omniframe_store.getState
    const { previewMetrics, usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
    const { renderPreview, usePreviewCache } = await import('/src/lib/previewCache.ts')
    const matches = state().clips.filter(c => c.name === name)
    if (matches.length !== 1) throw Error('Select a unique clip name in the active sequence.')
    const clip = matches[0]
    if (clip.duration < 0.5) throw Error('Use a clip at least half a second long.')
    state().pause()
    usePerformanceSettings.getState().setPreviewFps(30)
    usePerformanceSettings.getState().setDraft3D(false)
    state().setPreviewQuality(quality)
    const view = document.querySelector('#of-three-canvas')
    const shot = document.querySelector('[data-testid="camera-preview"]')
    if (state().is3DMode && (!view || !shot || state().activeBlenderMode !== 'camera'))
      throw Error('Save the 3D project in Camera View before measuring it.')
    const liveDraws = () => Number(view?.dataset.renderedFrames || 0)
    const previewDraws = () => Number(shot?.dataset.presented || 0)
    const start = performance.now()
    await renderPreview(clip.id)
    const prepareMs = performance.now() - start
    const { range, error } = usePreviewCache.getState()
    if (!range) throw Error(error || 'The clip could not be cached.')
    const passes = []
    const seconds = range.end - range.start
    for (const cached of [false, true, true, false, false, true]) {
      usePreviewCache.setState({ enabled: cached })
      state().setPlayhead(range.start)
      await new Promise(resolve => setTimeout(resolve, 450))
      const samples = []
      const original = liveDraws(), preview = previewDraws()
      state().play()
      let frame = previewMetrics.presented
      const t = performance.now()
      while (state().playing && state().playhead < range.end - 0.02 && performance.now() - t < seconds * 1000 + 4000) {
        await new Promise(requestAnimationFrame)
        if (frame !== previewMetrics.presented) samples.push(previewMetrics.renderMs)
        frame = previewMetrics.presented
      }
      const elapsedMs = performance.now() - t
      state().pause()
      if (!samples.length || state().playhead < range.end - 0.02 || usePreviewCache.getState().range !== range)
        throw Error('Incomplete playback or cache invalidated during measurement.')
      const draws = range.scene ? { webgl: liveDraws() - original, cameraPreview: previewDraws() - preview } : {}
      if (range.scene && !(cached ? draws.cameraPreview : draws.webgl)) {
        throw Error('No camera frames displayed ' + JSON.stringify({
          cached, draws, elapsedMs, prepareMs, quality: state().previewQuality,
          connected: [view.isConnected, shot.isConnected], passes,
        }))
      }
      passes.push({ cached, presentations: samples.length, elapsedMs, renderMs: samples.reduce((a, b) => a + b, 0), ...draws })
    }
    function summary(enabled) {
      const subset = passes.filter(p => p.cached === enabled)
      const sum = key => subset.reduce((a, p) => a + p[key], 0)
      return {
        ...(range.scene ? { webgl: sum('webgl'), cameraPreview: sum('cameraPreview') } : {}),
        presentationsPerSecond: sum('presentations') * 1000 / sum('elapsedMs'),
        meanSyncRenderMs: sum('renderMs') / sum('presentations'),
      }
    }
    return { quality, logicalCpus: navigator.hardwareConcurrency, deviceMemoryGB: navigator.deviceMemory,
      range, prepareMs, live: summary(false), cached: summary(true), passes }
  }, { name, quality })
  assert.deepEqual(errors, [])
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
