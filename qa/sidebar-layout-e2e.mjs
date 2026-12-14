// URL=http://localhost:5173/#studio node qa/sidebar-layout-e2e.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${join(tmpdir(), 'al2023/lib')}:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(8000)
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'domcontentloaded' })
  await page.getByTestId('studio-scene').waitFor({ state: 'visible', timeout: 60000 })
  const byId = id => page.getByTestId(id)
  const panel = byId('left-panel')
  const rail = byId('tool-rail-scroll')
  const tools = rail.locator('button[data-testid^="left-tab-"][aria-pressed]')
  const finder = byId('tool-finder-open')

  for (const [width, height] of [[1366, 768], [1024, 700], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.__omniframe_store.getState().setLeftOpen(false))
    await byId('category-filter-all').click()
    await byId('left-tab-media').click()
    await page.waitForFunction(() => document.querySelector('#left-panel').clientWidth >= 270)
    const bounds = await panel.boundingBox()
    assert.equal(bounds.x, 48)
    assert.ok(bounds.x + bounds.width < width)
    assert.equal(await panel.evaluate(el => getComputedStyle(el).position === 'absolute'), width < 1080)
    assert.equal(await panel.getByRole('heading', { name: 'Media Library' }).evaluate(el => el.scrollWidth <= el.clientWidth), true)
    assert.equal(await rail.evaluate(el => el.scrollHeight <= el.clientHeight), true, 'full default tool list fits')
    const buttons = await tools.evaluateAll(elements => elements.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      const center = x + width / 2
      return { center, y, height, hittable: el.contains(document.elementFromPoint(center, y + height / 2)) }
    }))
    assert.equal(buttons.length, 14)
    for (const [index, button] of buttons.entries()) {
      assert.ok(Math.abs(button.center - 24) <= 1 && button.height >= 29 && button.hittable)
      if (index) assert.ok(button.y >= buttons[index - 1].y + buttons[index - 1].height)
    }
    await byId('category-filter-2d').click()
    assert.equal(await tools.count(), 5)
    await byId('left-tab-drawing').click()
    const tabs = panel.getByTestId('sections-tablist')
    await tabs.locator('[aria-selected="true"]').press('End')
    const last = tabs.getByRole('tab').last()
    assert.equal(await last.getAttribute('aria-selected'), 'true')
    assert.ok(await last.evaluate(el => el === document.activeElement))
    await last.press('Home')
    assert.equal(await tabs.getByRole('tab').first().getAttribute('aria-selected'), 'true')
    if (width < 640) {
      const options = byId('mobile-panel-options')
      await options.locator('summary').click()
      await options.getByText('Use accordion sections').click()
      await tabs.waitFor({ state: 'hidden' })
      await options.locator('summary').click()
      await options.getByText('Use tabbed sections').click()
      await tabs.waitFor({ state: 'visible' })
    }
    if (width < 1080) {
      await page.mouse.click(width - 8, height / 2)
      await panel.getByRole('heading', { name: 'Drawing & Paint' }).waitFor({ state: 'hidden' })
      assert.equal(await panel.getAttribute('data-open'), 'false')
    }
    console.log(`PASS ${width}×${height} tool alignment, selection, sections and drawer geometry`)
  }

  // A short screen needs scrolling, even with a collapsed panel.
  await page.setViewportSize({ width: 640, height: 440 })
  await byId('category-filter-all').click()
  const before = await finder.boundingBox()
  await finder.press('End')
  assert.ok(await byId('left-tab-threed').evaluate(el => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight))
  assert.ok(await rail.evaluate(el => el.scrollTop > 0))
  assert.deepEqual(await finder.boundingBox(), before)
  await page.keyboard.press('Home')
  assert.ok(await finder.evaluate(el => el === document.activeElement))
  await page.keyboard.press('ArrowDown')
  assert.ok(await byId('category-filter-all').evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
  console.log('PASS short-screen keyboard access and pinned search')
} finally {
  await browser.close()
}
