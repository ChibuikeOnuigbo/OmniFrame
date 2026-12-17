// Run against fresh Vite after npm run fetch:u2netp. Calls the real Python
// sidecar via a simulated IPC bridge. This does not launch the Tauri binary.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const output = mkdtempSync(join(tmpdir(), 'roto-u2netp-'))
console.log('Review masks in', output)
await inflate(join(process.cwd(), 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  let calls = 0
  await page.exposeFunction('runSidecar', (payload) => {
    const { framePng, modelFile } = JSON.parse(payload)
    assert.equal(modelFile, 'u2netp.onnx')
    const mask = execFileSync(process.env.PYTHON || 'python3', [
      'scripts/python/roto_onnx.py', '--model', 'public/models/u2netp.onnx',
    ], { input: Buffer.from(framePng), encoding: 'utf8', timeout: 30_000 })
    calls++
    return mask
  })
  page.setDefaultTimeout(60_000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio')
  await page.getByTestId('studio-scene').waitFor({ timeout: 60_000 })
  await page.getByTestId('left-tab-omniframe').click()
  await page.getByTestId('omniframe-section-rotomask').click()
  await page.getByTestId('roto-catalog-btn').click()
  await page.getByTestId('roto-catalog-u2netp').click()
  // Missing public assets can be served the HTML fallback by Vite.
  await page.route('**/models/u2netp.onnx', route => route.fulfill({ body: '<html/>' }), { times: 1 })
  await page.getByTestId('roto-load-model-btn').click()
  await page.waitForFunction(() => window.__omniframe_store.getState().rotoStatus.state === 'error')
  assert.match(await page.getByTestId('roto-model-status').innerText(), /fetch:u2netp/)
  await page.getByTestId('roto-load-model-btn').click()
  await page.waitForFunction(() => ['ready', 'error'].includes(window.__omniframe_store.getState().rotoStatus.state))
  const status = await page.getByTestId('roto-model-status').innerText()
  assert.match(status, /U²-NetP .*loaded/, status)
  await page.screenshot({ path: join(output, 'picker.png') })

  for (const [name, width, height] of [['portrait', 320, 480], ['pexels-car', 400, 300]]) {
    const result = await page.evaluate(async ({ name, width, height }) => {
      const store = window.__omniframe_store
      const img = new Image()
      img.src = `/assets/effect-subjects/${name}.jpg`
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, (height - img.height) / 2)
      const url = canvas.toDataURL()
      store.setState({ clips: [], assets: [], tracks: [], playhead: 0 })
      const state = store.getState()
      state.addAsset({ id: name, kind: 'image', name, width, height, duration: 5, url })
      state.addClipToTrack(state.ensureTrack('video'), name, 0)
      store.setState({ selectedClipId: store.getState().clips[0].id })
      async function segment() {
        state.clearRoto()
        await state.addRotoClick(0.5, 0.5, true)
        const { rotoResult, rotoStatus } = store.getState()
        if (rotoResult?.engine !== 'url-u2netp') throw new Error(rotoStatus.message)
        return rotoResult
      }
      const web = await segment()
      const { getRotoSession } = await import('/src/lib/rotoModels.ts')
      const session = await getRotoSession(state.rotoImportedModels.find(m => m.id === 'url-u2netp'))
      const run = session.run
      let native
      try {
        // A broken IPC/decode path would otherwise silently fall back to WASM.
        session.run = () => { throw new Error('Unexpected web fallback') }
        window.__TAURI_INTERNALS__ = { invoke: (cmd, body, options) => {
          if (cmd !== 'roto_segment') throw new Error(cmd)
          if (!(body instanceof ArrayBuffer)) throw new Error('Expected a binary PNG')
          return window.runSidecar(JSON.stringify({
            framePng: Array.from(new Uint8Array(body)),
            modelFile: options.headers['x-omni-model'],
          }))
        } }
        native = await segment()
      } finally {
        session.run = run
        delete window.__TAURI_INTERNALS__
      }
      const a = web.mask.data, b = native.mask.data
      let union = 0, overlap = 0
      for (let i = 0; i < a.length; i++) {
        if (a[i] >= 128 || b[i] >= 128) union++
        if (a[i] >= 128 && b[i] >= 128) overlap++
      }
      return {
        images: { source: url, web: web.maskDataUrl, native: native.maskDataUrl },
        metrics: { name, web: web.coverage, native: native.coverage, iou: overlap / union },
      }
    }, { name, width, height })
    for (const [label, url] of Object.entries(result.images)) {
      writeFileSync(join(output, `${name}-${label}.png`), Buffer.from(url.split(',')[1], 'base64'))
    }
    console.log(result.metrics)
    assert.ok(result.metrics.web > 0.1 && result.metrics.web < 0.95)
    assert.ok(result.metrics.iou > 0.9)
  }
  assert.equal(calls, 2)
  await page.getByTestId('roto-import-input').setInputFiles('public/models/u2netp.onnx')
  await page.waitForFunction(() => window.__omniframe_store.getState().rotoModelId.startsWith('imported-'))
  assert.equal(await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return s.rotoImportedModels.find(m => m.id === s.rotoModelId)?.normalization
  }), 'u2net')
} finally {
  await browser.close()
}
