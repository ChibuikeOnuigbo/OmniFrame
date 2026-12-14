// Run against a fresh Vite server. No fixture, project or screenshot files are written.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${join(tmpdir(), 'al2023/lib')}:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const id = test => page.getByTestId(test)
  page.setDefaultTimeout(12000)
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded' })
  await id('studio-scene').waitFor({ timeout: 60000 })
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.newProject()
    s.setLeftTab('media')
    s.addAsset({ id: 'lake', kind: 'image', name: 'Lake.jpg', url: '/assets/effect-subjects/landscape.jpg', duration: 6, width: 640, height: 360 })
  })
  await id('media-asset').waitFor()
  assert.equal(await id('timeline-sequence-indicator').count(), 0)
  assert.equal(await id('left-tab-effects').innerText(), '')
  assert.match(await id('left-tab-effects').getAttribute('title'), /LUT/)
  const xml = id('media-xml-toggle')
  assert.equal(await id('alight-xml-import').isVisible(), false)
  await xml.click()
  for (const test of ['alight-xml-import', 'alight-xml-export', 'template-xml-export']) {
    assert(await id(test).isVisible())
  }
  await xml.click()
  await page.getByRole('button', { name: /^Preview Lake.jpg/ }).click()
  await id('preview-asset-detail-name').waitFor()
  assert.equal((await id('preview-asset-detail').innerText()).trim(), 'Lake.jpg')
  await id('close-asset-preview-btn').click()
  await id('asset-info-btn').focus()
  await page.keyboard.press('Enter')
  await id('media-info-modal').waitFor()
  await id('close-media-info-modal').click()
  await id('add-to-timeline-btn').click()
  await id('timeline-clip').waitFor()
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.selectClip(s.clips[0].id)
    s.setPlayhead(2)
    s.setMonitorMode('program')
    s.setRightOpen(true)
  })
  await id('section-tab-clip').waitFor()
  assert.equal(await id('sections-icon-rail').getByRole('tab', { selected: true }).count(), 1)
  assert.equal(await id('inspector-panel').getByTestId('section-header-clip').evaluate(el => el.offsetHeight), 1)
  await id('quick-bar-split').click()
  assert.equal(await id('timeline-clip').count(), 2)
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setPlayhead(0)
    s.addTextTitleClip('Open water', 3)
    s.setCustomSequenceDimensions(1280, 720)
    s.setRightOpen(false)
  })
  const title = page.locator('[data-testid="timeline-clip"][data-kind="text"]')
  assert.equal((await title.innerText()).match(/Open water/g)?.length, 1)
  for (const header of await id('track-header').all()) {
    assert.equal(await header.locator('[data-testid^="track-kind-badge-"]').count(), 0)
    assert(await header.locator('span[role=img]').getAttribute('title'))
    const actions = await header.getByRole('button').evaluateAll(buttons => buttons.map(button => button.offsetWidth))
    assert(actions.length >= 5 && actions.every(width => width >= 24), JSON.stringify(actions))
  }
  const checkButtons = async (testIds, parent) => {
    const box = await parent.boundingBox()
    for (const test of testIds) {
      const button = id(test)
      await button.waitFor()
      const r = await button.boundingBox()
      assert(r.width >= 24 && r.height >= 24 && r.x >= box.x - 1 && r.x + r.width <= box.x + box.width + 1,
        JSON.stringify({ test, r, box }))
    }
  }
  for (const [width, height, dock] of [[1366, 768, 320], [1024, 700, 276], [390, 844, 320], [320, 680, 220]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(w => {
      const s = window.__omniframe_store.getState()
      s.setLeftDockWidth(w)
      s.setLeftOpen(false)
      s.selectClip(s.clips.find(c => c.kind === 'text').id)
    }, dock)
    await page.waitForFunction(() => document.querySelector('[data-testid="left-panel"]').getBoundingClientRect().width <= 1)
    const bar = id('selection-quick-bar')
    await bar.waitFor()
    assert.equal(await bar.innerText(), '')
    await checkButtons(['quick-bar-effects', 'quick-bar-text', 'quick-bar-split', 'quick-bar-delete'], id('preview-viewport'))
    const a = await bar.boundingBox()
    const b = await id('ratio-selector-btn').boundingBox()
    assert(a.x + a.width <= b.x || a.y + a.height <= b.y, JSON.stringify({ width, a, b }))
    await id('quick-bar-effects').click()
    const panel = id('left-panel')
    await id('fx-target-layer').waitFor()
    await page.waitForFunction(w => document.querySelector('[data-testid="left-panel"]').getBoundingClientRect().width >= Math.min(w - 48, innerWidth - 56) - 1, dock)
    await checkButtons(['fx-target-layer', 'fx-collection-prev', 'fx-collection-next'], panel)
    assert.equal(await id('section-tab-fx-catalog').innerText(), 'Catalog')
    for (const [tab, controls] of [
      ['transitions', ['transition-dur-0.5', 'transition-dur-5', 'transition-pillar-device', 'transition-pillar-classic']],
      ['audio', ['audio-recorder-toggle', 'audio-pitch-tempo-toggle', 'panel-mode-keep-vocal', 'panel-mode-remove-vocal']],
      ['media', ['media-import-btn', 'giphy-open', 'media-xml-toggle']],
    ]) {
      await page.evaluate(name => window.__omniframe_store.getState().setLeftTab(name), tab)
      await id(controls[0]).waitFor()
      await checkButtons(controls, panel)
      if (tab === 'audio') {
        await id('panel-engine-select').selectOption('omni-voicetarget')
        assert.equal(await id('panel-demucs-status').count(), 0)
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    console.log('PASS', width, 'wide,', dock - 48, 'px panel, action sizes and alignment')
  }
  await page.evaluate(() => window.__omniframe_store.getState().setLeftOpen(false))
  await id('quick-bar-delete').click()
  assert.equal(await title.count(), 0)
  assert.equal(await id('timeline-clip').count(), 2)
  // A moving clip adds the primary video export button, which needs extra space.
  await id('import-input').setInputFiles(join(import.meta.dirname, 'fixtures/pexels-cinematic-8s.webm'))
  await page.waitForFunction(() => window.__omniframe_store.getState().assets.some(a => a.kind === 'video'))
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.addClipToTrack(s.ensureTrack('video'), s.assets.find(a => a.kind === 'video').id, 6)
  })
  await id('export-video-btn').waitFor()
  for (const width of [320, 359, 360, 390, 420, 640, 700, 767, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    const fits = await page.locator('header').first().evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('button')].every(b => !b.offsetWidth || b.offsetWidth >= 24))
    assert(fits, `Header overflow or small target with video at ${width}px`)
    if (width === 320) {
      await id('mobile-workspace-tools').click()
      const menu = id('mobile-workspace-menu')
      await menu.getByText('Save project', { exact: true }).waitFor()
      const chooser = page.waitForEvent('filechooser')
      await menu.getByText('Open project', { exact: true }).click()
      assert.equal(await (await chooser).element().getAttribute('data-testid'), 'omni-project-input')
    }
  }
  console.log('PASS video export toolbar at 11 widths and phone project menu')
  assert.deepEqual(errors, [])
  console.log('PASS XML, media preview and details, add, split, title, inspector, delete')
} finally {
  await browser.close()
}
