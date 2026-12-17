import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'

const dir = mkdtempSync(join(tmpdir(), 'omni-fixed-'))
const file = join(dir, 'ramp.webm')
// Millisecond container timestamps round 1/24 s upward to 42 ms. A decoder
// seeking to exactly 41.667 ms can return frame zero again.
execFileSync(ffmpeg.path, [
  '-v', 'error', '-f', 'lavfi', '-i', 'nullsrc=size=320x180:rate=24:duration=1,geq=lum=24+N*8:cb=128:cr=128',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=1', '-c:a', 'libopus',
  '-c:v', 'libvpx-vp9', '-threads', '2', '-lossless', '1', '-g', '12', file,
])
const overlay = join(dir, 'black.webm')
execFileSync(ffmpeg.path, [
  '-v','error','-f','lavfi','-i','color=black:size=320x180:rate=24:duration=1',
  '-c:v','libvpx-vp9','-threads','2','-lossless','1',overlay,
])
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${tmpdir()}/al2023/lib:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(60000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__omniframe_store !== undefined)
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.id = 'ramp'
    input.type = 'file'
    input.multiple = true
    document.body.appendChild(input)
  })
  await page.locator('#ramp').setInputFiles([file,overlay])
  await page.evaluate(async () => {
    const store = window.__omniframe_store, s = store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    await s().importFiles(document.getElementById('ramp').files)
    const base = s().ensureTrack('video')
    s().addClipToTrack(base, s().assets.find(a=>a.name==='ramp.webm').id, 0)
    const top = s().createTrack('video','above',base)
    s().addClipToTrack(top, s().assets.find(a=>a.name==='black.webm').id, 0)
    s().setClipProp(s().selectedClipId, { blendMode:'screen', volume:0 })
    const canvas = document.createElement('canvas')
    canvas.width = 320; canvas.height = 180
    canvas.getContext('2d').fillRect(0,0,320,180)
    s().addAsset({ id:'black', kind:'image', name:'Overlay', url:canvas.toDataURL(), width:320, height:180, duration:1, size:128 })
    s().addClipToTrack(s().createTrack('video','above',top), 'black', 0)
    s().setClipProp(s().selectedClipId, { blendMode:'screen', blendKeys:[{ time:.5, mode:'multiply' },{time:.625,mode:'screen'}] })
    s().setPlayhead(.75)
    store.setState({ previewQuality:'low', exportRange:{in:.25,out:.875} })
  })
  const path = join(dir, 'result.webm')
  await page.getByTestId('export-options-toggle').click()
  const [download] = await Promise.all([
    page.waitForEvent('download', {timeout:30000}),
    page.getByTestId('export-fixed-webm').click()
  ])
  await download.saveAs(path)
  const decode = args => execFileSync(ffmpeg.path, ['-v','error','-i',path,...args,'pipe:1'])
  // Read an interior RGB pixel. Scaling a limited-range YUV frame to 1x1
  // gray applies a second range conversion in the pinned FFmpeg build.
  const pixels = Array.from(decode(['-an','-vsync','0','-vf','crop=2:2:68:12','-pix_fmt','rgb24','-f','rawvideo']))
    .filter((_, i) => i % 12 === 0)
  const wave = decode(['-vn','-ac','1','-ar','48000','-f','f32le'])
  const samples = new Float32Array(wave.buffer,wave.byteOffset,wave.length/4)
  console.log({pixels,samples:samples.length})
  assert.equal(pixels.length,15,'15 frames for 625 ms at 24 fps')
  for(const [i,value] of pixels.entries()) {
    if (i>=6 && i<9) assert.ok(value < 5,'Multiply should black out the image')
    else {
      // The Opus priming delay sets the first VP9 timestamp to 7 ms.
      // 250 ms falls in source frame 5; frame 6 starts at 257 ms.
      const expected = (24 + 8 * (5+i) - 16) * 255 / 219
      assert.ok(Math.abs(value-expected)<4,'Screen must preserve the source beneath a black plate')
      if (i>0) assert.ok(value-pixels[i-1]>=5,'Ramp frame was repeated or out of order')
    }
  }
  assert.ok(Math.abs(samples.length-30000)<960,'Opus duration')
  assert.ok(samples.some(v => Math.abs(v)>.03),'The audio track must be audible')
  const downloads = []
  page.on('download', file => downloads.push(file.suggestedFilename()))
  await page.getByTestId('export-options-toggle').click()
  await page.getByTestId('export-fixed-webm').click()
  await page.getByTestId('cancel-video-export').click()
  await page.getByRole('status').filter({ hasText: 'Export cancelled' }).waitFor()
  assert.deepEqual(downloads, [])
  assert.deepEqual(await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return [s.playhead, s.previewQuality, s.playing]
  }), [.75, 'low', false])

  // Vite also exposes the private performance flags for a direct assertion.
  if (await page.locator('script[src="/@vite/client"]').count()) {
    const restored = await page.evaluate(async () => {
      const { exportFixedVideo } = await import('/src/lib/fixedVideo.ts')
      const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
      const state = window.__omniframe_store.getState
      const controller = new AbortController()
      let reason
      try { await exportFixedVideo('webm', {signal:controller.signal,onProgress:()=>controller.abort()}) }
      catch (e) { reason=e.name }
      return [reason, state().playhead, state().previewQuality, usePerformanceSettings.getState().exporting, usePerformanceSettings.getState().fullSizeStill]
    })
    assert.deepEqual(restored, ['AbortError',.75,'low',false,false])
  }
  assert.deepEqual(errors, [])
  console.log('PASS fixed WebM, trimmed audio, screen overlay, blend keys, clock, cancel and restore')
} finally {
  await browser.close()
}
