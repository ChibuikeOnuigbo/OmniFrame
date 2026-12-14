import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import chrome, { inflate } from '@sparticuz/chromium'
import { chromium } from 'playwright'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox', '--use-gl=swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle' })
  const clock = page.getByTestId('current-time')
  const field = page.getByRole('textbox', { name: 'Go to time', exact: true })
  const position = () => page.evaluate(() => window.__omniframe_store.getState().playhead)
  const jump = async (value, expected) => {
    await clock.click()
    await field.fill(value)
    await field.press('Enter')
    await field.waitFor({ state: 'hidden' })
    assert.equal(await position(), expected)
  }
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() => {
      const store = window.__omniframe_store
      store.setState({ projectFps: 30, dropFrameTimecode: false, playhead: 0, duration: 120, pxPerSec: 100 })
      store.getState().setLeftOpen(false)
      store.getState().setRightOpen(false)
    })
    await jump('00:00:01:15', 1.5)
    await jump('+.125', 1.625)
    await jump('-3', 0)
    await jump('150', 120)
    await jump('41.001', 41.001)
    const scroller = page.getByLabel('Timeline tracks, scrollable')
    assert(await scroller.evaluate(el => el.scrollLeft < 4100 && el.scrollLeft + el.clientWidth - 168 > 4100))
    await clock.press('Enter')
    assert(await field.evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length))
    assert(await field.evaluate(el => el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0))
    await field.press('Enter')
    assert.equal(await position(), 41.001)
    await clock.click()
    await field.pressSequentially('m k')
    await field.press('Home')
    assert.equal(await position(), 41.001)
    assert.equal(await page.evaluate(() => window.__omniframe_store.getState().markers.length), 0)
    await field.press('Escape')
    await clock.click()
    await field.fill('21')
    await field.press('Tab')
    assert.equal(await position(), 41.001)
    await page.evaluate(() => window.__omniframe_store.setState({ projectFps: 29.97, dropFrameTimecode: true }))
    await clock.click()
    await field.fill('00:01:00;01')
    await field.press('Enter')
    assert(await field.evaluate(el => !el.validity.valid && document.activeElement === el))
    assert.equal(await position(), 41.001)
    await field.fill('00:01:00;02')
    await field.press('Enter')
    assert.equal(await position(), 1800 / 29.97)
    assert.equal(await clock.textContent(), '00:01:00;02')
    await page.keyboard.press('Space')
    assert.equal(await page.evaluate(() => window.__omniframe_store.getState().playing), true)
    await clock.click()
    await field.waitFor()
    assert.equal(await page.evaluate(() => window.__omniframe_store.getState().playing), false)
    await field.press('Escape')
    assert(await clock.evaluate(el => document.activeElement === el))
    console.log('Timecode jump passed at', width)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
