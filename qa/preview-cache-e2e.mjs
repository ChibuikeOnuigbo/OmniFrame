import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const fixture = execFileSync(require('@ffmpeg-installer/ffmpeg').path, [
  '-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24:duration=2',
  '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libvpx','-threads','2',
  '-b:v','1M','-g','12','-c:a','libvorbis','-shortest','-f','webm','pipe:1',
])
await inflate(join(import.meta.dirname,'../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = join(tmpdir(),'al2023/lib') + ':' + tmpdir()
const browser = await chromium.launch({ executablePath: await chrome.executablePath(),
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })
try {
  const page = await browser.newPage({ viewport: {width: 1366, height: 768} })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', {waitUntil: 'networkidle'})
  await page.getByTestId('studio-scene').waitFor({ timeout: 60000 })
  await page.evaluate(async bytes => {
    const store = window.__omniframe_store
    const s = store.getState()
    s.newProject()
    s.setCustomSequenceDimensions(640, 360)
    s.setProjectFps(24)
    s.setPreviewQuality('medium')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'video/webm' }))
    s.addAsset({ id: 'plate', name: 'Plate', kind: 'video', url, duration: 2, width: 640, height: 360, size: bytes.length })
    s.addClipToTrack(s.ensureTrack('video'), 'plate', 0)
    const clip = store.getState().clips[0]
    s.setClipEffect(clip.id, { vibrance: .75, posterize: .6, brightness: .7 })
    s.setPlayhead(.25)
    window.cache = await import('/src/lib/previewCache.ts')
    window.perf = await import('/src/lib/performanceSettings.ts')
    window.perf.usePerformanceSettings.getState().setPreviewFps(30)
    window.initialClips = store.getState().clips
  }, fixture.toString('base64'))

  const menu = async button => {
    await page.getByTestId('timeline-clip').first().click({button: 'right'})
    await page.getByTestId(button).click()
  }
  await menu('ctx-render-preview')
  await page.getByTestId('preview-cancel').click()
  const info = () => page.evaluate(() => window.cache.usePreviewCache.getState())
  assert.deepEqual(await info(), {range: null, progress: null, error: '', enabled: true})
  const start = Date.now()
  await menu('ctx-render-preview')
  await page.waitForFunction(() => window.cache.usePreviewCache.getState().progress === null, null, {timeout: 60000})
  const renderMs = Date.now() - start
  const {range, error} = await info()
  assert.equal(error, '')
  await page.getByTestId('preview-range').waitFor()
  assert.equal(range.count, 48)
  assert.ok(range.bytes > 5000 && range.bytes <= 96 * 1024 * 1024)
  const checks = await page.evaluate(async () => {
    const {previewBitmap} = window.cache
    const {usePerformanceSettings: settings} = window.perf
    const state = window.__omniframe_store.getState()
    const snap = { ...state, playing: true }
    const image = previewBitmap(0, snap)
    const { PreviewEngine } = await import('/src/lib/playback.ts')
    const canvas = document.createElement('canvas')
    const engine = new PreviewEngine(canvas, 640, 360, {sampling:true})
    const deadline = performance.now()+5000
    while (!engine.renderPreviewSample({...state, playhead:0})) {
      if (performance.now()>deadline) throw Error('Decoder timed out')
      await new Promise(resolve => setTimeout(resolve, 16))
    }
    const ctx = canvas.getContext('2d')
    const source = ctx.getImageData(0,0,640,360).data
    ctx.drawImage(image,0,0)
    const cached = ctx.getImageData(0,0,640,360).data
    const mae = cached.reduce((sum, value, i) => sum + Math.abs(value-source[i]),0) / cached.length
    engine.dispose()
    settings.setState({ exporting:true })
    const bypass = !previewBitmap(0,snap)
    settings.setState({ exporting:false })
    return {mae, bypass, untouched: state.clips === window.initialClips && state.playhead === .25,
      paused: !previewBitmap(0, state), outside: !previewBitmap(2,snap),
      full: !previewBitmap(0,{...snap,previewQuality:'full'}),
      audition: !previewBitmap(0,{...snap,visualPreview:{}})}
  })
  assert.ok(checks.mae < 7, JSON.stringify(checks))
  for (const [name,value] of Object.entries(checks)) if (name !== 'mae') assert.equal(value,true,name)
  const measure = enabled => page.evaluate(async enabled => {
    const store = window.__omniframe_store
    const {previewMetrics} = window.perf
    window.cache.usePreviewCache.setState({enabled})
    const s = store.getState()
    s.setPlayhead(0)
    await new Promise(r => setTimeout(r,200))
    const times = []
    s.play()
    let frame = previewMetrics.presented, heard = false
    const deadline = performance.now() + 5000
    while (store.getState().playing && store.getState().playhead < 1.6 && performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
      if (previewMetrics.presented > frame) times.push(previewMetrics.renderMs)
      frame = previewMetrics.presented
      if ([...document.querySelectorAll(enabled ? 'audio' : 'video')].some(a => !a.paused && !a.muted && a.currentTime > .1)) heard = true
    }
    s.pause()
    return {frames: times.length, meanRenderMs: times.reduce((a,b) => a+b,0)/times.length, heard}
  }, enabled)
  const live = await measure(false)
  const cached = await measure(true)
  assert.ok(live.frames && cached.frames && live.heard && cached.heard, JSON.stringify({live,cached}))
  await menu('ctx-clear-preview')
  await page.getByTestId('preview-range').waitFor({state:'detached'})
  assert.equal((await info()).range, null)
  await menu('ctx-render-preview')
  await page.waitForFunction(() => window.cache.usePreviewCache.getState().range)
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setClipEffect(s.clips[0].id,{brightness:.3})
  })
  assert.equal((await info()).range,null)
  await menu('ctx-render-preview')
  await page.evaluate(() => window.__omniframe_store.getState().newProject())
  await page.waitForTimeout(250)
  assert.deepEqual(await info(), {range:null,progress:null,error:'',enabled:true})
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({range,renderMs,checks,live,cached}))
} finally {
  await browser.close()
}
