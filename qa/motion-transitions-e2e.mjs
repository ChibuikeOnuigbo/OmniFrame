import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import { Sequence, makeClip, renderFrame } from '../tools/mcp/appRender.mjs'

const out = mkdtempSync(join(tmpdir(), 'motion-cuts-'))
const types = ['feather_sweep', 'cascade_push']
const midpoint = (type, pixel) => {
  // Search a range of edge positions. Realtime WebM can legitimately omit
  // the exact middle frame when the browser is under load.
  // Upper-left to lower-right sweep vs alternating rows entering from opposite sides.
  if (type === 'feather_sweep') {
    for (let x = 2; x <= 9; x++) {
      if (pixel(x, 1) > 215 && pixel(x, 10) < 40 && pixel(x, 6) > 55 && pixel(x, 6) < 200) return true
    }
    return false
  }
  return pixel(1, 5) < 45 && pixel(10, 5) > 210 && pixel(1, 7) > 210 && pixel(10, 7) < 45
}

for (const type of types) for (const [w, h] of [[321, 181], [181, 321]]) {
  const cut = { type, enabled: true, startTime: 0.5, duration: 1, fromClipId: 'red', toClipId: 'blue' }
  const seq = new Sequence({ w, h, bg: 'lime', transitions: [cut] })
  const times = {}
  for (const [id, start] of [['red', 0], ['blue', 1]]) {
    const clip = seq.addClip(makeClip({ id, natW: w, natH: h, start, duration: 1, draw: (x, width, height, mediaTime) => {
      times[id] = mediaTime
      x.fillStyle = id
      x.fillRect(0, 0, w, h)
    } }))
    clip.inPoint = 1
  }
  const canvas = renderFrame(seq, 0.5)
  let previous = -1
  for (let frame = 0; frame <= 20; frame++) {
    const data = renderFrame(seq, 0.5 + frame / 20, canvas).getContext('2d').getImageData(0, 0, w, h).data
    if (frame === 5) assert.equal(times.blue, 0.75, 'incoming pre-roll')
    if (frame === 15) assert.equal(times.red, 2.25, 'outgoing post-roll')
    let blue = 0
    for (let i = 0; i < data.length; i += 4) {
      assert.ok(data[i + 1] < 3 && data[i] + data[i + 2] >= 252, 'no gaps at strip or feather edges')
      blue += data[i + 2]
    }
    if (frame === 0) assert.equal(blue, 0)
    if (frame === 20) assert.equal(blue, w * h * 255)
    if (frame === 10) assert.ok(midpoint(type, (x, y) => data[4 * (Math.floor((y + 0.5) * h / 12) * w + Math.floor((x + 0.5) * w / 12)) + 2]))
    assert.ok(blue >= previous)
    previous = blue
  }
  cut.enabled = false
  seq.clips[1].opacity = 0.5
  const sample = () => renderFrame(seq, 1, canvas).getContext('2d').getImageData(0, 0, 1, 1).data
  assert.ok(sample()[1] > 120)
  cut.enabled = true
  seq.clips[0].opacity = 0.5
  assert.ok(sample()[1] > 120, 'lower track is visible through transparent sources')
}
console.log('Headless odd portrait and landscape checks passed')

