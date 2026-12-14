import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const out = process.env.OUT || 'qa-output/export-first-frame'
mkdirSync(out, { recursive: true })
// At timeline 3s, the second clip's in-point + elapsed time = 1.5s.
// Its one-frame green marker is deliberately different from the old clip (red), a
// missing in-point (yellow), the editing proxy (red) and later footage (blue).
function fixture(name, color, filters = []) {
  const file = join(out, name + '.webm')
  execFileSync(ffmpeg.path, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=' + color + ':s=640x360:r=30:d=3',
    ...filters, '-c:v', 'libvpx', '-threads', '2', file])
  return readFileSync(file).toString('base64')
}
const red = fixture('paused', 'red')
const target = fixture('target', 'yellow', ['-vf', "drawbox=c=lime:t=fill:enable='eq(n,45)',drawbox=c=blue:t=fill:enable='gt(n,45)'"])
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = join(tmpdir(), 'al2023/lib') + ':' + tmpdir() + ':' + (process.env.LD_LIBRARY_PATH || '')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = [], downloads = [], exports = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('download', download => downloads.push(download))
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(async ({ red, target }) => {
    const state = () => window.__omniframe_store.getState()
    const s = state()
    s.newProject()
    s.setCustomSequenceDimensions(640, 360)
    const track = s.ensureTrack('video')
    const toUrl = data => URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'video/webm' }))
    const sources = { red: toUrl(red), target: toUrl(target) }
    for (const [id, url] of Object.entries(sources)) {
      s.addAsset({ id, name: id, kind: 'video', url, width: 640, height: 360, duration: 3 })
      s.addClipToTrack(track, id, id === 'red' ? 0 : 2)
      s.setClipProp(state().clips.find(c => c.assetId === id).id, { duration: 2, inPoint: id === 'red' ? 0 : 0.5 })
    }
    // Red starts exactly at the exclusive Out point. It must never reach the recorder.
    s.addClipToTrack(track, 'red', 4)
    s.recomputeDuration()
    s.setPlayhead(3)
    s.setExportIn()
    s.setPlayhead(4)
    s.setExportOut()
    s.setSpeed(2)
    const { useMediaProxies } = await import('/src/lib/mediaProxies.ts')
    useMediaProxies.setState({ entries: { target: { source: sources.target, url: toUrl(red) } } })
    window.runExport = (await import('/src/lib/export.ts')).exportVideo
    const capture = HTMLCanvasElement.prototype.captureStream
    window.captures = []
    // The stream may drop its last encoded frame. Also inspect actual draws to
    // its canvas so a slow encoder cannot conceal an out-of-range copy.
    const original = CanvasRenderingContext2D.prototype.drawImage
    let recordingCanvas
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      if (this.canvas === recordingCanvas && source?.id === 'of-canvas' && state().playhead >= 4) {
        window.captures.at(-1).outside++
      }
      return original.call(this, source, ...args)
    }
    HTMLCanvasElement.prototype.captureStream = function (...args) {
      const { playhead, playing, previewQuality } = state()
      recordingCanvas = this
      window.captures.push({ playhead, playing, previewQuality, outside: 0,
        preference: localStorage.getItem('omniframe.previewQuality'),
        rgb: [...this.getContext('2d').getImageData(320, 180, 1, 1).data].slice(0, 3) })
      return capture.apply(this, args)
    }
  }, { red, target })
  for (const [format, quality, paused] of [['auto', 'full', 0.5], ['webm', 'low', 2.2]]) {
    await page.evaluate(({ paused, quality }) => {
      const s = window.__omniframe_store.getState()
      s.setPreviewQuality(quality)
      s.setPlayhead(paused)
    }, { paused, quality })
    await page.waitForFunction(quality => {
      const c = document.getElementById('of-canvas')
      const [r, g] = c.getContext('2d').getImageData(200, 120, 1, 1).data
      return c.width === (quality === 'low' ? 426 : 640) && r > 225 && g < 40
    }, quality)
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.evaluate(format => window.runExport({ format }), format),
    ])
    const file = join(out, download.suggestedFilename())
    await download.saveAs(file)
    const capture = await page.evaluate(() => window.captures.at(-1))
    const args = ['-v', 'error', '-xerror', '-i', file, '-vsync', '0', '-enc_time_base', '-1', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']
    let pixels, decoder = 'pinned'
    try {
      pixels = execFileSync(ffmpeg.path, args, { stdio: 'pipe' })
    } catch (error) {
      // Pinned 2018 FFmpeg rejects some fragmented MP4 files with an empty final audio run.
      if (!file.endsWith('.mp4') || !String(error.stderr).includes('error reading header')) throw error
      decoder = 'system'
      pixels = execFileSync('ffmpeg', args)
    }
    exports.push({ file, decoder, capture, first: [...pixels.subarray(0, 3)], last: [...pixels.subarray(-3)], frames: pixels.length / 3, hasBlue: pixels.some((v, i) => i % 3 === 2 && v > 200) })
    const restored = await page.evaluate(() => {
      const { playhead, playing, speed, previewQuality } = window.__omniframe_store.getState()
      return { playhead, playing, speed, previewQuality }
    })
    assert.deepEqual(restored, { playhead: paused, playing: false, speed: 2, previewQuality: quality })
  }
  for (const [index, { file, capture, first, last, hasBlue }] of exports.entries()) {
    assert.ok(file.endsWith(index === 0 ? '.mp4' : '.webm'))
    for (const [r, g, b] of [first, capture.rgb]) assert.ok(r < 40 && g > 210 && b < 40, 'expected green first frame in ' + file)
    assert.equal(hasBlue, true, 'range must also contain the later footage')
    assert.equal(capture.outside, 0, 'capture crossed the Out point in ' + file)
    assert.ok(last[0] < 45 && last[1] < 45 && last[2] > 205, 'last frame must be blue in ' + file)
    assert.equal(capture.playhead, 3)
    assert.equal(capture.playing, false)
    assert.equal(capture.previewQuality, 'full')
    assert.equal(capture.preference, index === 0 ? 'full' : 'low')
  }
  // Undecodable media must never leak an old frame into a new recording.
  // Change transport or project after entering the asynchronous wait.
  await page.evaluate(() => {
    const store = window.__omniframe_store
    store.getState().setPlayhead(0.5)
    const broken = URL.createObjectURL(new Blob(['invalid video'], { type: 'video/webm' }))
    store.setState({ assets: store.getState().assets.map(a => a.id === 'target' ? { ...a, url: broken } : a) })
  })
  const failures = {}
  for (const fault of ['cancel', 'seek', 'timeout', 'replace']) {
    const result = await page.evaluate(async fault => {
      const state = () => window.__omniframe_store.getState()
      const controller = new AbortController()
      const timer = setTimeout(() => {
        if (fault === 'cancel') controller.abort()
        if (fault === 'seek') state().setPlayhead(3.7)
        if (fault === 'replace') {
          state().newProject()
          state().setSpeed(1.5)
          state().setPreviewQuality('medium')
        }
      }, 80)
      const outcome = await Promise.race([
        window.runExport({ signal: controller.signal })
          .then(() => 'unexpected success', error => error.name === 'AbortError' ? error.name : error.message),
        new Promise((_, reject) => setTimeout(() => reject(Error('Export wait hung')), 15000)),
      ])
      clearTimeout(timer)
      const { previewQuality, speed, playing, playhead, visualPreview } = state()
      return { outcome, previewQuality, speed, playing, playhead, visualPreview, captures: window.captures.length }
    }, fault)
    const { outcome, ...after } = result
    failures[fault] = outcome
    assert.deepEqual(after, {
      previewQuality: fault === 'replace' ? 'medium' : 'low',
      speed: fault === 'replace' ? 1.5 : 2, playing: false,
      playhead: fault === 'replace' ? 0 : 0.5, visualPreview: null, captures: 2,
    })
  }
  assert.equal(failures.cancel, 'AbortError')
  assert.match(failures.seek, /Preview changed/)
  assert.match(failures.timeout, /Timed out preparing the first frame/)
  assert.match(failures.replace, /Project changed/)
  assert.equal(downloads.length, 2)
  assert.deepEqual(errors, [])
  writeFileSync(join(out, 'report.json'), JSON.stringify({ exports, failures }, null, 2))
  console.log(JSON.stringify({ exports, failures }, null, 2))
} finally {
  await browser.close()
}
