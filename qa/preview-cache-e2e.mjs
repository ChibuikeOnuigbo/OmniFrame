import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const stress = process.env.PREVIEW_STRESS === '1'
const fixture = execFileSync(require('@ffmpeg-installer/ffmpeg').path, [
  '-v','error','-f','lavfi','-i',`testsrc2=size=${stress ? '1280x720' : '640x360'}:rate=24:duration=2`,
  '-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libvpx','-threads','2',
  '-b:v','1M','-g',stress ? '120' : '12','-c:a','libvorbis','-shortest','-f','webm','pipe:1',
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
  await page.evaluate(async ({bytes, stress}) => {
    const store = window.__omniframe_store
    const s = store.getState()
    s.newProject()
    s.setCustomSequenceDimensions(640, 360)
    s.setProjectFps(24)
    s.setPreviewQuality('medium')
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'video/webm' }))
    s.addAsset({ id: 'plate', name: 'Plate', kind: 'video', url, duration: 2,
      width: stress ? 1280 : 640, height: stress ? 720 : 360, size: bytes.length })
    s.addClipToTrack(s.ensureTrack('video'), 'plate', 0)
    const clip = store.getState().clips[0]
    s.setClipEffect(clip.id, { vibrance: .75, posterize: .6, brightness: .7 })
    if (stress) {
      s.setClipProp(clip.id, { speedCurve: 'ease-in-quad' })
      const art = new OffscreenCanvas(3840, 2160)
      const ctx = art.getContext('2d')
      ctx.fillStyle = '#15255d'
      ctx.fillRect(0, 0, art.width, art.height)
      const png = await art.convertToBlob()
      s.addAsset({ id: 'matte', name: 'Still', kind: 'image', url: URL.createObjectURL(png),
        duration: 2, width: art.width, height: art.height, size: png.size })
      s.addClipToTrack(s.createTrack('video'), 'matte', 0)
      const still = store.getState().clips.find(c => c.assetId === 'matte')
      const key = (time, centerX) => ({ time, centerX, centerY: .5, width: .32,
        height: .6, rotation: 0, easing: 'linear' })
      s.setClipProp(still.id, { duration: 2, mask: { ...key(0, .2), enabled: true, shape: 'ellipse',
        feather: 6, expansion: 0, opacity: 1, inverted: false, keyframes: [key(0, .2), key(2, .8)] } })
    }
    s.setPlayhead(.25)
    window.cache = await import('/src/lib/previewCache.ts')
    window.perf = await import('/src/lib/performanceSettings.ts')
    window.perf.usePerformanceSettings.getState().setPreviewFps(30)
    window.initialClips = store.getState().clips
  }, { bytes: fixture.toString('base64'), stress })

  const menu = async button => {
    await page.locator('[data-testid="timeline-clip"][data-kind="video"]').first().click({button: 'right'})
    await page.getByTestId(button).click()
  }
  await menu('ctx-render-preview')
  await page.getByTestId('preview-cancel').click()
  const info = () => page.evaluate(() => window.cache.usePreviewCache.getState())
  assert.deepEqual(await info(), {range: null, ranges: [], progress: null, error: '', enabled: true})
  const start = Date.now()
  await menu('ctx-render-preview')
  await page.waitForFunction(() => window.cache.usePreviewCache.getState().progress === null, null, {timeout: 60000})
  const renderMs = Date.now() - start
  const {range, error} = await info()
  assert.equal(error, '')
  await page.getByTestId('preview-range').waitFor()
  assert.equal(range.count, 48)
  assert.ok(range.bytes > 5000 && range.bytes <= 96 * 1024 * 1024)
  const checks = await page.evaluate(async stress => {
    const {previewBitmap} = window.cache
    const {usePerformanceSettings: settings} = window.perf
    const state = window.__omniframe_store.getState()
    const snap = { ...state, playing: true }
    const { PreviewEngine } = await import('/src/lib/playback.ts')
    const canvas = document.createElement('canvas')
    const engine = new PreviewEngine(canvas, 640, 360, {sampling:true})
    const ctx = canvas.getContext('2d')
    const errors = []
    for (const playhead of stress ? [0, .5, 1, 1.5, 0] : [0]) {
      const deadline = performance.now()+5000
      let image
      while (!(image = previewBitmap(playhead, snap)) || !engine.renderPreviewSample({...state, playhead})) {
        if (performance.now()>deadline) throw Error('Decoder timed out')
        await new Promise(resolve => setTimeout(resolve, 16))
      }
      const source = ctx.getImageData(0,0,640,360).data
      ctx.drawImage(image,0,0)
      const cached = ctx.getImageData(0,0,640,360).data
      if (stress) {
        const x = Math.round(640 * (.2 + .3 * playhead))
        const p = 4 * (180 * 640 + x)
        if (Math.abs(cached[p] - 21) + Math.abs(cached[p+1] - 37) + Math.abs(cached[p+2] - 93) > 12) {
          throw Error('Mask missing at ' + playhead + 's')
        }
      }
      const error = cached.reduce((sum, value, i) => sum + Math.abs(value-source[i]),0) / cached.length
      if (error >= 7) {
        const mean = pixels => pixels.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / (640 * 360 * 3)
        throw Error('Cached pixels differ ' + JSON.stringify({playhead, error, range: window.cache.usePreviewCache.getState().range,
          sourceMean: mean(source), cachedMean: mean(cached), size: [image.width, image.height]}))
      }
      errors.push(error)
    }
    const mae = Math.max(...errors)
    engine.dispose()
    settings.setState({ exporting:true })
    const bypass = !previewBitmap(0,snap)
    settings.setState({ exporting:false })
    return {mae, bypass, untouched: state.clips === window.initialClips && state.playhead === .25,
      paused: !previewBitmap(0, state), outside: !previewBitmap(2,snap),
      full: !previewBitmap(0,{...snap,previewQuality:'full'}),
      audition: !previewBitmap(0,{...snap,visualPreview:{}})}
  }, stress)
  assert.ok(checks.mae < 7, JSON.stringify(checks))
  for (const [name,value] of Object.entries(checks)) if (name !== 'mae') assert.equal(value,true,name)
  const measure = enabled => page.evaluate(async ({enabled, stress}) => {
    const store = window.__omniframe_store
    const {previewMetrics} = window.perf
    window.cache.usePreviewCache.setState({enabled})
    const s = store.getState()
    s.setPlayhead(0)
    await new Promise(r => setTimeout(r,200))
    const times = [], offsets = []
    let frame = previewMetrics.presented, heard = false, slowed = false, accelerated = false
    // Rate changes can occur between animation frames or during a long-GOP
    // seek. Only sample the clock when a decoded frame is actually available.
    const observeRate = element => {
      if (!element.matches(enabled ? 'audio' : 'video') || element.muted || element.paused) return
      if (element.playbackRate < .8) slowed = true
      if (element.playbackRate > 1.2) accelerated = true
    }
    const onRateChange = e => observeRate(e.target)
    document.addEventListener('ratechange', onRateChange, true)
    s.play()
    const deadline = performance.now() + 5000
    while (store.getState().playing && store.getState().playhead < 1.6 && performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
      if (previewMetrics.presented > frame) times.push(previewMetrics.renderMs)
      frame = previewMetrics.presented
      const element = [...document.querySelectorAll(enabled ? 'audio' : 'video')].find(a => !a.paused && !a.muted)
      if (element) observeRate(element)
      if (element && element.currentTime > .1) heard = true
      const time = store.getState().playhead
      if (element && element.readyState >= 2 && time >= .1) {
        const target = stress ? time * time / 2 : time
        offsets.push(1000 * Math.abs(element.currentTime - target))
      }
    }
    document.removeEventListener('ratechange', onRateChange, true)
    s.pause()
    offsets.sort((a,b) => a-b)
    return {frames: times.length, meanRenderMs: times.reduce((a,b) => a+b,0)/times.length, heard,
      slowed, accelerated, clockSamples: offsets.length, medianClockErrorMs: offsets[Math.floor(offsets.length / 2)],
      p95ClockErrorMs: offsets[Math.floor(offsets.length * .95)]}
  }, {enabled, stress})
  const live = await measure(false)
  const cached = await measure(true)
  assert.ok(live.frames && cached.frames && live.heard && cached.heard, JSON.stringify({live,cached}))
  if (stress) {
    for (const session of [live, cached]) {
      assert.ok(session.slowed && session.accelerated && session.clockSamples > 0, JSON.stringify(session))
    }
  }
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
  assert.deepEqual(await info(), {range:null,ranges:[],progress:null,error:'',enabled:true})
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({stress,range,renderMs,checks,live,cached}))
} finally {
  await browser.close()
}
