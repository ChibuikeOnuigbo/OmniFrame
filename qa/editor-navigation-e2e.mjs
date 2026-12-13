// Run against fresh Vite. No credentials, requests to providers or project media required.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const out = process.env.OUT || join(tmpdir(), 'omniframe-navigation')
mkdirSync(out, { recursive: true })
await inflate(join(process.cwd(), 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(15000)
  const id = key => page.getByTestId(key)
  const shot = async file => {
    await page.mouse.move(1, 1)
    await page.screenshot({ path: join(out, file + '.png') })
  }
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle', timeout: 90000 })
  await id('timeline').waitFor()
  await page.evaluate(() => window.__omniframe_store.getState().setCustomShortcut('hide', 'Alt+H'))
  await id('help-info-button').click()
  await id('help-modal').waitFor()
  assert.equal(await id('settings-popup').count(), 0)
  const input = page.getByLabel('Search help')
  assert.ok(await input.evaluate(el => el === document.activeElement))
  await input.fill('sculpt')
  await id('help-entry-primitive-sculpt').locator('summary').click()
  await shot('help')
  await page.getByRole('button', {name:'Keyboard shortcuts', exact:true}).click()
  await input.fill('Hide / Unhide Clip')
  assert.equal(await id('help-modal').locator('kbd').innerText(), 'Alt+H')
  await page.keyboard.press('Escape')
  await id('help-modal').waitFor({ state: 'detached' })
  assert.ok(await id('help-info-button').evaluate(el => el === document.activeElement))
  console.log('PASS help opens, filters, displays edited shortcuts and returns focus')

  await id('settings-button').click()
  const popup = id('settings-popup')
  await popup.waitFor()
  const search = popup.getByLabel('Search settings')
  await search.fill('drop frame')
  assert.equal(await id('settings-search-results').getByRole('button').count(), 0)
  await search.fill('')
  await id('setting-project-fps').selectOption('29.97')
  const controls = await page.evaluate(async () => {
    const { SETTINGS_REGISTRY } = await import('/src/lib/settingsRegistry.ts')
    return SETTINGS_REGISTRY.map(({label, testId, category}) => ({label, testId, category}))
  })
  const bad = []
  for (const {label, testId} of controls) {
    await search.fill(label)
    const row = id('settings-search-results').getByText(label, { exact: true }).first()
    await row.locator('..').locator('..').press('Enter')
    await id('settings-search-results').waitFor({ state: 'detached' })
    const focused = await page.evaluate(testId => {
      const t = document.querySelector('[data-testid="' + CSS.escape(testId) + '"]')
      return t?.contains(document.activeElement) || false
    }, testId)
    if (!focused) bad.push([label, testId])
  }
  assert.deepEqual(bad, [])
  console.log('PASS keyboard focus on all', controls.length, 'settings search targets')
  const category = name => popup.locator('[data-category-id="' + name + '"]')
  await category('contextMenu').click()
  assert.match(await id('ctx-setting-toggle-hide-toggle').innerText(), /Alt\+H/)
  await category('ai').click()
  await id('setting-audio-isolation-model').selectOption('dsp-crossover-fast')
  await category('playback').click()
  await id('performance-profile-laptop').click()
  await shot('playback')
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 })
    for (const name of new Set(controls.map(item => item.category))) {
      await category(name).click()
      const state = await popup.evaluate(el => {
        const content = el.querySelector('nav + section')
        return [content.scrollWidth - content.clientWidth, /Web \+ desktop|zero-latency|Changes apply live|Gamified Interactive Feedback/i.test(el.innerText)]
      })
      assert.ok(state[0] <= 1 && !state[1], JSON.stringify({ width, name, state }))
      if (width === 390 && name === 'playback') await shot('mobile-settings')
    }
  }
  await page.keyboard.press('Escape')
  await popup.waitFor({ state: 'detached' })
  assert.ok(await id('settings-button').evaluate(el => el === document.activeElement))
  await page.setViewportSize({ width: 1366, height: 768 })
  await id('left-tab-audio').click()
  await id('panel-engine-select').waitFor()
  await page.waitForFunction(() => !document.querySelector('[data-testid="panel-demucs-status"]')?.innerText.includes('Checking for'))
  assert.equal(await id('panel-engine-select').inputValue(), 'dsp-crossover-fast')
  assert.deepEqual(errors, [])
  console.log('PASS responsive categories, current key bindings, active isolation model and no page errors')
} finally {
  await browser.close()
}
