import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import { checkFixedVideo, checkClockMovie } from './checkFixedVideo.mjs'

const dir = mkdtempSync(join(tmpdir(), 'omni-mp4-'))
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${tmpdir()}/al2023/lib:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await checkFixedVideo(page, dir)
  page.once('dialog', d => d.accept('OmniClock'))
  const [project] = await Promise.all([
    page.waitForEvent('download'), page.getByTestId('save-omni-project').click(),
  ])
  const file = join(dir, 'OmniClock.omni')
  await project.saveAs(file)

  // Reopen in a fresh context so the codec probe cannot reuse a cached success.
  const limited = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = [], downloads = []
  limited.on('pageerror', e => errors.push(e.message))
  limited.on('download', d => downloads.push(d.suggestedFilename()))
  await limited.addInitScript(() => {
    window.VideoEncoder = class extends window.VideoEncoder {
      static async isConfigSupported(config) {
        if (config.codec.startsWith('avc')) return { config, supported: false }
        return super.isConfigSupported(config)
      }
    }
  })
  await limited.goto(page.url(), { waitUntil: 'networkidle' })
  await limited.getByTestId('omni-project-input').setInputFiles(file)
  await limited.waitForFunction(() => window.__omniframe_store.getState().projectName === 'OmniClock')
  const transport = () => limited.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return [s.playhead, s.previewQuality, s.playing, s.exportRange]
  })
  const before = await transport()
  await limited.getByTestId('export-options-toggle').click()
  await limited.getByTestId('export-fixed-mp4').click()
  await limited.getByRole('status').filter({ hasText: 'H.264 is unavailable' }).waitFor()
  assert.deepEqual(await transport(), before)
  assert.deepEqual(downloads, [])
  await limited.getByTestId('export-options-toggle').click()
  const [webm] = await Promise.all([
    limited.waitForEvent('download'), limited.getByTestId('export-fixed-webm').click(),
  ])
  const movie = join(dir, 'fallback.webm')
  await webm.saveAs(movie)
  await checkClockMovie(movie, 'webm')
  assert.deepEqual(await transport(), before)
  assert.deepEqual(downloads, ['OmniClock.24fps.webm'])
  assert.deepEqual(errors, [])
  console.log('PASS reopened project, simulated unavailable H.264 and successful WebM recovery')
} finally { await browser.close() }
