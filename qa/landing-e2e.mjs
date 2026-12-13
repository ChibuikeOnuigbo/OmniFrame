import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import serverlessChromium, { inflate } from '@sparticuz/chromium'
import { chromium } from 'playwright'

const root = process.cwd()
const url = process.env.URL || 'http://localhost:5173/'
const outputDir = process.env.QA_OUTPUT_DIR || join(root, 'qa-output/landing')
mkdirSync(outputDir, { recursive: true })
await inflate(join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')

const browser = await chromium.launch({
  executablePath: await serverlessChromium.executablePath(),
  args: ['--no-sandbox', '--use-gl=swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const results = []
const errors = []
const failed = []

function trackErrors(checkedPage) {
  checkedPage.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  checkedPage.on('pageerror', error => errors.push(String(error)))
  checkedPage.on('requestfailed', request => failed.push(`${request.url()} :: ${request.failure()?.errorText}`))
}

function pass(name, detail = '') {
  results.push({ name, status: 'PASS', detail })
  console.log('PASS', name, detail)
}

try {
  trackErrors(page)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const landing = page.getByTestId('landing-page')
  const openStudio = page.getByRole('button', { name: 'Open Studio' })
  const source = page.getByRole('link', { name: 'GitHub' })
  const preview = page.getByRole('img', { name: /OmniFrame Studio/ })
  await landing.waitFor({ state: 'visible' })
  assert(await page.getByRole('heading', { name: 'Edit video. In your browser.' }).isVisible())
  assert(await openStudio.isEnabled())
  assert.equal(await source.getAttribute('href'), 'https://github.com/ChibuikeOnuigbo/OmniFrame')
  await preview.evaluate(image => image.decode())
  assert.deepEqual(await page.getByRole('list', { name: 'Editing tools' }).getByRole('listitem').allTextContents(), ['Masking', 'Motion tracking', '3D editing'])
  pass('Landing shows the editor preview, features, and two navigation actions')

  await page.screenshot({ path: join(outputDir, 'landing-1440x900.png') })
  for (const [width, height] of [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [430, 932], [390, 844], [360, 800], [320, 680]]) {
    await page.setViewportSize({ width, height })
    const metrics = await landing.evaluate(element => ({
      width: element.clientWidth,
      contentWidth: element.scrollWidth,
      documentWidth: document.documentElement.scrollWidth,
    }))
    assert.equal(metrics.documentWidth, width)
    assert.equal(metrics.contentWidth, metrics.width)
    assert(await openStudio.isVisible())
    assert(await openStudio.evaluate(button => button.getBoundingClientRect().bottom <= innerHeight))
    assert(await source.isVisible())
    pass(`Landing fits ${width}×${height}`)
    if (width === 360 || width === 320) await page.screenshot({ path: join(outputDir, `landing-${width}x${height}.png`) })
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install({ time: new Date('2026-12-13T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-13T00:00:01Z'))
  await source.focus()
  await page.keyboard.press('Tab')
  assert(await openStudio.evaluate(element => element === document.activeElement))
  await page.keyboard.press('Enter')
  const wave = page.getByTestId('transition-wave')
  await wave.waitFor({ state: 'visible' })
  await page.evaluate(() => document.getAnimations().forEach(animation => {
    animation.pause()
    animation.currentTime = 420
  }))
  assert(await landing.evaluate(element => element.classList.contains('of-landing-leave')))
  assert(await page.getByTestId('studio-scene').isVisible())
  const waveMetrics = await wave.evaluate(element => ({
    left: element.getBoundingClientRect().left,
    width: element.getBoundingClientRect().width,
    duration: getComputedStyle(element).animationDuration,
    easing: getComputedStyle(element).animationTimingFunction,
  }))
  assert(waveMetrics.left > 0 && waveMetrics.left < 1440 && waveMetrics.width <= 80)
  assert.equal(waveMetrics.duration, '0.98s')
  assert.equal(waveMetrics.easing, 'cubic-bezier(0.32, 0, 0.67, 0)')
  assert.match(await landing.evaluate(element => getComputedStyle(element).clipPath), /^polygon\(/)
  await page.screenshot({ path: join(outputDir, 'landing-transition.png') })
  await page.clock.runFor(1000)
  await page.clock.resume()
  await page.waitForURL('**/#studio')
  await page.getByTestId('timeline').waitFor({ state: 'visible' })
  pass('Keyboard activation opens Studio with the existing masked transition')

  await page.goBack()
  await landing.waitFor({ state: 'visible' })
  await page.goForward()
  await page.getByTestId('timeline').waitFor({ state: 'visible' })
  pass('Browser history switches between the landing page and Studio')

  const reducedMotionPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  trackErrors(reducedMotionPage)
  await reducedMotionPage.goto(url, { waitUntil: 'domcontentloaded' })
  await reducedMotionPage.getByRole('button', { name: 'Open Studio' }).click()
  await reducedMotionPage.waitForURL('**/#studio')
  await reducedMotionPage.getByTestId('timeline').waitFor({ state: 'visible' })
  pass('Open Studio works with reduced motion')

  assert.deepEqual(errors, [])
  assert.deepEqual(failed, [])
  pass('Landing and Studio entry have no runtime errors or failed requests')
  writeFileSync(join(outputDir, 'landing-results.json'), JSON.stringify({ results, errors, failed }, null, 2))
  console.log(`RESULT ${results.length} PASS`)
} finally {
  await browser.close()
}
