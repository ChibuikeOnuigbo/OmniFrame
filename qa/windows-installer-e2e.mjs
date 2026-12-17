// Run only on a fresh Windows runner. Never update or uninstall a personal copy.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { checkFixedVideo, checkClockMovie } from './checkFixedVideo.mjs'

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
  // PE optional header Subsystem field, IMAGE_SUBSYSTEM_WINDOWS_GUI.
  const binary = readFileSync(exe)
  assert.equal(binary.readUInt16LE(binary.readUInt32LE(0x3c) + 24 + 68), 2, 'Unexpected console window')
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

async function launch(project) {
  const folder = mkdtempSync(join(env.RUNNER_TEMP, 'omniframe-'))
  const outputs = [folder, join(env.USERPROFILE, 'Downloads')].map(path => join(path, 'OmniClock.24fps.mp4'))
  assert.ok(!outputs.some(file => existsSync(file)))
  const app = spawn(exe, [], { cwd: folder, stdio: 'inherit', env: {
    ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--force-renderer-accessibility',
  } })
  await once(app, 'spawn')
  try {
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('qa/windows-studio.ps1'),
      '-AppProcessId', String(app.pid), '-Project', project])
    const movie = await waitFor(() => outputs.find(file => existsSync(file)), 'Missing native MP4 download')
    await sleep(1000)
    await checkClockMovie(movie, 'mp4')
    console.log('PASS native Windows WebView2 MP4 from the reopened project')
  } finally {
    if (app.exitCode === null) {
      // A modal dialog may have caused the test to fail. Close the owned
      // dialog before retrying CloseMainWindow on this disposable install.
      run('pwsh', ['-NoProfile', '-Command', `
        $studio = Get-Process -Id ${app.pid}
        if (!$studio.CloseMainWindow()) {
          Add-Type -AssemblyName System.Windows.Forms
          [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
          Start-Sleep -Milliseconds 700
          $studio.Refresh()
          $studio.CloseMainWindow()
        }`])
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
    console.log('PASS Windows Edge export on the bundled frontend')
    page.once('dialog', dialog => dialog.accept('OmniClock'))
    const [project] = await Promise.all([
      page.waitForEvent('download'), page.getByTestId('save-omni-project').click(),
    ])
    const file = join(env.RUNNER_TEMP, 'OmniClock.omni')
    await project.saveAs(file)
    return file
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
  run('python.exe', ['qa/desktop-sidecar-inference.py', '--resources', install])
  const project = await checkEdgeExport()
  await launch(project)
} finally {
  run(uninstall, ['/S'])
  await waitFor(() => ![exe, loader, uninstall].some(file => existsSync(file)) && !registered(),
    'Uninstall left application files or registration behind')
  console.log('PASS silent uninstall')
}
