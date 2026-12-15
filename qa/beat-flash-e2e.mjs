import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const out = process.env.FLASH_OUTPUT || mkdtempSync(join(tmpdir(), 'omni-flash-'))
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${tmpdir()}/al2023/lib:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(60000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => !!window.__omniframe_store)
  const test = id => page.getByTestId(id)
  const clipId = await page.evaluate(() => {
    const s = window.__omniframe_store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#e09050'
    ctx.fillRect(0, 0, 320, 180)
    s().addAsset({ id: 'fixture', kind: 'image', name: 'Apricot', url: c.toDataURL(), duration: 6, width: 320, height: 180, size: 500 })
    s().addClipToTrack(s().ensureTrack('video'), 'fixture', 0)
    const id = s().clips[0].id
    s().setClipProp(id, { duration: 4 })
    s().selectClip(id)
    s().setPlayhead(0)
    s().setMonitorMode('program')
    s().setLeftTab('effects')
    s().setLeftOpen(true)
    s().setRightOpen(true)
    return id
  })
  await test('fx-catalog-search').fill('blackflash')
  await test('fx-target-clip').click()
  for (const [i, name] of ['black-flash', 'black-flash-2'].entries()) {
    await test('add-fx-tile-' + name).click()
    const fx = await page.evaluate(() => window.__omniframe_store.getState().clips[0].fxInstances.at(-1))
    assert.equal(fx.catalogId, name)
    const params = test('fxstack-params-' + fx.id)
    if (!(await params.isVisible())) await test('fxstack-toggleopen-' + fx.id).click()
    await params.getByRole('slider', { name: 'Tempo (BPM)' }).fill('60')
    await params.getByRole('slider', { name: 'Delay (%)' }).fill('25')
    if (i === 0) {
      await test('fxstack-select-' + fx.id + '-flashMode').selectOption('once')
      await test('fxstack-key-' + fx.id + '-blackFlash').click()
    }
    await page.evaluate(([id, bar, start]) => window.__omniframe_store.getState().setFxRange(id, bar, start, 2), [clipId, fx.id, i * 2])
  }
  async function pixel(t, expected) {
    await page.evaluate(t => window.__omniframe_store.getState().setPlayhead(t), t)
    await page.waitForFunction(expected => {
      const c = document.getElementById('of-canvas')
      const rgb = c?.getContext('2d')?.getImageData(c.width / 2, c.height / 2, 1, 1).data
      return !!rgb && expected.every((v, i) => Math.abs(rgb[i] - v) < 4)
    }, expected, { timeout: 10000 })
  }
  const clean = [224, 144, 80], dark = [49, 31, 17], punch = [17, 16, 14]
  await pixel(.25, dark)
  await pixel(1.25, clean)
  await pixel(2.25, punch)
  await pixel(2.9, clean)
  await page.screenshot({ path: join(out, 'stack.png') })
  const check = await page.evaluate(async id => {
    const s = window.__omniframe_store.getState
    s().selectClip(id)
    s().splitAt(2.125)
    const count = s().clips.length
    s().undo()
    const undone = s().clips.length
    s().redo()
    const bundle = await s().saveOmniProject('Beat timing')
    s().newProject()
    await s().loadOmniProject(new File([bundle], 'beat.omni'))
    const first = s().clips.find(c => c.start === 0).fxInstances[0]
    const second = s().clips.find(c => c.start === 2.125).fxInstances[0]
    return [count, undone, first.params.flashMode, first.keys.blackFlash[0].v, second.sourceOffset]
  }, clipId)
  assert.deepEqual(check, [2, 1, 'once', .78, .125])
  await pixel(3.25, punch)
  await pixel(0, clean)
  // Test exact frame times independently of the real-time recorder. Use a
  // half-open In/Out selection spanning the split and the first accented peak.
  await page.evaluate(() => {
    const store = window.__omniframe_store
    store.getState().setProjectFps(24)
    store.setState({ exportRange: { in: 2, out: 3 }, playhead: 1, previewQuality: 'low' })
  })
  await test('export-options-toggle').click()
  await page.screenshot({ path: join(out, 'export-menu.png') })
  const [frames] = await Promise.all([page.waitForEvent('download'), test('export-frames-option').click()])
  const zip = join(out, 'frames.zip')
  await frames.saveAs(zip)
  assert.ok(frames.suggestedFilename().endsWith('.24fps.zip'))
  const files = unzipSync(readFileSync(zip))
  assert.equal(Object.keys(files).length, 24)
  const red = Object.values(files).map((data, i) => {
    assert.equal(Object.keys(files)[i], 'frame-' + String(i + 1).padStart(6, '0') + '.png')
    const png = PNG.sync.read(Buffer.from(data))
    assert.deepEqual([png.width, png.height], [320, 180])
    return png.data[(90 * 320 + 160) * 4]
  })
  assert.equal(red.indexOf(Math.min(...red)), 6, 'deepest at 2.25 seconds')
  assert.ok(Math.abs(red[6] - punch[0]) < 4 && red[0] === 224 && red.at(-1) === 224)
  const rollback = await page.evaluate(async () => {
    const store = window.__omniframe_store
    const state = () => [store.getState().playhead, store.getState().previewQuality]
    const before = state()
    const { exportFrameSequence } = await import('/src/lib/frameSequence.ts')
    const controller = new AbortController()
    let reason
    try {
      await exportFrameSequence({ signal: controller.signal, onProgress: () => controller.abort() })
    } catch (error) { reason = error.name }
    const after = state()
    store.getState().clearExportRange()
    return [before, reason, after]
  })
  assert.deepEqual(rollback, [[1, 'low'], 'AbortError', [1, 'low']])
  console.log('PASS PNG ZIP, range count, frame numbering, exact peak after split, cancellation and preview restoration')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(async () => (await import('/src/lib/export.ts')).exportVideo({ format: 'webm' })),
  ])
  const file = join(out, 'timing.webm')
  await download.saveAs(file)
  // Use presentation time rather than frame indexes from the native VFR recording.
  const pixels = execFileSync(ffmpeg.path, ['-v', 'error', '-i', file, '-vf', 'fps=24,scale=96:54', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'])
  const signal = Array.from({ length: pixels.length / (96 * 54) }, (_, i) => pixels[(i * 54 + 27) * 96 + 48])
  const minima = Array.from({ length: 4 }, (_, i) => Math.min(...signal.slice(i * 24, (i + 1) * 24)))
  console.log({ out, samples: signal.length, minima, errors })
  assert.ok(signal.length >= 84 && signal.length <= 116)
  assert.ok(minima[0] < 78 && minima[1] > 130 && minima[2] < 70 && minima[3] < 70)
  assert.deepEqual(errors, [])
  console.log('PASS catalog, stack controls, single hit, repeated pulses, split, undo, reopen and WebM luminance')
} finally {
  await browser.close()
}
