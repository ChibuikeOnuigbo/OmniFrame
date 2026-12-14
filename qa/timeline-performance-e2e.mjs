// Start Vite, then run node qa/timeline-performance-e2e.mjs.
// Time store updates and React commits in the editor, without video decoding.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import chrome, { inflate } from '@sparticuz/chromium'
import { chromium } from 'playwright'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox', '--use-gl=swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const state = store.getState()
    state.pause()
    state.addTextTitleClip('Benchmark', 1)
    const title = store.getState().clips.find(clip => clip.kind === 'text')
    if (!title) throw new Error('Missing title clip')
    const tracks = Array.from({ length: 6 }, (_, index) => ({
      id: 'track-' + index, type: 'video', height: 64, name: 'Track ' + index,
      muted: false, locked: false, hidden: false,
    }))
    const clips = Array.from({ length: 300 }, (_, index) => ({
      ...title,
      id: 'clip-' + index, name: 'Title ' + index, trackId: tracks[index % tracks.length].id,
      start: 1 + Math.floor(index / tracks.length) * 2,
    }))
    const markers = clips.map((clip, index) => ({
      id: 'marker-' + index, label: 'Note ' + index, kind: 'note', color: '#38bdf8',
      clipId: clip.id, time: clip.start + 0.5, clipOffset: 0.5,
    }))
    store.setState({ tracks, clips, markers, duration: 100, projectFps: 30, pxPerSec: 80, playhead: 0, selectedClipId: null, selectedClipIds: [] })
  })
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="clip-marker-flag"]').length === 300)
  assert.equal(await page.getByTestId('timeline-clip').count(), 300)
  assert.equal(await page.getByTestId('timeline-marker-group').count(), 50)
  const timings = await page.evaluate(async () => {
    const state = window.__omniframe_store.getState()
    const timeline = document.querySelector('[data-testid="timeline"]')
    const startCount = Number(timeline.dataset.renderCount)
    const selections = []
    for (let index = 0; index < 25; index++) {
      const commit = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timeline selection did not render')), 5000)
        const observer = new MutationObserver(() => {
          observer.disconnect()
          clearTimeout(timeout)
          resolve()
        })
        observer.observe(timeline, { attributeFilter: ['data-render-count'] })
      })
      const start = performance.now()
      state.selectClip('clip-' + index)
      await commit
      if (index >= 5) selections.push(performance.now() - start)
    }
    const endCount = Number(timeline.dataset.renderCount)
    const batches = []
    for (let batch = 0; batch < 11; batch++) {
      const start = performance.now()
      for (let index = 0; index < 20; index++) state.setPlayhead(index / 30)
      if (batch > 0) batches.push(performance.now() - start)
    }
    // Let React flush a batched update before checking for a timeline render.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return { selections, batches, selectionRenders: endCount - startCount, seekRenders: Number(timeline.dataset.renderCount) - endCount }
  })
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b)
    const middle = sorted.length / 2
    return (sorted[middle - 1] + sorted[middle]) / 2
  }
  console.log({ medianSelectionMs: median(timings.selections), median20PlayheadUpdatesMs: median(timings.batches), ...timings })
  assert.ok(timings.selectionRenders >= 25)
  assert.equal(timings.seekRenders, 0)

  await page.evaluate(() => {
    const state = window.__omniframe_store.getState()
    state.setPlayhead(0.5)
    state.setProjectFps(24)
  })
  assert.equal(await page.getByTestId('current-time').textContent(), '00:00:00:12')
  const flag = page.locator('[data-testid="clip-marker-flag"][data-clip-id="clip-0"]')
  await flag.click()
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().playhead), 1.5)
  await page.evaluate(() => window.__omniframe_store.getState().setClipProp('clip-0', { start: 2 }))
  await flag.click()
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().playhead), 2.5)
  const line = page.getByTestId('timeline-playhead-line')
  assert.equal(await line.getAttribute('data-on-marker'), 'true')
  await page.evaluate(() => window.__omniframe_store.getState().removeMarker('marker-0'))
  assert.equal(await line.getAttribute('data-on-marker'), 'false')

  await page.evaluate(() => {
    window.__omniframe_store.getState().addTransition({
      type: 'cross_dissolve', trackId: 'track-0', startTime: 2.9, duration: 0.2,
      fromClipId: 'clip-0', toClipId: 'clip-6', enabled: true, alignment: 'centered',
    })
  })
  const transition = page.getByTestId('timeline-transition')
  await transition.waitFor()
  await page.evaluate(() => window.__omniframe_store.getState().toggleTrackHidden('track-0'))
  assert.equal(await transition.count(), 0)
  await page.evaluate(() => window.__omniframe_store.getState().toggleTrackHidden('track-0'))
  await transition.waitFor()
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const state = store.getState()
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    context.fillStyle = '#f0c'
    context.fillRect(0, 0, canvas.width, canvas.height)
    const asset = { id: 'plate', name: 'Plate', kind: 'image', url: canvas.toDataURL(), duration: 4, width: canvas.width, height: canvas.height, size: 1000 }
    const clips = Array.from({ length: 40 }, (_, index) => ({
      id: 'image-' + index, name: 'Plate ' + index, trackId: 'track-0', assetId: asset.id,
      kind: 'image', start: index * 5, duration: 4, inPoint: 0, volume: 1, hidden: false,
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    }))
    store.setState({
      assets: [asset], clips, tracks: state.tracks.slice(0, 1), markers: [], transitions: [], duration: 200, playhead: 0,
      selectedClipId: null, selectedClipIds: [], selectedTransitionId: null, pxPerSec: 100,
    })
  })
  const first = page.locator('[data-clip-id="image-0"]')
  const last = page.locator('[data-clip-id="image-39"]')
  await first.getByTestId('clip-filmstrip-tile').first().waitFor()
  const deferred = page.locator('[data-testid="clip-filmstrip"][data-state="deferred"]')
  const initialDeferred = await deferred.count()
  assert.ok(initialDeferred >= 36 && initialDeferred < 40)
  assert.equal(await last.getByTestId('clip-filmstrip').getAttribute('data-state'), 'deferred')
  await last.scrollIntoViewIfNeeded()
  await last.getByTestId('clip-filmstrip-tile').first().waitFor()
  assert.equal(await first.getByTestId('clip-filmstrip').getAttribute('data-state'), 'deferred')
  await first.scrollIntoViewIfNeeded()
  await first.getByTestId('clip-filmstrip-tile').first().waitFor()
  console.log('Offscreen filmstrips deferred at launch:', initialDeferred, 'of 40. Last and first rendered after scrolling.')

  // Drag past the end of the effect, then pull the left edge back. A trim
  // computed against the previous move loses the effect and its source clock.
  await page.evaluate(() => {
    const state = window.__omniframe_store.getState()
    state.addFxInstance('image-0', 'essential-color-hold', { inP: 0, duration: 1 })
    state.selectClips(['image-0', 'image-1'])
  })
  const tile = first.getByTestId('clip-filmstrip-tile').first()
  const initialTime = Number(await tile.getAttribute('data-frame-time'))
  const handle = await first.getByTestId('trim-left').boundingBox()
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 150, y, { steps: 4 })
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().clips[0].fxInstances.length), 0)
  await page.mouse.move(x + 50, y, { steps: 4 })
  assert.equal(Number(await tile.getAttribute('data-frame-time')), initialTime, 'keep existing tiles during the gesture')
  await page.mouse.up()
  await page.waitForFunction(() => {
    const tile = document.querySelector('[data-clip-id="image-0"] [data-testid="clip-filmstrip-tile"]')
    return Number(tile?.dataset.frameTime) > 0.5
  })
  const trimmed = await page.evaluate(() => {
    const { clips, inInteraction } = window.__omniframe_store.getState()
    const fx = clips[0].fxInstances[0]
    return {
      inInteraction, spans: clips.slice(0, 2).map(clip => [clip.start, clip.inPoint, clip.duration]),
      effect: [fx.sourceOffset, fx.duration],
    }
  })
  assert.deepEqual(trimmed, { inInteraction: false, spans: [[0.5, 0.5, 3.5], [5.5, 0.5, 3.5]], effect: [0.5, 0.5] })
  console.log('PASS reversing a group trim restores effect timing and refreshes tiles on release')

  await page.evaluate(() => {
    const store = window.__omniframe_store
    const track = { id: 'waveform-lane', type: 'audio', name: 'Audio', height: 64, muted: true, locked: false, hidden: false }
    const asset = {
      id: 'waveform-source', name: 'Waveform fixture', kind: 'audio', url: '', duration: 4,
      width: 0, height: 0, size: 0, waveform: Array.from({ length: 256 }, (_, index) => index / 255),
    }
    const clips = Array.from({ length: 120 }, (_, index) => ({
      id: 'waveform-' + index, name: 'Audio ' + index, trackId: track.id, assetId: asset.id,
      kind: 'audio', start: 1 + index * 5, duration: 4, inPoint: 0, volume: 1, hidden: false,
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
    }))
    store.setState({
      assets: [asset], clips, tracks: [track], markers: [], transitions: [], duration: 600, playhead: 0,
      selectedClipId: null, selectedClipIds: [], selectedTransitionId: null, pxPerSec: 100,
    })
  })
  const firstWaveformClip = page.locator('[data-clip-id="waveform-0"]')
  const lastWaveformClip = page.locator('[data-clip-id="waveform-119"]')
  const firstWaveform = firstWaveformClip.getByTestId('clip-waveform')
  const lastWaveform = lastWaveformClip.getByTestId('clip-waveform')
  await firstWaveform.waitFor()
  assert.equal(await page.getByTestId('timeline-clip').count(), 120)
  assert.equal(await lastWaveformClip.getByTestId('trim-left').count(), 1)
  assert.equal(await firstWaveform.locator('i').count(), 256)
  assert.equal(await lastWaveform.count(), 0)
  const initialBars = await page.locator('[data-testid="clip-waveform"] > i').count()
  assert.ok(initialBars <= 6 * 256, `Too many waveform bars in view: ${initialBars}`)

  await page.evaluate(() => window.__omniframe_store.getState().setClipProp('waveform-119', { inPoint: 2, duration: 2, volume: 0.25 }))
  await lastWaveformClip.scrollIntoViewIfNeeded()
  await lastWaveform.waitFor()
  await firstWaveform.waitFor({ state: 'detached' })
  assert.equal(await lastWaveform.getAttribute('data-source-offset'), '2.0000')
  assert.equal(await lastWaveform.getAttribute('data-applied-volume'), '0.250')
  assert.equal(await lastWaveform.locator('i').count(), 128)
  assert.equal(await lastWaveform.locator('i').first().getAttribute('data-peak'), '0.5020')
  await firstWaveformClip.scrollIntoViewIfNeeded()
  await firstWaveform.waitFor()
  await lastWaveform.waitFor({ state: 'detached' })
  console.log(`PASS 120 audio clip shells remain mounted with ${initialBars} of 30720 waveform bars initially in view`)

  assert.deepEqual(errors, [])
  console.log('PASS timeline selection, playhead, timecode, moving markers, and track visibility')
} finally {
  await browser.close()
}
