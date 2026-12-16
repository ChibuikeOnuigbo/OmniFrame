// Run with Vite. FIXTURE may point to a local video, e.g. MDN's CC0 flower.mp4.
import assert from 'node:assert/strict'
import { basename, resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { chromium } from 'playwright'
import chrome from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'

const fixture = resolve(process.env.FIXTURE || 'qa/fixtures/pexels-cinematic-8s.webm')
const out = resolve(process.env.OUT || 'test-results/performance-settings')
const softwareCompositing = process.env.SOFTWARE_COMPOSITING === '1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: await chrome.executablePath(),
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    ...(softwareCompositing ? ['--disable-gpu-compositing'] : [])],
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(20000)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
  const shot = async name => {
    await page.mouse.move(2, 2)
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(out, name + '.png') })
  }
  const open = async () => {
    await page.getByTestId('settings-button').click()
    await page.getByRole('button', { name: /Playback & Performance/ }).click()
  }
  const close = () => page.getByRole('button', { name: 'Close settings' }).click()
  const profile = id => page.getByTestId('performance-profile-' + id)
  const limit = page.getByLabel('Playback render limit')
  const film = page.getByTestId('setting-filmstrips')
  const draft = page.getByTestId('setting-draft-3d')
  const proxy = page.getByTestId('setting-use-proxies')
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await open()
  assert.equal(await limit.inputValue(), '30')
  await profile('laptop').click()
  assert.equal(await draft.isChecked(), true)
  assert.equal(await film.isChecked(), false)
  assert.equal(await proxy.isChecked(), true)
  await shot('settings')
  await profile('quality').click()
  assert.equal(await draft.isChecked(), false)
  await draft.check()
  assert.equal(await proxy.isChecked(), false)
  await film.uncheck()
  await limit.selectOption('15')
  await page.reload({ waitUntil: 'networkidle' })
  await open()
  assert.equal(await limit.inputValue(), '15')
  assert.equal(await draft.isChecked(), true)
  assert.equal(await proxy.isChecked(), false)
  assert.equal(await film.isChecked(), false)
  assert.equal(await page.getByRole('radio', { name: /Full/i }).getAttribute('aria-checked'), 'true')
  await close()

  await page.evaluate(() => window.__omniframe_store.getState().newProject())
  await page.getByTestId('import-input').setInputFiles(fixture)
  await page.waitForFunction(name => window.__omniframe_store.getState().assets.some(a => a.name === name), basename(fixture))
  const dimensions = await page.evaluate(async name => {
    const state = () => window.__omniframe_store.getState()
    const asset = state().assets.find(a => a.name === name)
    const [w, h] = asset.height > asset.width ? [540, 960] : [960, 540]
    state().setCustomSequenceDimensions(w, h)
    state().addClipToTrack(state().ensureTrack('video'), asset.id, 0)
    state().setMonitorMode('program')
    state().setPlayhead(.35)
    state().setLeftTab('effects')
    window.perf = await import('/src/lib/performanceSettings.ts')
    return [w, h]
  }, basename(fixture))
  await page.locator('[data-testid="clip-filmstrip"][data-state="poster"]').first().waitFor()
  await page.waitForFunction(() => {
    const c = document.getElementById('of-canvas')
    return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 !== 3 && v > 50)
  })
  await page.getByTestId('fx-catalog-search').fill('RGB Levels')
  await page.getByTestId('add-fx-tile-levels-contrast').click()
  await page.getByTestId('fx-catalog-search').fill('Split Toning')
  await page.getByTestId('add-fx-tile-split-teal-amber').click()
  await page.getByTestId('native-effect-splitShadows').waitFor()
  const rate = Number(process.env.CPU_RATE || 1)
  const measure = async () => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    const result = await page.evaluate(async () => {
      const state = () => window.__omniframe_store.getState()
      const { previewMetrics: metrics, usePerformanceSettings } = window.perf
      state().setPlayhead(.35)
      await new Promise(resolve => setTimeout(resolve, 400))
      const startFrame = metrics.frames, presented = metrics.presented, start = performance.now()
      const samples = []
      let last = startFrame
      state().play()
      while (performance.now() - start < 1600) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        if (last !== metrics.frames) samples.push(metrics.renderMs)
        last = metrics.frames
      }
      const seconds = (performance.now() - start) / 1000
      const elapsed = state().playhead - .35
      state().pause()
      samples.sort((a,b) => a-b)
      const canvas = document.getElementById('of-canvas')
      return { quality: state().previewQuality, limit: usePerformanceSettings.getState().previewFps,
        size: [canvas.width, canvas.height], filter: getComputedStyle(canvas).filter,
        frames: last - startFrame, shown: metrics.presented - presented, seconds, elapsed, medianMs: samples[Math.floor(samples.length / 2)] }
    })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    assert.ok(result.frames > 1 && result.frames <= Math.ceil(result.seconds * result.limit) + 1, JSON.stringify(result))
    assert.ok(result.shown > 1 && result.shown <= result.frames, JSON.stringify(result))
    assert.ok(result.elapsed > 1, JSON.stringify(result))
    assert.equal(result.filter, 'none')
    return result
  }
  const full = await measure()
  assert.equal(full.limit, 15)
  assert.deepEqual(full.size, dimensions)
  await open()
  await profile('balanced').click()
  await close()
  await page.locator('[data-testid="clip-filmstrip"][data-state="rendered"]').first().waitFor()
  const balanced = await measure()
  await open()
  await profile('laptop').click()
  await close()
  const laptop = await measure()
  assert.equal(Math.max(...laptop.size), 854)
  await page.locator('[data-testid="clip-filmstrip"][data-state="poster"]').first().waitFor()
  await shot('editor')
  await open()
  await profile('fast').click()
  await close()
  const fast = await measure()
  assert.equal(Math.max(...fast.size), 426)
  await open()
  await profile('laptop').click()
  await limit.selectOption('15')
  await close()
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 45000 }),
    page.evaluate(async () => {
      window.__omniframe_store.setState({ exportRange: { in: .25, out: 2.25 } })
      await (await import('/src/lib/export.ts')).exportVideo({ format: 'webm' })
    }),
  ])
  const output = resolve(out, 'grade.webm')
  await download.saveAs(output)
  const record = execFileSync(ffmpeg.path, ['-v', 'error', '-i', output, '-map', '0:v:0', '-vsync', '0',
    '-vf', 'scale=12:8', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  const info = spawnSync(ffmpeg.path, ['-v', 'info', '-i', output, '-frames:v', '1', '-f', 'null', '-'], { encoding: 'utf8' })
  assert.equal(info.status, 0, info.stderr)
  assert.ok(info.stderr.split('\n').some(line => line.includes('Video:') && line.includes(dimensions.join('x'))), info.stderr)
  const frameBytes = 12 * 8 * 3
  const decoded = record.length / frameBytes
  assert.ok(decoded >= 2 && !record.subarray(0, frameBytes).equals(record.subarray(-frameBytes)), 'export contains moving footage')
  assert.deepEqual(await page.evaluate(() => {
    const { previewRenderFps, usePerformanceSettings } = window.perf
    return [window.__omniframe_store.getState().previewQuality, previewRenderFps(30), usePerformanceSettings.getState().exporting]
  }), ['medium', 15, false])

  await open()
  await profile('laptop').click()
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 680 })
    assert.equal(await page.getByTestId('performance-settings').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, 'performance overflow ' + width)
    await page.getByLabel('Search settings').fill('thumbnail')
    await page.getByTestId('settings-search-results').getByRole('button', { name: /Timeline filmstrips/ }).click()
    await page.waitForFunction(() => document.activeElement?.dataset.testid === 'setting-filmstrips')
    await page.getByRole('button', { name: /Playback & Performance/ }).click()
    if (width === 390) await shot('mobile')
  }
  assert.deepEqual(errors, [])
  const results = { fixture: basename(fixture), softwareCompositing, cpuRate: rate, full, balanced, laptop, fast, decoded, errors }
  writeFileSync(resolve(out, 'metrics.json'), JSON.stringify(results, null, 2))
  console.log('PASS preferences, filmstrip lifecycle, original video, grade, performance, export and responsive settings', results)
} finally {
  await browser.close()
}
