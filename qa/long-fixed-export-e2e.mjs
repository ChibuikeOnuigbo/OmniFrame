// Exercise the real menu, encoders and a private file in a new Chromium
// profile. Substitute the picker and inject one failed write.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'

const folder = mkdtempSync(join(tmpdir(), 'omniframe-long-'))
console.log('Files', folder)
const ff = args => execFileSync(ffmpeg.path, ['-v','error',...args], { maxBuffer: 32 * 1024 * 1024 })
const video = join(folder, 'motion.mp4'), audio = join(folder, 'chirp.wav')
ff(['-f','lavfi','-i','testsrc2=s=320x180:r=24:d=62','-c:v','libx264','-threads','2','-preset','ultrafast','-g','24','-bf','0',video])
ff(['-f','lavfi','-i','aevalsrc=0.35*sin(2*PI*(310*t+14*t*t)):s=48000:d=57','-ac','2',audio])
const duration = 61.125
const fps = 23.976
const rate = 48000
const count = Math.ceil(duration * fps)
const samples = path => {
  const raw = ff(['-i',path,'-vn','-ac','1','-ar','48000','-f','f32le','-'])
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
}
async function verify(file) {
  const data = readFileSync(file)
  const source = new Input({ formats: ALL_FORMATS, source: new BufferSource(data) })
  const picture = await source.getPrimaryVideoTrack()
  const sound = await source.getPrimaryAudioTrack()
  assert.equal(await picture.getCodec(), 'avc')
  assert.equal(await sound.getCodec(), 'aac')
  let frames = 0, packets = 0, last = null
  for await (const packet of new EncodedPacketSink(picture).packets()) {
    assert.ok(Math.abs(packet.timestamp - frames / fps) < .0001, 'Unexpected picture timestamp at ' + frames)
    frames++
  }
  assert.equal(frames, count)
  for await (const packet of new EncodedPacketSink(sound).packets()) {
    if (last !== null) assert.equal(Math.round((packet.timestamp - last) * rate), 1024)
    last = packet.timestamp
    packets++
  }
  source.dispose()
  const pcm = samples(file)
  const reference = samples(audio)
  assert.ok(Math.abs(pcm.length - duration * rate) < 1024)
  assert.ok(pcm.slice(0, rate * 4 - 100).every(x => Math.abs(x) < .002))
  const onset = pcm.findIndex(x => Math.abs(x) > .04)
  assert.ok(Math.abs(onset - 4 * rate) < 64, 'Incorrect start after silence at ' + onset)
  let min = 1, joins = 0
  for (let center = 2 * 184320; center < 61 * rate - 1024; center += 184320) {
    let a = 0, b = 0, ab = 0
    for (let i = center - 960; i < center + 960; i++) {
      const x = reference[i - 4 * rate], y = pcm[i]
      a += x*x
      b += y*y
      ab += x*y
    }
    const correlation = ab / Math.sqrt(a*b)
    assert.ok(correlation > .985, 'Sound discontinuity near sample ' + center + ' correlation ' + correlation)
    assert.ok(Math.abs(Math.sqrt(b/a) - 1) < .04, 'Incorrect gain near sample ' + center)
    min = Math.min(min, correlation)
    joins++
  }
  assert.ok(pcm.slice(61 * rate + 256).every(x => Math.abs(x) < .002))
  console.log('PASS', { frames, packets, onset, joins, min, bytes: data.byteLength })
}

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = [], downloads = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('download', item => downloads.push(item.suggestedFilename()))
  await page.addInitScript(() => {
    window.showSaveFilePicker = async opts => {
      window.pickerName = opts.suggestedName
      return window.testFile
    }
    const create = FileSystemFileHandle.prototype.createWritable
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      const stream = await create.apply(this, args)
      if (!window.watchWrites || this !== window.testFile) return stream
      const write = stream.write.bind(stream)
      stream.write = async chunk => {
        await write(chunk)
        window.writes++
        if (window.failWrite) throw new DOMException('Disk full', 'QuotaExceededError')
      }
      return stream
    }
    const Native = window.OfflineAudioContext
    window.blocks = []
    window.OfflineAudioContext = class extends Native {
      constructor(...args) {
        super(...args)
        window.blocks.push(this.length)
      }
    }
  })
  page.setDefaultTimeout(60000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.getByTestId('studio-scene').waitFor()
  await page.evaluate(() => {
    const el = document.createElement('input')
    el.type = 'file'
    el.multiple = true
    el.id = 'long-source'
    el.hidden = true
    document.body.appendChild(el)
  })
  await page.locator('#long-source').setInputFiles([video, audio])
  await page.evaluate(async ({ fps, duration }) => {
    const store = window.__omniframe_store, s = store.getState
    s().newProject()
    s().setProjectName('Clock')
    s().setCustomSequenceDimensions(320,180)
    s().setProjectFps(fps)
    await s().importFiles(document.querySelector('#long-source').files)
    const video = s().assets.find(a => a.kind === 'video')
    const audio = s().assets.find(a => a.kind === 'audio')
    s().addClipToTrack(s().ensureTrack('video'), video.id, 0)
    for (let i = 0; i < 5; i++) {
      s().addClipToTrack(s().createTrack('audio'), audio.id, 4.25)
      s().setClipProp(s().selectedClipId, { volume: .2 })
    }
    s().setPlayhead(5)
    store.setState({ previewQuality: 'low', exportRange: { in: .25, out: .25 + duration } })
    const root = await navigator.storage.getDirectory()
    window.testFile = await root.getFileHandle('test.mp4', { create: true })
    const stream = await window.testFile.createWritable()
    await stream.write('original contents')
    await stream.close()
    window.watchWrites = true
    window.writes = 0
    window.blocks.length = 0
  }, { fps, duration })
  const open = async (format = 'mp4') => {
    await page.getByTestId('export-options-toggle').click()
    await page.getByTestId('export-disk-' + format).click({ trial: true })
    if (process.env.MENU_SCREENSHOT) await page.screenshot({ path: process.env.MENU_SCREENSHOT })
    await page.getByTestId('export-disk-' + format).click()
  }
  // Retrieve the private file only after asserting the editor did not
  // also initiate a regular download.
  const retrieve = async name => {
    assert.deepEqual(downloads, [])
    const [movie] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(async name => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(await window.testFile.getFile())
        link.download = name
        link.click()
      }, name),
    ])
    const path = join(folder, name)
    await movie.saveAs(path)
    assert.deepEqual(downloads.splice(0), [name])
    return path
  }
  await open()
  await page.waitForFunction(() => window.writes > 0)
  await page.getByTestId('cancel-video-export').click()
  await page.getByRole('status').filter({ hasText: 'Export cancelled' }).waitFor()
  assert.equal(await page.evaluate(async () => (await window.testFile.getFile()).text()), 'original contents')
  console.log('PASS cancellation after partial write preserves the existing destination')
  await page.evaluate(() => {
    window.failWrite = true
    window.__omniframe_store.setState({ exportRange: { in: 3.9, out: 4.6 } })
  })
  await open('webm')
  await page.getByRole('status').filter({ hasText: 'Export failed: Disk full' }).waitFor()
  assert.equal(await page.evaluate(async () => (await window.testFile.getFile()).text()), 'original contents')
  console.log('PASS disk write error preserves the existing destination')
  await page.evaluate(() => {
    window.failWrite = false
    window.__omniframe_store.setState({ exportRange: { in: 3.9, out: 9.25 } })
  })
  await open('webm')
  await page.getByRole('status').filter({ hasText: 'WebM saved' }).waitFor()
  assert.equal(await page.evaluate(() => window.pickerName), 'Clock.23.976fps.webm')
  const webm = await retrieve('result.webm')
  const source = new Input({ formats: ALL_FORMATS, source: new BufferSource(readFileSync(webm)) })
  const track = await source.getPrimaryVideoTrack()
  assert.match(await track.getCodec(), /^vp[89]$/)
  assert.equal(await (await source.getPrimaryAudioTrack()).getCodec(), 'opus')
  let frames = 0
  for await (const packet of new EncodedPacketSink(track).packets()) {
    assert.ok(Math.abs(packet.timestamp - frames / fps) < .001)
    frames++
  }
  source.dispose()
  assert.equal(frames, Math.ceil(5.35 * fps))
  const pcm = samples(webm)
  assert.ok(Math.abs(pcm.length - 5.35 * rate) < 960)
  const onset = pcm.findIndex(x => Math.abs(x) > .04)
  assert.ok(Math.abs(onset - .35 * rate) < 64, 'Incorrect WebM onset at ' + onset)
  console.log('PASS direct WebM after write failure', { frames, onset, samples: pcm.length })
  await page.evaluate(duration => {
    window.blocks.length = 0
    window.__omniframe_store.setState({ exportRange: { in: .25, out: .25 + duration } })
  }, duration)
  await open()
  const status = page.getByRole('status').filter({ hasText: /MP4 saved|Export failed/ })
  await status.waitFor({ timeout: 360000 })
  assert.equal(await status.innerText(), 'MP4 saved')
  assert.deepEqual(downloads, [])
  const state = await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return { transport: [s.playhead, s.previewQuality, s.playing], blocks: window.blocks, name: window.pickerName }
  })
  console.log('After export', state)
  assert.deepEqual(state.transport, [5,'low',false])
  assert.equal(state.name, 'Clock.23.976fps.mp4')
  assert.ok(state.blocks.length >= 15 && Math.max(...state.blocks) <= 184320)
  await verify(await retrieve('result.mp4'))
  assert.deepEqual(errors, [])
} finally { await browser.close() }
