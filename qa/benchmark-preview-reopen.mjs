// Run with a trusted local .omni file and a desktop-sized studio window.
// Timing starts at file selection and stops at visible preview coverage.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const [, , project, name] = process.argv
if (!project || !name) throw Error('Usage: node qa/benchmark-preview-reopen.mjs project.omni "Clip name"')
const url = new URL(process.env.URL || 'http://localhost:5173/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local studio server')
url.hash = 'studio'
const options = { viewport: { width: 1366, height: 768 } }
if (process.env.PW_EXE) {
  options.executablePath = process.env.PW_EXE
} else if (process.platform === 'linux') {
  await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
  process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  options.executablePath = await chrome.executablePath()
  options.args = ['--use-gl=swiftshader']
}
const profile = await mkdtemp(join(tmpdir(), 'omni-bench-'))
const runs = []
try {
  for (let n = 0; n < 4; n++) {
    const context = await chromium.launchPersistentContext(profile, options)
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      const id = key => page.getByTestId(key)
      const settings = async () => {
        await id('settings-button').click()
        await page.getByRole('button', { name: /Playback & Performance/ }).click()
      }
      await page.goto(url.href, { waitUntil: 'networkidle' })
      await id('studio-scene').waitFor()
      assert.equal(new URL(page.url()).origin, url.origin)
      if (!n) {
        await settings()
        await id('performance-profile-laptop').click()
        await id('keep-local-previews').check()
        await page.getByRole('button', { name: 'Close settings' }).click()
      }
      const generation = await page.evaluate(() => window.__omniframe_store.getState().projectGeneration)
      const start = performance.now()
      await id('omni-project-input').setInputFiles(project)
      await page.waitForFunction(g => window.__omniframe_store.getState().projectGeneration !== g, generation)
      const installedMs = Math.round(performance.now() - start)
      let commandMs
      if (!n) {
        const selector = await page.evaluate(name => {
          const clips = window.__omniframe_store.getState().clips.filter(c => c.name === name)
          if (clips.length !== 1) throw Error('Select a unique visual clip name')
          return '[data-clip-id="' + CSS.escape(clips[0].id) + '"]'
        }, name)
        await id('timeline-clip').and(page.locator(selector)).click({ button: 'right' })
        commandMs = Math.round(performance.now() - start)
        await id('ctx-render-preview').click()
      }
      await id('preview-range').first().waitFor({ timeout: 180000 })
      const readyMs = Math.round(performance.now() - start)
      await settings()
      await page.getByText('Saved on this device', { exact: true }).waitFor({ timeout: 30000 })
      assert.equal(await id('performance-profile-laptop').getAttribute('aria-pressed'), 'true')
      assert.deepEqual(errors, [])
      runs.push({ action: n ? 'restore' : 'render', installedMs, commandMs, readyMs })
    } finally {
      await context.close()
    }
  }
  const medianReopenMs = runs.slice(1).map(r => r.readyMs).sort((a,b) => a-b)[1]
  console.log(JSON.stringify({ runs, medianReopenMs }, null, 2))
} finally {
  await rm(profile, { recursive: true, force: true })
}
