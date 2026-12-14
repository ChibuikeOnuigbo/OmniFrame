import { chromium as pwChromium } from 'playwright'
import serverlessChromium, { inflate } from '@sparticuz/chromium'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = process.cwd()
const URL = process.env.URL || 'http://localhost:5173/#studio'
const SHOTS = join(ROOT, 'qa/screenshots')
const REPORTS = join(ROOT, 'qa/reports')

mkdirSync(SHOTS, { recursive: true })
mkdirSync(REPORTS, { recursive: true })

await inflate(join(ROOT, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${join(tmpdir(), 'al2023/lib')}:${tmpdir()}`

const browser = await pwChromium.launch({
  executablePath: await serverlessChromium.executablePath(),
  args: ['--no-sandbox', '--use-gl=swiftshader'],
})

const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
const results = []
const errors = []

page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (e) => errors.push(String(e)))

const assert = (v, n, d = '') => {
  if (!v) throw Error(`${n}: ${d}`)
  results.push({ name: n, status: 'PASS', detail: d })
  console.log('PASS', n, d)
}

try {
  await page.goto(URL, { waitUntil: 'networkidle' })

  const id = name => page.getByTestId(name)
  await page.evaluate(() => {
    const editor = window.__omniframe_store.getState()
    editor.setLeftOpen(true)
    editor.setRightOpen(true)
  })
  const toolbar = id('timeline-toolbar')
  await toolbar.waitFor()
  const clipped = await toolbar.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    return [...el.querySelectorAll('button,input')].filter(control => {
      const box = control.getBoundingClientRect()
      if (!box.width) return false
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return box.width < 24 || box.height < 24 || box.left < bounds.left || box.right > bounds.right || !control.contains(hit)
    }).map(control => control.dataset.testid || control.title)
  })
  assert(!clipped.length, 'Docked laptop timeline controls fit and accept clicks', clipped.join(', '))

  // 1. Verify Audio Meter component in Transport Bar
  const meter = page.locator('[data-testid="audio-vu-meter"]')
  await meter.waitFor({ state: 'visible', timeout: 5000 })
  assert(await meter.isVisible(), 'Audio VU Meter is visible in transport bar')

  const leftBar = page.locator('[data-testid="vu-meter-left-bar"]')
  const rightBar = page.locator('[data-testid="vu-meter-right-bar"]')
  assert((await leftBar.count()) > 0, 'Left channel LED bar mounted in DOM')
  assert((await rightBar.count()) > 0, 'Right channel LED bar mounted in DOM')

  const masterVolSlider = page.locator('[data-testid="master-volume-slider"]')
  assert(await masterVolSlider.isVisible(), 'Master volume slider visible')
  await masterVolSlider.fill('1.25')
  const volValue = await page.evaluate(() => window.__omniframe_store.getState().masterVolume)
  assert(Math.abs(volValue - 1.25) < 0.01, 'Master volume updated in store')

  const muteBtn = page.locator('[data-testid="audio-master-mute-btn"]')
  await muteBtn.click()
  const isMuted = await page.evaluate(() => window.__omniframe_store.getState().masterMuted)
  assert(isMuted === true, 'Master mute toggled to true')
  await muteBtn.click()
  const isUnmuted = await page.evaluate(() => window.__omniframe_store.getState().masterMuted)
  assert(isUnmuted === false, 'Master mute toggled back to false')

  // 2. Test Add Marker button and Marker popup
  const addMarkerBtn = page.locator('[data-testid="add-marker-btn"]')
  await addMarkerBtn.waitFor({ state: 'visible' })
  assert(await addMarkerBtn.isVisible(), 'Add Marker button visible in timeline toolbar')

  // Seek playhead to 2.5s
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(2.5))
  await addMarkerBtn.click()

  const markerPopup = page.locator('[data-testid="marker-popup"]')
  await markerPopup.waitFor({ state: 'visible', timeout: 5000 })
  assert(await markerPopup.isVisible(), 'Marker popup opened upon clicking Add Marker')

  // Fill in marker properties
  await page.locator('[data-testid="marker-label-input"]').fill('Chorus Drop')
  await page.locator('[data-testid="marker-kind-cue"]').click()
  await page.locator('[data-testid="marker-notes-input"]').fill('Cue visual distortion and transition')

  await page.screenshot({ path: join(SHOTS, 'marker-dialog-active.png') })

  // The popup commits edits on blur.
  await page.locator('[data-testid="marker-close-btn"]').click()
  await markerPopup.waitFor({ state: 'hidden' })
  assert((await markerPopup.count()) === 0, 'Marker popup closed')

  // 3. Verify Marker rendered on Timeline Ruler
  const markersOnRuler = page.locator('[data-testid="timeline-marker"]')
  await markersOnRuler.first().waitFor({ state: 'visible' })
  assert((await markersOnRuler.count()) === 1, 'Marker pin rendered on timeline ruler')

  const flag = markersOnRuler.first().locator('div').first()
  const markerColor = await flag.evaluate(el => getComputedStyle(el).backgroundColor)
  assert(markerColor === 'rgb(34, 197, 94)', 'Cue marker rendered with green flag')
  const title = await markersOnRuler.first().getAttribute('title')
  assert(title.includes('Chorus Drop') && title.includes('Cue visual distortion and transition'), 'Marker name and notes saved on blur')

  const markerTime = await markersOnRuler.first().getAttribute('data-marker-time')
  assert(Math.abs(parseFloat(markerTime) - 2.5) < 0.05, 'Marker positioned at exact playhead time')

  // 4. Test Single Click seek
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(0))
  await flag.click()
  await page.waitForTimeout(200)
  const currentPlayhead = await page.evaluate(() => window.__omniframe_store.getState().playhead)
  assert(Math.abs(currentPlayhead - 2.5) < 0.05, 'Clicking marker seeks playhead to marker time')

  // 5. Test Keyboard Shortcut M
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(5.0))
  await page.keyboard.press('m')
  await markerPopup.waitFor({ state: 'visible', timeout: 5000 })
  assert(await markerPopup.isVisible(), 'Pressing M shortcut opened Marker popup at 5.0s')

  await page.locator('[data-testid="marker-label-input"]').fill('Outro Fade')
  await page.locator('[data-testid="marker-kind-section"]').click()
  await page.locator('[data-testid="marker-close-btn"]').click()
  await markerPopup.waitFor({ state: 'hidden' })

  assert((await page.locator('[data-testid="timeline-marker"]').count()) === 2, 'Two markers rendered on ruler')

  // 6. Test Double Click edit & Delete Marker
  await flag.dblclick()
  await markerPopup.waitFor({ state: 'visible' })
  assert(await markerPopup.isVisible(), 'Double clicking marker opens edit popup')

  await page.locator('[data-testid="marker-delete-btn"]').click()
  await markerPopup.waitFor({ state: 'hidden' })
  assert((await page.locator('[data-testid="timeline-marker"]').count()) === 1, 'Marker deleted successfully')

  await page.screenshot({ path: join(SHOTS, 'timeline-markers-and-vu-meter.png') })

  // 7. Both channels must respond to real audio and settle when paused.
  await page.getByTitle('Go to start (Home)').click()
  await id('panel-all-import-input').setInputFiles(join(ROOT, 'qa/fixtures/test-audio-6s.ogg'))
  await page.getByRole('button', { name: /Add .*test-audio-6s.* to timeline/ }).click({ force: true })
  await id('timeline-clip').first().waitFor()
  const expectSignal = () => page.waitForFunction(() => ['left', 'right'].every(channel => {
    const bar = document.querySelector(`[data-testid="vu-meter-${channel}-bar"]`)
    return bar.getBoundingClientRect().width > 1 && parseFloat(bar.nextElementSibling.style.left) > 5
  }), undefined, { timeout: 5000 })
  await page.getByTitle('Play (Space)').click()
  await expectSignal()
  await page.getByTitle('Pause (Space)').click()
  await page.waitForFunction(() => ['left', 'right'].every(channel => {
    const bar = document.querySelector(`[data-testid="vu-meter-${channel}-bar"]`)
    return bar.getBoundingClientRect().width === 0 && parseFloat(getComputedStyle(bar.nextElementSibling).left) === 0
  }), undefined, { timeout: 2000 })
  await page.getByTitle('Play (Space)').click()
  await expectSignal()
  assert(await leftBar.isVisible() && await rightBar.isVisible(), 'Stereo bars and peaks respond, decay, and resume')
  await page.getByTitle('Pause (Space)').click()

  // 8. Page the same toolbar at a phone width without displacing the tracks.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const editor = window.__omniframe_store.getState()
    editor.setLeftOpen(false)
    editor.setRightOpen(false)
  })
  const next = page.getByRole('button', { name: 'Next timeline tools' })
  const previous = page.getByRole('button', { name: 'Previous timeline tools' })
  const inView = locator => locator.evaluate(el => {
    const box = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  })
  await next.click()
  assert(await inView(addMarkerBtn), 'First page advance exposes marker controls')
  await next.click()
  assert(await inView(masterVolSlider) && await inView(id('snapping-toggle')), 'Second page advance exposes audio and zoom')
  await previous.click()
  await previous.click()
  assert(await inView(page.getByTitle('Play (Space)')), 'Previous buttons restore transport')

  // Verify zero errors
  assert(errors.length === 0, 'zero runtime errors', errors.join(' | '))

  writeFileSync(
    join(REPORTS, 'marker-audiometer-results.json'),
    JSON.stringify({ results, errors }, null, 2),
  )
  console.log(`RESULT ${results.length} PASS`)
} finally {
  await browser.close()
}
