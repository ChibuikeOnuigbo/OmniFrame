import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const root = path.resolve(import.meta.dirname, '..')
await inflate(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${path.join(os.tmpdir(), 'al2023/lib')}:${os.tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    window.__desktopCalls = []
    let fullscreen = false
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, body, options) => {
        window.__desktopCalls.push(command)
        if (command === 'omniframe_desktop_info') return { os: 'linux', arch: 'x86_64', appVersion: '0.1.0', fullscreen }
        if (command === 'omniframe_toggle_fullscreen') return (fullscreen = !fullscreen)
        if (command === 'omniframe_ping') return 'pong'
        if (command === 'ai_denoise_wav') {
          if (!(body instanceof ArrayBuffer) || body !== window.__testWav) throw new Error('Expected original WAV bytes')
          if (options.headers['x-omni-strength'] !== '0.75') throw new Error('Missing strength')
          return body
        }
        throw new Error(`Unexpected desktop command: ${command}`)
      },
    }
  })
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  const badge = page.getByTestId('desktop-badge')
  await badge.waitFor({ state: 'visible' })
  assert.equal(await badge.innerText(), '')
  assert.equal(await badge.getAttribute('aria-label'), 'Enter fullscreen')
  const ping = await page.evaluate(async () => (await import('/src/lib/desktop.ts')).pingDesktop())
  assert.equal(ping, 'pong')
  const echoed = await page.evaluate(async () => {
    const { denoiseViaDesktop } = await import('/src/lib/aiDenoise.ts')
    window.__testWav = new ArrayBuffer(1024 * 1024)
    return await denoiseViaDesktop(window.__testWav, .75) === window.__testWav
  })
  assert.ok(echoed)
  console.log('PASS binary denoise input, strength and output through the simulated desktop bridge')
  await badge.click()
  await page.waitForFunction(() => window.__desktopCalls.includes('omniframe_toggle_fullscreen'))
  await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).waitFor()
  const calls = await page.evaluate(() => window.__desktopCalls)
  assert.ok(calls.includes('omniframe_desktop_info'))
  console.log('PASS desktop frontend detected Tauri, used an icon for fullscreen and completed info/ping/fullscreen IPC contracts')
  const recovery = await page.evaluate(async () => {
    const commands = []
    const original = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, ...args) => {
      if (cmd === 'ai_denoise_wav' || cmd === 'roto_segment') {
        commands.push(cmd)
        throw Error('Python 3 not found on PATH')
      }
      return original(cmd, ...args)
    }
    try {
      const { checkLocalFallback } = await import('/qa/desktop-inference-fallback.js')
      return { masks: await checkLocalFallback(), commands }
    } finally { window.__TAURI_INTERNALS__.invoke = original }
  })
  assert.deepEqual(recovery.commands, ['ai_denoise_wav', ...Array(4).fill('roto_segment')])
  console.log('PASS local denoise and cutouts after simulated missing Python', recovery.masks)
} finally { await browser.close() }
