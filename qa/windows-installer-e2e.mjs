// Run only on a fresh Windows runner. Never update or uninstall a personal copy.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { checkFixedVideo } from './checkFixedVideo.mjs'

const env = process.env
assert.ok(process.platform === 'win32' && env.GITHUB_ACTIONS === 'true' &&
  env.RUNNER_ENVIRONMENT === 'github-hosted', 'Requires a disposable GitHub-hosted Windows runner')
const install = join(env.LOCALAPPDATA, 'OmniFrame')
const exe = join(install, 'omniframe.exe'), uninstall = join(install, 'uninstall.exe')
const loader = join(install, 'WebView2Loader.dll')
const nsis = resolve('src-tauri/target/release/bundle/nsis')
const installers = readdirSync(nsis).filter(name => name.endsWith('_x64-setup.exe'))
assert.equal(installers.length, 1)
const setup = join(nsis, installers[0])
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit', timeout: 180000 })
const registry = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OmniFrame'
const registered = () => execFileSync('pwsh', ['-NoProfile', '-Command', "Test-Path '" + registry + "'"],
  { encoding: 'utf8' }).trim() === 'True'
assert.ok(!existsSync(install) && !registered(), 'The runner already has an installation')

async function waitFor(read, message) {
  for (let i = 0; i < 120; i++) {
    const found = await read()
    if (found) return found
    await sleep(500)
  }
  throw new Error(message)
}

function checkFiles() {
  assert.ok(registered(), 'Missing current-user uninstall registration')
  assert.ok(existsSync(exe), 'Missing installed editor')
  assert.ok(existsSync(uninstall), 'Missing uninstaller')
  // webview2-com-sys links WebView2LoaderStatic on MSVC. The GNU target
  // ships a DLL. Both must launch the real webview and answer the IPC call.
  const builtLoader = resolve('src-tauri/target/release/WebView2Loader.dll')
  if (existsSync(builtLoader)) {
    assert.ok(readFileSync(loader).equals(readFileSync(builtLoader)), 'WebView2 loader changed')
  }
  const files = readdirSync('public/models').filter(name => /\.(onnx|json)$/.test(name))
    .map(name => ['public/models/' + name, 'models/' + name])
  for (const name of ['denoise_common.py', 'denoise_onnx.py', 'roto_onnx.py']) {
    files.push(['scripts/python/' + name, 'scripts/' + name])
  }
  for (const [src, dst] of files) {
    assert.ok(readFileSync(src).equals(readFileSync(join(install, dst))), 'Installed file differs: ' + dst)
  }
  console.log('PASS installation registration, executable and', files.length, 'resources')
}

async function launch() {
  const folder = mkdtempSync(join(env.RUNNER_TEMP, 'omniframe-'))
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  const app = spawn(exe, [], { cwd: folder, stdio: 'inherit', env: {
    ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port + ' --force-renderer-accessibility',
  } })
  await once(app, 'spawn')
  let browser
  try {
    const endpoint = 'http://127.0.0.1:' + port
    // Some installed WebView2 runtimes do not expose a DevTools endpoint.
    // Exercise the native window via UI Automation and check the same web
    // build separately on Edge in that case. Label the two results distinctly.
    let connected = false
    for (let i = 0; i < 30 && !connected; i++) {
      await sleep(500)
      assert.equal(app.exitCode, null, 'OmniFrame closed during startup')
      connected = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(1500) })
        .then(r => r.ok).catch(() => false)
    }
    if (!connected) {
      console.log('No WebView2 automation endpoint. Checking native controls via UI Automation.')
      run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('qa/windows-studio.ps1'),
        '-AppProcessId', String(app.pid)])
      return false
    }
    browser = await chromium.connectOverCDP(endpoint, { timeout: 30000, isLocal: true })
    const page = await waitFor(() => browser.contexts().flatMap(c => c.pages())
      .find(p => /^https?:\/\/tauri\.localhost\//.test(p.url())), 'Missing Tauri window')
    page.on('pageerror', error => console.error('Studio page error', error.message))
    await page.getByTestId('desktop-badge').waitFor()
    const info = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('omniframe_desktop_info'))
    assert.equal(info.os, 'windows')
    console.log('PASS launched native Windows Studio', info.arch, info.appVersion)
    await checkFixedVideo(page, folder)
    return true
  } finally {
    await browser?.close()
    if (app.exitCode === null) {
      run('pwsh', ['-NoProfile', '-Command', '(Get-Process -Id ' + app.pid + ').CloseMainWindow()'])
      await waitFor(() => app.exitCode !== null, 'Application did not close')
    }
    assert.equal(app.exitCode, 0)
  }
}

async function checkEdgeExport() {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 5542, strictPort: true } })
  let browser
  try {
    browser = await chromium.launch({ channel: 'msedge' })
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    await page.goto('http://127.0.0.1:5542/#studio', { waitUntil: 'networkidle' })
    await checkFixedVideo(page, mkdtempSync(join(env.RUNNER_TEMP, 'edge-export-')))
    console.log('PASS Windows Edge export on the bundled frontend. Native WebView2 export untested.')
  } finally {
    await browser?.close()
    await server.close()
  }
}

run(setup, ['/S'])
try {
  checkFiles()
  run(setup, ['/S', '/UPDATE'])
  checkFiles()
  console.log('PASS same-version reinstall')
  if (!await launch()) await checkEdgeExport()
} finally {
  run(uninstall, ['/S'])
  await waitFor(() => ![exe, loader, uninstall].some(file => existsSync(file)) && !registered(),
    'Uninstall left application files or registration behind')
  console.log('PASS silent uninstall')
}
