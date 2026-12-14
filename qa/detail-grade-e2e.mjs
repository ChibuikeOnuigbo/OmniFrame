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
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle', timeout: 90000 })
  await page.waitForFunction(() => !!window.__omniframe_store, undefined, { timeout: 90000 })
  await page.evaluate(() => {
    const state = () => window.__omniframe_store.getState()
    state().newProject()
    state().setCustomSequenceDimensions(320, 180)
    const source = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
    const ctx = source.getContext('2d')
    // A luma step and a narrow, nearly isoluminant color stripe.
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, 320, 180)
    ctx.fillStyle = '#404040'
    ctx.fillRect(0, 0, 80, 180)
    ctx.fillStyle = '#a0a0a0'
    ctx.fillRect(80, 0, 80, 180)
    ctx.fillStyle = '#ae7280'
    ctx.fillRect(240, 0, 4, 180)
    state().addAsset({ id: 'edge', kind: 'image', name: 'Edge', url: source.toDataURL(), duration: 4, width: 320, height: 180, size: 1000 })
    state().addClipToTrack(state().ensureTrack('video'), 'edge', 0)
    state().setLeftTab('effects')
    state().setRightOpen(true)
    state().setMonitorMode('program')
    state().setPlayhead(0)
  })
  const seek = time => page.evaluate(t => window.__omniframe_store.getState().setPlayhead(t), time)
  async function check(time, edge, stripe = 174) {
    await seek(time)
    await page.waitForFunction(([edge, stripe]) => {
      const c = document.getElementById('of-canvas')
      const read = x => c.getContext('2d').getImageData(x, 90, 1, 1).data[0]
      return Math.abs(read(79) - edge) <= 1 && Math.abs(read(241) - stripe) <= 1
    }, [edge, stripe])
  }
  const search = page.getByTestId('fx-catalog-search')
  const field = key => page.getByTestId('native-effect-' + key)
  const set = (key, value) => field(key).getByRole('slider').fill(String(value))
  await check(0, 64)
  await search.fill('Unsharp Mask')
  await page.getByTestId('fx-target-clip').click()
  await page.getByTestId('add-fx-tile-essential-unsharp').click()
  await check(0, 34)
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  await check(0, 64)
  await page.getByTestId('fx-target-layer').click()
  await page.getByTestId('add-fx-tile-essential-unsharp').click()
  await check(0, 34)
  await set('unsharpThreshold', 45)
  await check(0, 64)
  await set('unsharpThreshold', 3)
  await set('lumaUnsharp', 0)
  await field('lumaUnsharp').getByRole('button', { name: 'Add Sharpen amount keyframe' }).click()
  await seek(1)
  await set('lumaUnsharp', 1)
  await check(1, 29)
  await check(.5, 46)
  await seek(2)
  await search.fill('Chroma Denoise')
  await page.getByTestId('add-fx-tile-essential-chroma-denoise').click()
  await set('denoiseRadius', 6)
  await set('denoiseTolerance', 96)
  await set('chromaDenoise', 1)
  await check(2.5, 64, 142)
  await set('denoiseTolerance', 8)
  await check(2.5, 64)
  await set('denoiseTolerance', 96)
  const keys = await page.evaluate(async () => {
    const state = () => window.__omniframe_store.getState()
    const blob = await state().saveOmniProject('Detail')
    state().newProject()
    await state().loadOmniProject(new File([blob], 'detail.omni'))
    state().setMonitorMode('program')
    return state().clips.find(c => c.effectKeys?.lumaUnsharp)?.effectKeys.lumaUnsharp
  })
  assert.deepEqual(keys, [{ t: 0, v: 0 }, { t: 1, v: 1 }])
  await check(0, 64)
  await check(.5, 46)
  await check(2.5, 64, 142)
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    page.evaluate(async () => {
      window.__omniframe_store.setState({ exportRange: { in: 1, out: 3 } })
      await (await import('/src/lib/export.ts')).exportVideo({ format: 'webm' })
    }),
  ])
  // Decode one RGB scanline per recorded frame, allowing YUV conversion losses.
  const pixels = execFileSync(ffmpeg.path, ['-v', 'error', '-i', await download.path(), '-vsync', '0',
    '-vf', 'format=rgb24,crop=320:1:0:90', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  const stride = 320 * 3
  assert.ok(pixels.length >= stride * 2 && pixels.length % stride === 0)
  const first = pixels.subarray(0, stride), last = pixels.subarray(-stride)
  const red = (row, x) => row[x * 3]
  console.log('WebM frames, edge red, stripe red before and after', pixels.length / stride, red(first, 79), red(first, 241), red(last, 241))
  assert.ok(Math.abs(red(first, 79) - 29) < 12 && Math.abs(red(last, 79) - 64) < 12)
  assert.ok(red(first, 241) > red(last, 241) + 16 && Math.abs(red(last, 241) - 142) < 12)
  assert.deepEqual(errors, [])
  console.log('PASS detail search, clip, undo, layer controls, interpolation, persistence, decoded WebM')
} finally {
  await browser.close()
}
