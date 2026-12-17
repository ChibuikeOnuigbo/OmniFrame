import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'

const ff = args => execFileSync(ffmpeg.path, ['-v', 'error', ...args])

export async function checkClockMovie(file, format, sound = true) {
  const bytes = readFileSync(file)
  if (format === 'mp4') {
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')
    assert.ok(bytes.includes(Buffer.from('avc1')))
  }
  const raw = ff(['-i', file, '-an', '-vsync', '0', '-vf', 'crop=2:2:68:12', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])
  assert.equal(raw.length, 15 * 12)
  const pixels = Array.from(raw).filter((_, i) => i % 12 === 0)
  for (const [i, value] of pixels.entries()) {
    assert.ok(Math.abs(value - (24 + (6 + i) * 7 - 16) * 255 / 219) < 5, 'Unexpected frame ' + i + ' at ' + value)
  }
  if (!sound) return bytes
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })
  try {
    const track = await input.getPrimaryAudioTrack()
    assert.ok(track)
    assert.equal(await track.getCodec(), format === 'mp4' ? 'aac' : 'opus')
    let previous, count = 0
    for await (const packet of new EncodedPacketSink(track).packets()) {
      if (previous !== undefined) {
        assert.ok(packet.timestamp > previous, 'repeated or backward audio timestamp')
        if (format === 'mp4') assert.equal(Math.round((packet.timestamp - previous) * 48000), 1024)
      }
      previous = packet.timestamp
      count++
    }
    assert.ok(count >= 30, 'audio packets missing')
  } finally { input.dispose() }
  const pcm = ff(['-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'])
  const audio = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
  const onset = audio.findIndex(v => Math.abs(v) > .08)
  console.log(format, '15 frames, cue at sample', onset, 'decoded samples', audio.length)
  assert.ok(Math.abs(onset - 12000) < 96, 'sound cue shifted by more than 2 ms')
  assert.ok(Math.abs(audio.length - 30000) < 1024, 'audio duration differs by more than one AAC packet')
  return bytes
}

export async function checkFixedVideo(page, dir) {
  const source = join(dir, 'ramp.mp4')
  // The source MP4 has one AAC priming packet before zero. Its half-second
  // chirp and visual ramp share a clock. Trim 250 ms from the beginning.
  ff([
    '-f', 'lavfi', '-i', 'nullsrc=size=320x180:rate=24:duration=1,geq=lum=24+N*7:cb=128:cr=128',
    '-f', 'lavfi', '-i', 'aevalsrc=0.45*sin(2*PI*(410+950*t)*t)*gte(t\\,0.5):s=48000:d=1',
    '-c:v', 'libx264', '-threads', '2', '-bf', '0', '-crf', '10', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', source,
  ])
  const errors = [], requests = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', r => requests.push(r.url()))
  page.setDefaultTimeout(60000)
  await page.getByTestId('studio-scene').waitFor()
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'clock'
    input.hidden = true
    document.body.appendChild(input)
  })
  await page.locator('#clock').setInputFiles(source)
  await page.evaluate(async () => {
    const store = window.__omniframe_store, s = store.getState
    s().newProject()
    s().setCustomSequenceDimensions(320, 180)
    s().setProjectFps(24)
    await s().importFiles(document.getElementById('clock').files)
    s().addClipToTrack(s().ensureTrack('video'), s().assets[0].id, 0)
    s().setClipProp(s().selectedClipId, { volume: 0 })
    s().setPlayhead(.75)
    store.setState({ previewQuality: 'low', exportRange: { in: .25, out: .875 } })
  })
  const render = async (name, format) => {
    await page.getByTestId('export-options-toggle').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByTestId('export-fixed-' + format).click(),
    ])
    assert.ok(download.suggestedFilename().endsWith('24fps.' + format))
    const file = join(dir, name + '.' + format)
    await download.saveAs(file)
    const restored = await page.evaluate(() => {
      const s = window.__omniframe_store.getState()
      return [s.playhead, s.previewQuality, s.playing]
    })
    assert.deepEqual(restored, [.75, 'low', false])
    return checkClockMovie(file, format, name !== 'silent')
  }
  const silent = await render('silent', 'mp4')
  assert.ok(!silent.includes(Buffer.from('mp4a')), 'muted export should omit the audio track')
  assert.equal(requests.filter(url => /aac[-_]encoder/i.test(url)).length, 0, 'silent export loaded the AAC fallback')
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setClipProp(s.clips[0].id, { volume: .7 })
  })
  const cases = [['mp4', false], ['webm', false]]
  // Only the pinned Linux Chromium is known to emit the original preroll.
  if (process.platform === 'linux') cases.push(['mp4', true])
  for (const [format, dropFirst] of cases) {
    if (dropFirst) {
      // Reproduce a native AAC decoder that consumes one packet as preroll.
      await page.evaluate(() => {
        const Native = window.AudioDecoder
        window.AudioDecoder = class extends Native {
          constructor(opts) {
            let first = true
            super({ ...opts, output: data => {
              if (first) {
                first = false
                data.close()
              } else opts.output(data)
            } })
          }
        }
      })
    }
    await render(dropFirst ? 'preroll' : 'sound', format).finally(async () => {
      if (dropFirst) await page.evaluate(() => { window.AudioDecoder = Object.getPrototypeOf(window.AudioDecoder) })
    })
  }
  assert.deepEqual(errors, [])
  console.log('PASS fixed MP4 and WebM, mute, timed cue, marked range, frame order and transport restoration')
}
