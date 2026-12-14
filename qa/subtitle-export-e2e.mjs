// With Vite running: URL=http://127.0.0.1:5173/#studio node qa/subtitle-export-e2e.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${join(tmpdir(), 'al2023/lib')}:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(12000)
  const id = test => page.getByTestId(test)
  const upload = (name, source) => id('subtitle-import-input').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(source),
  })
  const download = async (format, filename) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download ' + format }).click(),
    ])
    assert.equal(file.suggestedFilename(), filename)
    return readFile(await file.path(), 'utf8')
  }
  const tracks = page.getByLabel('Subtitle track')
  const selectedTrack = () => page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    const trackId = s.clips.find(c => c.id === s.selectedClipId).trackId
    return s.clips.filter(c => c.trackId === trackId).map(c => [c.start, Math.round(c.duration * 1000), c.textStyle.text])
  })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded' })
  await id('studio-scene').waitFor({ timeout: 60000 })
  await page.evaluate(() => window.__omniframe_store.getState().newProject())
  await id('left-tab-text').click()
  await id('text-submode-subtitles-btn').click()
  await id('subtitle-import-btn').waitFor()
  assert.equal(await id('subtitle-export').count(), 0)
  const cue = '1\r\n00:00:01,234 --> 00:00:01,346\r\nFirst\r\n\r\n'
  await upload('too-many.srt', cue.repeat(1001))
  await id('text-panel').getByText(/1,000 cues/).waitFor()
  assert.equal(await id('timeline-clip').count(), 0)

  await upload('Original.srt', cue + '2\r\n00:00:04,000 --> 00:00:05,123\r\n<i>Later</i>')
  await tracks.waitFor()
  const originalId = await tracks.inputValue()
  await id('submode-back-btn').click()
  const edit = 'Café 🌙 & <literal>\nNOTE 東京 --> Berlin\n\nمرحبا'
  await id('text-title-input').fill(edit)
  assert.deepEqual(await selectedTrack(), [[1.234, 112, edit], [4, 1123, 'Later']])

  // Simulate timeline edits independent of file order, plus a hidden and blank clip.
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setClipProp(s.clips[1].id, { start: 0.1206, duration: 0.555 })
    const base = s.clips[0]
    window.__omniframe_store.setState({
      clips: [...window.__omniframe_store.getState().clips,
        { ...base, id: 'hidden', hidden: true },
        { ...base, id: 'empty', textStyle: { text: '  ' } }],
    })
  })
  await id('text-submode-subtitles-btn').click()
  await upload('Another.vtt', 'WEBVTT\n\nNOTE test\n00:00.000 --> 00:01.000\nIgnore\n\n00:00.123 --> 00:02.000 align:end\nOther')
  await page.waitForFunction(() => document.querySelector('[aria-label="Subtitle track"]').options.length === 2)
  assert.deepEqual(await selectedTrack(), [[0.123, 1877, 'Other']])
  assert.notEqual(await tracks.inputValue(), originalId)
  await tracks.selectOption(originalId)
  const srt = await download('SRT', 'Original - Captions.srt')
  const srtBody = 'Café 🌙 & <\u200bliteral>\nNOTE 東京 --> Berlin\n\u200b\nمرحبا'
  assert.equal(srt, '1\n00:00:00,121 --> 00:00:00,676\nLater\n\n2\n00:00:01,234 --> 00:00:01,346\n' + srtBody + '\n')
  const decoded = execFileSync(ffmpeg.path, ['-v', 'error', '-f', 'srt', '-i', 'pipe:', '-f', 'ass', '-'], {
    input: srt, encoding: 'utf8',
  })
  assert(decoded.includes(srtBody.replace(/\n/g, '\\N')), decoded)
  await page.setViewportSize({ width: 320, height: 680 })
  await page.evaluate(() => window.__omniframe_store.getState().setLeftDockWidth(220))
  await page.waitForFunction(() => document.querySelector('[data-testid="left-panel"]').getBoundingClientRect().width <= 1)
  await page.evaluate(() => window.__omniframe_store.getState().setLeftOpen(true))
  await page.waitForFunction(() => document.querySelector('[data-testid="left-panel"]').getBoundingClientRect().width >= 171)
  assert(await id('text-panel').evaluate(el => el.scrollWidth <= el.clientWidth))
  const title = await id('submode-focused-title').boundingBox()
  const options = await id('mobile-panel-options').boundingBox()
  assert(title.width > 0 && title.x + title.width <= options.x, 'Subtitles header overlaps panel actions')
  if (process.env.SUBTITLE_SCREENSHOT) await page.screenshot({ path: process.env.SUBTITLE_SCREENSHOT })
  const vtt = await download('WebVTT', 'Original - Captions.vtt')
  const body = 'Café 🌙 &amp; &lt;literal&gt;\nNOTE 東京 --&gt; Berlin\n&nbsp;\nمرحبا'
  assert.equal(vtt, 'WEBVTT\n\n00:00:00.121 --> 00:00:00.676\nLater\n\n00:00:01.234 --> 00:00:01.346\n' + body + '\n')
  assert.deepEqual(await selectedTrack(), [[0.123, 1877, 'Other']], 'download preserves selection')
  // Verify Chromium's independent WebVTT parser accepts both cues.
  const native = await page.evaluate(async source => {
    const video = document.createElement('video')
    const track = document.createElement('track')
    const url = URL.createObjectURL(new Blob([source], { type: 'text/vtt' }))
    const loaded = new Promise((resolve, reject) => {
      track.onload = resolve
      track.onerror = () => reject(new Error('Could not parse WebVTT'))
    })
    track.src = url
    video.append(track)
    track.track.mode = 'hidden'
    await loaded
    URL.revokeObjectURL(url)
    return Array.from(track.track.cues, cue => [cue.startTime, cue.endTime, cue.getCueAsHTML().textContent])
  }, vtt)
  assert.deepEqual(native, [[0.121, 0.676, 'Later'], [1.234, 1.346, edit.replace('\n\n', '\n\u00a0\n')]])
  for (const [name, content] of [['roundtrip.srt', srt], ['roundtrip.vtt', vtt]]) {
    await upload(name, content)
    await id('text-panel').getByText('Imported 2 caption clips from ' + name + '.').waitFor()
    assert.deepEqual(await selectedTrack(), [[0.121, 555, 'Later'], [1.234, 112, edit]])
  }
  await id('submode-back-btn').click()
  const buttons = page.getByRole('group', { name: 'Text tools' }).getByRole('button')
  assert(await buttons.evaluateAll(items => items.every(el => el.scrollWidth <= el.clientWidth)))
  await id('text-submode-subtitles-btn').click()
  await id('subtitle-export').waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS subtitle edits, timing, track choice, SRT/WebVTT downloads and reimport, native WebVTT and 320px layout')
} finally {
  await browser.close()
}
