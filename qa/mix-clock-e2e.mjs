// Run against Vite dev. Compare a nonzero source trim and a marked range
// against a separately decoded reference, including three mixer boundaries.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
const temp = mkdtempSync(join(tmpdir(), 'omniframe-mix-'))
const ff = args => execFileSync(ffmpeg.path, ['-v', 'error', ...args])
try {
  const page = await browser.newPage()
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  await page.getByTestId('studio-scene').waitFor()
  await page.evaluate(() => {
    const el = document.createElement('input')
    el.type = 'file'
    el.multiple = true
    el.hidden = true
    el.id = 'mix-source'
    document.body.appendChild(el)
  })
  for (const rate of [32000, 44100, 48000]) for (const format of ['m4a', 'wav']) {
    const path = join(temp, rate + '.' + format)
    const reference = path + '.f32'
    ff(['-f', 'lavfi', '-i', 'aevalsrc=0.33*sin(2*PI*(320*t+19*t*t)):s=' + rate + ':d=13', '-ac', '2', path])
    ff(['-i', path, '-af', 'pan=mono|c0=c0', '-ar', '48000', '-f', 'f32le', reference])
    await page.locator('#mix-source').setInputFiles([path, reference])
    const result = await page.evaluate(async () => {
      const { mixAudio } = await import('/src/lib/fixedAudio.ts')
      const [file, decoded] = document.querySelector('#mix-source').files
      const url = URL.createObjectURL(file)
      try {
        const range = {
          recordFrom: .5, recordTo: 12.2, check() {},
          state: {
            tracks: [{ id: 'a', type: 'audio' }],
            clips: [{ trackId: 'a', volume: 1, kind: 'audio', assetId: 'b', start: .25, inPoint: .125, duration: 12.5 }],
            assets: [{ id: 'b', kind: 'audio', name: file.name, url }],
          },
        }
        const ref = new Float32Array(await decoded.arrayBuffer())
        // 0.5 - 0.25 + 0.125 seconds of the source precede the first sample.
        const offset = 18000
        let count = 0, peak = 0, blocks = 0
        for await (const { buffer } of mixAudio(range)) {
          const channel = buffer.getChannelData(0)
          for (const sample of channel) {
            peak = Math.max(peak, Math.abs(sample - ref[offset + count]))
            count++
          }
          blocks++
        }
        return { count, blocks, peak }
      } finally {
        URL.revokeObjectURL(url)
      }
    })
    console.log(rate, format, result)
    assert.equal(result.count, 561600)
    assert.equal(result.blocks, 4)
    // Allow sub-sample offsets at 44.1 kHz. A dropped sample at a decoded
    // packet boundary measured up to 0.238 on this 0.33 amplitude sweep.
    assert.ok(result.peak < .025)
  }
  console.log('PASS trimmed AAC and PCM at 32, 44.1 and 48 kHz across mixer blocks')
} finally {
  await browser.close()
  rmSync(temp, { recursive: true, force: true })
}
