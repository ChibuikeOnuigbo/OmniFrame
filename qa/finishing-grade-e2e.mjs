// Run against Vite. Exercise the effect browser, real program pixels and project archive.
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import chrome, { inflate } from '@sparticuz/chromium'
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = tmpdir() + '/al2023/lib:' + tmpdir() + ':' + (process.env.LD_LIBRARY_PATH || '')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const state = () => window.__omniframe_store.getState()
    state().newProject()
    state().setCustomSequenceDimensions(320, 180)
    const source = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
    const ctx = source.getContext('2d')
    for (const [i, gray] of [0, 64, 192, 255].entries()) {
      ctx.fillStyle = 'rgb(' + [gray, gray, gray].join(',') + ')'
      ctx.fillRect(80 * i, 0, 80, 180)
    }
    state().addAsset({ id: 'ramp', kind: 'image', name: 'Ramp', url: source.toDataURL(), duration: 4, width: 320, height: 180, size: 1000 })
    state().addClipToTrack(state().ensureTrack('video'), 'ramp', 0)
    state().setLeftTab('effects')
    state().setRightOpen(true)
    state().setMonitorMode('program')
    state().setPlayhead(0)
  })
  const check = async (time, mode) => {
    await page.evaluate(t => window.__omniframe_store.getState().setPlayhead(t), time)
    await page.waitForFunction(mode => {
      const c = document.getElementById('of-canvas')
      const [a, b, d, e] = [1, 3, 5, 7].map(x => c.getContext('2d').getImageData(c.width * x / 8, c.height / 2, 1, 1).data)
      if (mode === 'plain') return a[0] === 0 && b[0] === 64 && b[2] === 64 && d[2] === 192 && e[0] === 255
      if (mode === 'midtone') return a[0] === 12 && e[0] === 247
      if (mode === 'matte') return a[0] === 23 && e[0] === 239
      return a[0] === 0 && e[2] === 255 && b[2] > b[0] + 15 && d[0] > d[2] + 15
    }, mode)
  }
  await check(0, 'plain')
  const search = page.getByTestId('fx-catalog-search')
  await search.fill('RGB Levels')
  // A layer audition without a selected clip must render the pixel grade,
  // leave the source untouched and restore the clean frame when stopped.
  await page.evaluate(() => window.__omniframe_store.getState().selectClip(null))
  assert.ok(await page.getByTestId('fx-target-clip').isDisabled())
  await page.getByTestId('fx-tile-levels-matte').click()
  assert.equal(await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.pause()
    return s.visualPreview?.kind
  }), 'adjustment-layer')
  await check(0, 'matte')
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.stopVisualPreview()
    s.selectClip(s.clips[0].id)
  })
  await check(0, 'plain')
  await page.getByTestId('fx-target-clip').click()
  await page.getByTestId('add-fx-tile-levels-matte').click()
  await check(0, 'matte')
  assert.deepEqual(await page.evaluate(() => {
    const { clips } = window.__omniframe_store.getState()
    const fx = clips[0].fxInstances[0]
    return [clips.length, fx.catalogId, fx.duration === clips[0].duration]
  }), [1, 'levels-matte', true])
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  await check(0, 'plain')
  await page.getByTestId('fx-target-layer').click()
  await page.getByTestId('add-fx-tile-levels-matte').click()
  await check(0, 'matte')
  const field = page.getByTestId('native-effect-rgbLevels')
  await field.getByRole('slider').fill('0')
  await field.getByRole('button', { name: 'Add Levels amount keyframe' }).click()
  await check(0, 'plain')
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(1))
  await field.getByRole('slider').fill('1')
  await check(1, 'matte')
  await check(.5, 'midtone')
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(2))
  await search.fill('Split Toning')
  await page.getByTestId('add-fx-tile-split-teal-amber').click()
  await page.getByTestId('native-effect-splitShadows').waitFor()
  await check(2.5, 'tinted')
  console.log('Catalog', await page.getByTestId('fx-catalog-count').textContent())
  const keys = await page.evaluate(async () => {
    const state = () => window.__omniframe_store.getState()
    const blob = await state().saveOmniProject('Finishing')
    state().newProject()
    await state().loadOmniProject(new File([blob], 'finishing.omni'))
    state().setMonitorMode('program')
    return state().clips.find(c => c.effectKeys?.rgbLevels)?.effectKeys.rgbLevels
  })
  assert.deepEqual(keys, [{ t: 0, v: 0 }, { t: 1, v: 1 }])
  await check(1, 'matte')
  await check(0, 'plain')
  await check(2.5, 'tinted')
  // Record the reopened project. Decode four central samples per frame and
  // tolerate YUV conversion and the browser recorder's variable frame rate.
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.evaluate(async () => {
      window.__omniframe_store.setState({ exportRange: { in: 1, out: 3 } })
      await (await import('/src/lib/export.ts')).exportVideo({ format: 'webm' })
    }),
  ])
  const pixels = execFileSync(ffmpeg.path, ['-v', 'error', '-i', await download.path(), '-vsync', '0',
    '-vf', 'format=rgb24,scale=4:1:flags=neighbor', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  assert.ok(pixels.length >= 24 && pixels.length % 12 === 0)
  const first = pixels.subarray(0, 12), last = pixels.subarray(-12)
  assert.ok(Math.abs(first[0] - 23) < 6 && Math.abs(first[9] - 239) < 6, 'matte output endpoints')
  assert.ok(last[5] > last[3] + 12 && last[6] > last[8] + 12, 'cool shadows and warm highlights')
  console.log('Decoded WebM frames', pixels.length / 12)
  assert.deepEqual(errors, [])
  console.log('PASS Levels and Split Toning search, audition, clip and layer targets, undo, pixels, animation, .omni and WebM')
} finally {
  await browser.close()
}