function fixture(color) {
  const file = join(out, color + '.webm')
  execFileSync(ffmpeg.path, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=' + color + ':s=360x640:r=24:d=4',
    '-vf', "drawbox=x=0:y=0:w=360:h=6:c=white:t=fill:enable='lt(mod(n,12),6)'",
    '-c:v', 'libvpx', '-deadline', 'realtime', '-threads', '2', file])
  return readFileSync(file).toString('base64')
}
const red = fixture('red')
const media = { red, blue: fixture('blue'), third: red }
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = join(tmpdir(), 'al2023/lib') + ':' + tmpdir() + ':' + (process.env.LD_LIBRARY_PATH || '')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => { errors.push(String(error)); console.error(error.message) })
  page.on('response', response => { if (response.status() >= 500) console.error(response.status(), response.url()) })
  page.setDefaultTimeout(60000)
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => !!window.__omniframe_store)
  const ids = await page.evaluate(async media => {
    const store = window.__omniframe_store
    const s = store.getState()
    s.newProject()
    s.setCustomSequenceDimensions(360, 640)
    s.setPreviewQuality('full')
    const track = s.ensureTrack('video')
    const ids = []
    for (const [id, data] of Object.entries(media)) {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'video/webm' }))
      s.addAsset({ id, name: id, kind: 'video', url, width: 360, height: 640, duration: 4 })
      s.addClipToTrack(track, id, ids.length * 2)
      const clip = store.getState().clips.find(c => c.assetId === id)
      ids.push(clip.id)
      s.setClipProp(clip.id, { duration: 2, inPoint: 1 })
    }
    s.recomputeDuration()
    s.setPlayhead(1)
    s.setExportIn()
    s.setPlayhead(3)
    s.setExportOut()
    window.runExport = (await import('/src/lib/export.ts')).exportVideo
    return ids
  }, media)
  await page.getByTestId('left-tab-transitions').click()
  await page.getByTestId('transition-pillar-classic').click()
  for (const type of types) {
    await page.evaluate(id => {
      window.__omniframe_transitions.clear()
      const s = window.__omniframe_store.getState()
      s.selectClip(id)
      s.setPlayhead(2)
    }, ids[2])
    await page.getByTestId('transition-card-' + type).click()
    const preview = await page.evaluate(() => window.__omniframe_store.getState().visualPreview?.transition)
    assert.equal(preview.fromClipId, ids[0])
    assert.equal(preview.toClipId, ids[1])
    await page.getByTestId('add-transition-card-' + type).click()
    const placed = await page.evaluate(() => {
      window.__omniframe_store.getState().setPlayhead(2)
      return window.__omniframe_transitions.placed()[0]
    })
    assert.deepEqual(placed, { ...preview, id: placed.id })
    await page.waitForFunction(() => {
      const canvas = document.getElementById('of-canvas')
      const ctx = canvas.getContext('2d')
      return ctx.getImageData(180, 53, 1, 1).data[2] > 210 && ctx.getImageData(180, 585, 1, 1).data[0] > 210
    })
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(() => window.runExport({ format: 'webm' })),
    ])
    const file = join(out, type + '.webm')
    await download.saveAs(file)
    const raw = execFileSync(ffmpeg.path, ['-v', 'error', '-i', file, '-vsync', '0', '-vf', 'scale=12:12', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
    const stride = 12 * 12 * 3
    const frames = Array.from({ length: raw.length / stride }, (_, i) => (x, y) => raw[i * stride + (y * 12 + x) * 3 + 2])
    assert.ok(frames[0](6, 6) < 40 && frames.at(-1)(6, 6) > 215)
    assert.ok(frames.some(pixel => midpoint(type, pixel)), type + ' missing distinctive midpoint in ' + file)
    console.log(file, frames.length, 'decoded frames')
  }
  await page.evaluate(() => {
    const store = window.__omniframe_store
    const broken = URL.createObjectURL(new Blob(['invalid'], { type: 'video/webm' }))
    store.setState({ assets: store.getState().assets.map(a => a.id === 'blue' ? { ...a, url: broken } : a), playhead: 2.2 })
  })
  await page.waitForFunction(() => Array.from(document.querySelectorAll('video')).some(video => video.error) &&
    document.getElementById('of-canvas').getContext('2d').getImageData(180, 53, 1, 1).data[0] > 210)
  const result = await page.evaluate(() => {
    window.__omniframe_transitions.clear()
    const store = window.__omniframe_store
    store.setState({ clips: store.getState().clips.map((c, i) => ({ ...c, start: i * 2.1 })) })
    return window.__omniframe_transitions.apply('feather_sweep')
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /gap/)
  assert.deepEqual(errors, [])
  console.log('Preview, placement, export, failed decode fallback and gap checks passed')
} finally {
  await browser.close()
}
