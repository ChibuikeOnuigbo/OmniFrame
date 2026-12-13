/**
 * Adjustment-layer and LUT workflow regression test.
 *
 * Run with a Vite server at localhost:5173:
 *   URL=http://localhost:5173/#studio node qa/adjustments-lut-e2e.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium as playwrightChromium } from 'playwright'
import serverlessChromium, { inflate } from '@sparticuz/chromium'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'

const URL = process.env.URL || 'http://localhost:5173/#studio'
const builtinCount = 30
const screenshotDir = join(process.cwd(), 'test-results', 'adjustments-lut')
let executablePath = process.env.CHROME_PATH
if (!executablePath) {
  await inflate(join(process.cwd(), 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
  process.env.LD_LIBRARY_PATH = `${join(tmpdir(), 'al2023/lib')}:${tmpdir()}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`
  executablePath = await serverlessChromium.executablePath()
}

const browser = await playwrightChromium.launch({
  executablePath,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-webgl'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const runtimeErrors = []
page.setDefaultTimeout(15000)
page.setDefaultNavigationTimeout(20000)
page.on('pageerror', (error) => runtimeErrors.push(String(error)))
page.on('console', (message) => message.type() === 'error' && runtimeErrors.push(message.text()))
const waitForState = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 })

try {
  console.log('Loading editor')
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid="studio-scene"]')
  await page.evaluate(() => window.__omniframe_store.getState().setPreviewQuality('low'))
  await page.waitForFunction(() => document.querySelector('#of-canvas')?.width === 426, null, { timeout: 15000 })
  console.log('Editor ready at low preview quality for deterministic LUT rendering')

  const seeded = await page.evaluate(() => {
    const store = window.__omniframe_store
    const state = store?.getState?.()
    if (!state) throw new Error('Editor store was not exposed')
    const image = state.assets.find((asset) => asset.id === 'asset-death-note-img')
    if (!image) throw new Error('Bundled image fixture is missing')
    const baseTrackId = state.createTrack('video')
    state.addClipToTrack(baseTrackId, image.id, 0)
    const baseClip = store.getState().clips.find((clip) => clip.trackId === baseTrackId)
    if (!baseClip) throw new Error('Could not seed base image clip')
    store.getState().setClipProp(baseClip.id, { transform: { ...baseClip.transform, scale: 0.82 } })
    const addTitle = (text, trackId, y, color) => {
      store.getState().addTextTitleClip(text, 4)
      const title = store.getState().clips.find((clip) => clip.textStyle?.text === text)
      if (!title) throw new Error(`Could not seed ${text}`)
      store.getState().setClipProp(title.id, {
        trackId,
        transform: { ...title.transform, y },
        textStyle: { ...title.textStyle, fontSize: 90, color: '#ffffff', backgroundColor: color },
      })
      return title.id
    }
    const upperTrackId = state.createTrack('video', 'above', baseTrackId)
    const lowerTrackId = state.createTrack('video', 'below', baseTrackId)
    addTitle('TOP TITLE', upperTrackId, -177, '#00ff00')
    // The scaled image ends before the lower title's color patch.
    const lowerTitleId = addTitle('LOWER TITLE', lowerTrackId, 300, '#ff0000')
    // Older projects embed already-normalized (blue-fastest) LUT text on clips.
    store.getState().addLutToClip(lowerTitleId, {
      name: 'Legacy Identity', intensity: 1, enabled: true,
      cubeText: 'LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1\n',
    })
    store.getState().selectClip(baseClip.id)
    return { baseClipId: baseClip.id, baseTrackId, upperTrackId, lowerTrackId }
  })
  console.log('Seeded bundled footage and titles above and below it')

  const samplePoints = {
    footage: [110, 140],
    upperTitle: [213, 40],
    lowerTitle: [213, 232],
    maskOutside: [60, 40],
    maskInside: [213, 120],
    maskEdge: [287, 120],
  }

  const samplePreviewPixels = () => page.evaluate((points) => {
    const canvas = document.querySelector('#of-canvas')
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Preview canvas is missing')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Preview canvas has no 2D context')
    return Object.fromEntries(Object.entries(points).map(([name, [x, y]]) =>
      [name, Array.from(context.getImageData(x, y, 1, 1).data)],
    ))
  }, samplePoints)
  await waitForState(({ upperTitle, lowerTitle }) => {
    const canvas = document.querySelector('#of-canvas')
    if (!(canvas instanceof HTMLCanvasElement) || canvas.width !== 426) return false
    const context = canvas.getContext('2d')
    if (!context) return false
    const upper = context.getImageData(...upperTitle, 1, 1).data
    const lower = context.getImageData(...lowerTitle, 1, 1).data
    return upper.join(',') === '0,255,0,255' && lower.join(',') === '255,0,0,255'
  }, samplePoints)
  const previewBeforeGrade = await samplePreviewPixels()

  // Check every bundled 3D cube, including the five TYMM cubes.
  const catalogResponse = await page.request.get(new globalThis.URL('/luts/manifest.json', URL).toString(), { timeout: 15000 })
  assert.equal(catalogResponse.status(), 200, 'LUT manifest is served')
  const catalog = await catalogResponse.json()
  assert.equal(catalog.count, builtinCount)
  assert.equal(catalog.luts.length, builtinCount)
  assert.equal(new Set(catalog.luts.map((look) => look.id)).size, builtinCount)
  assert.deepEqual(catalog.luts.slice(0, 5).map((look) => look.id), ['tymm-3', 'tymm-4', 'tymm-5', 'tymm-6', 'tymm-7'])
  for (const look of catalog.luts) {
    const response = await page.request.get(new globalThis.URL(`/${look.file}`, URL).toString(), { timeout: 15000 })
    assert.equal(response.status(), 200, `${look.file} is served`)
    const text = await response.text()
    const size = Number(text.match(/^LUT_3D_SIZE\s+(\d+)$/m)?.[1])
    assert.ok(size >= 2, `${look.file} declares a 3D size`)
    const values = text.split(/\r?\n/).filter((line) => {
      const trimmed = line.trim()
      return trimmed && !trimmed.startsWith('#') && !/^(TITLE|LUT_|DOMAIN_)/.test(trimmed)
    })
    assert.equal(values.length, size ** 3, `${look.file} has a complete RGB cube`)
  }
  console.log(`Validated all ${builtinCount} complete LUT assets`)

  const adjustmentEntry = page.getByTestId('left-tab-effects')
  assert.equal(await adjustmentEntry.getAttribute('aria-label'), 'LUT — Effects', 'the visible LUT label leads the accessible name')
  const lutRailLabel = page.getByTestId('left-tab-effects-lut-label')
  assert.equal(await lutRailLabel.innerText(), 'LUT', 'the side rail shows a persistent LUT badge')
  assert.ok(await lutRailLabel.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize) >= 9), 'the visible side-rail LUT badge is at least 9px, not an imperceptible tooltip-only label')
  await adjustmentEntry.click()
  const looksTab = page.getByTestId('section-tab-adjustment-looks')
  assert.match(await looksTab.innerText(), /^LUT looks/, 'the Effects panel advertises the LUT gallery')
  await looksTab.click()
  const showAllLooks = page.getByTestId('lut-show-all')
  assert.equal(await showAllLooks.innerText(), `Show all ${builtinCount} looks`, 'all catalog looks remain available on demand')
  const builtinTiles = page.locator('[data-testid^="lut-tile-"]')
  assert.equal(await builtinTiles.count(), 12, 'the default gallery stays compact while surfacing a dozen looks')
  assert.equal(await builtinTiles.first().getAttribute('data-testid'), 'lut-tile-tymm-3', 'the TYMM pack leads the default gallery')
  await showAllLooks.click()
  assert.equal(await showAllLooks.getAttribute('aria-expanded'), 'true', 'the expanded catalog state is accessible')
  assert.equal(await builtinTiles.count(), builtinCount, `all ${builtinCount} built-in looks appear when expanded`)
  const firstPreview = page.getByTestId('lut-preview-tymm-3')
  const tealPreview = page.getByTestId('lut-preview-teal-amber')
  await firstPreview.waitFor({ state: 'visible' })
  await tealPreview.waitFor({ state: 'visible' })
  assert.notEqual(await firstPreview.getAttribute('src'), await tealPreview.getAttribute('src'), 'each LUT thumbnail renders its own color transform')
  assert.equal(await firstPreview.evaluate((el) => getComputedStyle(el).objectFit), 'cover', 'sample imagery is cropped to fill the preview without stretching')
  await builtinTiles.first().scrollIntoViewIfNeeded()
  mkdirSync(screenshotDir, { recursive: true })
  await page.screenshot({ path: join(screenshotDir, 'omniframe-lut-gallery-live.png') })
  const lookDescription = page.getByTestId('lut-look-description')
  await builtinTiles.first().focus()
  assert.match(await lookDescription.innerText(), /^TYMM Lut 3 — TYMM pack Hald CLUT #3/, 'the shared description shows the first look description')
  const tealAmberTile = page.getByTestId('lut-tile-teal-amber')
  const tealDescId = await tealAmberTile.getAttribute('aria-describedby')
  assert.ok(tealDescId, 'each look wires its description for assistive technology')
  assert.match(await page.locator(`#${tealDescId}`).innerText(), /Cooler shadows and a restrained amber highlight split/, 'each look exposes its complete description to assistive technology')
  await tealAmberTile.focus()
  await page.waitForFunction(() => document.querySelector('[data-testid="lut-look-description"]')?.textContent?.includes('Teal / Amber'))
  assert.match(await lookDescription.innerText(), /Cooler shadows and a restrained amber highlight split/, 'keyboard focus updates the shared visible look description')
  console.log('LUT gallery and keyboard/focus descriptions rendered')

  // Clicking a look starts a temporary clip-scoped audition, not a new layer.
  await page.getByTestId('lut-tile-teal-amber').click()
  const audition = await page.evaluate((clipId) => {
    const state = window.__omniframe_store.getState()
    const clip = state.clips.find((item) => item.id === clipId)
    return {
      previewKind: state.visualPreview?.kind,
      previewClipId: state.visualPreview?.clipId,
      committedLuts: clip?.adjustment?.luts?.length || 0,
      clipCount: state.clips.length,
    }
  }, seeded.baseClipId)
  assert.deepEqual(audition, { previewKind: 'clip-lut', previewClipId: seeded.baseClipId, committedLuts: 0, clipCount: 3 })
  await page.getByTestId('visual-preview-actions').waitFor({ state: 'visible' })
  const settlePreview = () => page.evaluate(async () => {
    const lutEngine = await import('/src/lib/lutEngine.ts')
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await lutEngine.whenLutsLoaded()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await settlePreview()
  const previewDuringAudition = await samplePreviewPixels()
  assert.notDeepEqual(previewDuringAudition.footage, previewBeforeGrade.footage, 'the temporary LUT audition shows its grade on footage')
  assert.deepEqual(previewDuringAudition.upperTitle, previewBeforeGrade.upperTitle)
  assert.deepEqual(previewDuringAudition.lowerTitle, previewBeforeGrade.lowerTitle)
  await page.getByTestId('apply-visual-preview').click()
  const clipGrade = await page.evaluate((clipId) => {
    const clip = window.__omniframe_store.getState().clips.find((item) => item.id === clipId)
    return { name: clip?.adjustment?.luts?.[0]?.name, builtin: clip?.adjustment?.luts?.[0]?.builtin }
  }, seeded.baseClipId)
  assert.deepEqual(clipGrade, { name: 'Teal / Amber', builtin: 'teal-amber' })
  await settlePreview()
  const previewAfterGrade = await samplePreviewPixels()
  assert.deepEqual(previewAfterGrade, previewDuringAudition, 'applying the LUT retains the auditioned grade and title pixels')
  console.log('Clip-scoped LUT audition and committed grade match, with both titles untouched')

  // A quick layer first auditions as a virtual layer; Apply creates the clip.
  await page.getByTestId('section-tab-adjustment-layers').click()
  await page.getByTestId('effect-layer-blur').click()
  const layerAudition = await page.evaluate(() => {
    const state = window.__omniframe_store.getState()
    return {
      previewKind: state.visualPreview?.kind,
      anchorClipId: state.visualPreview?.anchorClipId,
      adjustmentClips: state.clips.filter((clip) => clip.kind === 'adjustment').length,
    }
  })
  assert.deepEqual(layerAudition, { previewKind: 'adjustment-layer', anchorClipId: seeded.baseClipId, adjustmentClips: 0 })
  await settlePreview()
  const previewWithBlur = await samplePreviewPixels()
  assert.notDeepEqual(previewWithBlur.footage, previewAfterGrade.footage, 'the temporary adjustment renders blur over footage')
  assert.deepEqual(previewWithBlur.upperTitle, previewAfterGrade.upperTitle, 'the temporary adjustment preserves the upper title')
  await page.getByTestId('apply-visual-preview').click()
  const layer = await page.evaluate(() => {
    const state = window.__omniframe_store.getState()
    return {
      clip: state.clips.find((clip) => clip.kind === 'adjustment'),
      trackOrder: state.tracks.map((track) => track.id),
    }
  })
  assert.ok(layer.clip, 'effect preset created an adjustment clip')
  assert.equal(layer.clip.kind, 'adjustment')
  assert.equal(layer.clip.effects.blur, 6)
  assert.equal(layer.clip.start, 0)
  assert.equal(layer.clip.duration, 5)
  assert.deepEqual(layer.trackOrder, [seeded.upperTrackId, layer.clip.trackId, seeded.baseTrackId, seeded.lowerTrackId], 'the adjustment sits between the upper title and the footage and lower title')
  await settlePreview()
  assert.deepEqual(await samplePreviewPixels(), previewWithBlur, 'applying the adjustment preserves the auditioned layer render')
  // Park at the end of the layer between auditions to keep software rendering light.
  await page.evaluate(() => {
    const state = window.__omniframe_store.getState()
    state.setPlayhead(state.duration)
  })
  console.log('Adjustment layer inserted in the correct track order')

  const effectTimelineClip = page.locator(`[data-testid="timeline-clip"][data-clip-id="${layer.clip.id}"]`)
  await effectTimelineClip.waitFor({ state: 'visible' })
  assert.match(await effectTimelineClip.getAttribute('class'), /border-2 border-violet-300/, 'selected adjustment has a distinct timeline border')
  await page.getByTestId('section-tab-adjustment-controls').click()
  await page.getByTestId('clip-effects-controls').waitFor({ state: 'visible' })

  // Upload two red-fastest .cube files and stack them on the selected layer.
  const cube = (title, invert = false) => {
    const rows = []
    for (const b of [0, 1]) for (const g of [0, 1]) for (const r of [0, 1]) {
      rows.push(invert ? `${1 - r} ${1 - g} ${1 - b}` : `${r}\t${g} ${b}`)
    }
    return `TITLE "${title}"\nLUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n${rows.join('\n')}\n`
  }
  await looksTab.click()
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByTestId('upload-lut-btn').click()
  await (await fileChooser).setFiles([
    { name: 'Test Identity.cube', mimeType: 'text/plain', buffer: Buffer.from(cube('Test Identity')) },
    { name: 'Test Invert.cube', mimeType: 'text/plain', buffer: Buffer.from(cube('Test Invert', true)) },
  ])
  await waitForState(() => window.__omniframe_store.getState().userLuts.length === 2)
  const importedOnly = await page.evaluate((layerId) => {
    const state = window.__omniframe_store.getState()
    const layer = state.clips.find((clip) => clip.id === layerId)
    return { uploads: state.userLuts.length, stack: layer?.adjustment?.luts?.map((lut) => lut.name) || [] }
  }, layer.clip.id)
  assert.equal(importedOnly.uploads, 2)
  assert.deepEqual(importedOnly.stack, [], 'uploading imports catalog entries without silently placing them')
  await page.getByTestId('lut-category-uploaded').click()
  // Preview and Apply each uploaded look in turn; both then stack on the layer.
  const uploadedNames = ['Test Identity', 'Test Invert']
  for (const name of uploadedNames) {
    await page.getByTitle(`Preview ${name}; Apply from the monitor to commit.`, { exact: true }).click()
    if (name === 'Test Identity') {
      await settlePreview()
      assert.deepEqual(await samplePreviewPixels(), previewWithBlur, 'a red-fastest identity cube preserves the footage and title channels')
    }
    await page.getByTestId('apply-visual-preview').click()
  }
  const stacks = await page.evaluate((layerId) => {
    const state = window.__omniframe_store.getState()
    const layer = state.clips.find((clip) => clip.id === layerId)
    return { uploads: state.userLuts.length, stack: layer?.adjustment?.luts?.map((lut) => lut.name) }
  }, layer.clip.id)
  assert.equal(stacks.uploads, 2)
  assert.deepEqual(stacks.stack, uploadedNames)
  const persistedUploads = await page.evaluate(() => JSON.parse(localStorage.getItem('omniframe.userLuts') || '[]').map((lut) => lut.name))
  assert.deepEqual(persistedUploads, uploadedNames, 'multiple uploaded looks persist in this browser')

  await page.getByTestId('section-tab-adjustment-layers').click()
  const layerCard = page.getByTestId(`placed-adjustment-${layer.clip.id}`)
  await layerCard.waitFor({ state: 'visible' })
  const identityLut = await page.evaluate((layerId) => window.__omniframe_store.getState().clips.find((clip) => clip.id === layerId)?.adjustment?.luts?.[0]?.id, layer.clip.id)
  const identityStrength = page.getByTestId(`lut-intensity-${identityLut}`)
  await identityStrength.press('Home')
  for (let step = 0; step < 7; step++) await identityStrength.press('ArrowRight')
  await waitForState(({ layerId, lutId }) => {
    const lut = window.__omniframe_store.getState().clips.find((clip) => clip.id === layerId)?.adjustment?.luts?.find((item) => item.id === lutId)
    return lut?.intensity === 0.35
  }, { layerId: layer.clip.id, lutId: identityLut })

  // Playhead zero includes footage and both titles in the preview.
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(0))
  await settlePreview()
  const previewWithLayer = await samplePreviewPixels()
  for (const sample of ['footage', 'lowerTitle']) {
    const expected = previewWithBlur[sample].slice(0, 3).map((channel) => 255 - channel)
    assert.ok(previewWithLayer[sample].slice(0, 3).every((channel, index) => Math.abs(channel - expected[index]) <= 1),
      `the uploaded LUT inverts ${sample} from ${previewWithBlur[sample]} to ${previewWithLayer[sample]}`)
  }
  assert.deepEqual(previewWithLayer.upperTitle, previewAfterGrade.upperTitle, 'the title above the adjustment remains ungraded')
  console.log('Uploaded LUT stack inverted lower-track footage and text while preserving the upper title')

  await page.getByTestId('section-tab-effect-mask').click()
  assert.equal(await page.getByRole('combobox', { name: 'New mask shape' }).inputValue(), 'ellipse')
  await page.getByTestId('add-effect-mask-btn').click()
  const maskControls = page.getByTestId('effect-mask-controls')
  await maskControls.getByRole('button', { name: '1. ellipse', exact: true }).waitFor({ state: 'visible' })
  const feather = maskControls.getByRole('slider', { name: 'Effect mask feather', exact: true })
  assert.equal(await feather.inputValue(), '24', 'the ellipse starts with a nonzero feather')
  await settlePreview()
  const previewWithMask = await samplePreviewPixels()
  assert.deepEqual(previewWithMask.maskOutside, previewAfterGrade.maskOutside, 'the mask protects footage outside its ellipse')
  assert.notDeepEqual(previewWithMask.maskOutside, previewWithLayer.maskOutside, 'the mask removes the full-frame effect outside its region')
  assert.notDeepEqual(previewWithMask.maskInside, previewAfterGrade.maskInside, 'the effect remains active inside the ellipse')
  assert.notDeepEqual(previewWithMask.maskEdge, previewAfterGrade.maskEdge, 'the feather blends in the grade at the ellipse boundary')
  assert.notDeepEqual(previewWithMask.maskEdge, previewWithLayer.maskEdge, 'the feather leaves some original color at the ellipse boundary')
  assert.deepEqual(previewWithMask.upperTitle, previewAfterGrade.upperTitle, 'the upper title remains untouched by masked grading')
  await feather.press('Home')
  await maskControls.getByRole('checkbox', { name: 'Outside' }).check()
  await settlePreview()
  const previewWithInvertedMask = await samplePreviewPixels()
  assert.deepEqual(previewWithInvertedMask.maskInside, previewAfterGrade.maskInside, 'inversion protects the ellipse center')
  assert.deepEqual(previewWithInvertedMask.maskOutside, previewWithLayer.maskOutside, 'inversion grades footage outside the ellipse')
  assert.deepEqual(previewWithInvertedMask.lowerTitle, previewWithLayer.lowerTitle, 'inversion restores grading to the lower title outside the ellipse')
  assert.deepEqual(previewWithInvertedMask.upperTitle, previewAfterGrade.upperTitle, 'inversion preserves the upper title')

  // Blank track click hides the selection treatment; clicking a listed placed
  // layer restores its highlight and inspector controls.
  const layerLane = page.locator(`[data-testid="track-lane-${layer.clip.trackId}"]`)
  const laneBox = await layerLane.boundingBox()
  assert.ok(laneBox && laneBox.width > 1)
  await layerLane.click({ position: { x: Math.max(1, laneBox.width - 5), y: Math.max(1, laneBox.height / 2) } })
  await waitForState(() => window.__omniframe_store.getState().selectedClipId === null)
  assert.doesNotMatch(await effectTimelineClip.getAttribute('class'), /border-2 border-violet-300/, 'blank track click hides the selected border')
  await page.getByTestId(`placed-adjustment-${layer.clip.id}`).getByRole('button').first().click()
  await waitForState((id) => window.__omniframe_store.getState().selectedClipId === id, layer.clip.id)
  assert.match(await effectTimelineClip.getAttribute('class'), /border-2 border-violet-300/, 'selecting the placed layer restores its border')
  await page.getByTestId('section-tab-clip').click()
  await page.getByTestId('adjustment-layer-scope-note').waitFor({ state: 'visible' })
  const savedProject = await page.evaluateHandle(async () => {
    const state = window.__omniframe_store.getState()
    state.setPlayhead(0)
    return new File([await state.saveOmniProject('LUT order round-trip')], 'lut-order.omni')
  })
  await page.getByTestId('delete-adjustment-layer-btn').click()
  await waitForState((id) => !window.__omniframe_store.getState().clips.some((clip) => clip.id === id), layer.clip.id)
  await settlePreview()
  assert.deepEqual(await samplePreviewPixels(), previewAfterGrade, 'deleting the layer restores its input pixels')
  await page.evaluate((file) => window.__omniframe_store.getState().loadOmniProject(file), savedProject)
  await savedProject.dispose()
  await waitForState(({ point, expected }) => {
    const context = document.querySelector('#of-canvas')?.getContext('2d')
    return context?.getImageData(...point, 1, 1).data.join(',') === expected.join(',')
  }, { point: samplePoints.maskOutside, expected: previewWithInvertedMask.maskOutside })
  assert.deepEqual(await samplePreviewPixels(), previewWithInvertedMask, 'reopening .omni preserves pixels from both old embedded and new imported LUTs')
  await page.getByTestId('export-options-toggle').click()
  const pendingPng = page.waitForEvent('download')
  await page.getByTestId('subset-export-png-option').click()
  const pngDownload = await pendingPng
  const png = PNG.sync.read(readFileSync(await pngDownload.path()))
  for (const [name, [x, y]] of Object.entries(samplePoints)) {
    const offset = (y * png.width + x) * 4
    assert.deepEqual(Array.from(png.data.subarray(offset, offset + 4)), previewWithInvertedMask[name], `exported PNG preserves ${name}`)
  }

  assert.deepEqual(runtimeErrors, [], `No browser errors: ${runtimeErrors.join('\n')}`)
  console.log(`PASS: all ${builtinCount} bundled cubes are complete and served`)
  console.log('PASS: clip-scoped LUT and ordered adjustment layer preserve the upper title')
  console.log('PASS: two uploaded LUTs stack, expose strength controls, and persist in local storage')
  console.log('PASS: ellipse masks feather/invert the adjustment region without touching upper text')
  console.log('PASS: selection border toggles, placed layers reselect, and inspector deletes the layer')
  console.log('PASS: .omni round-trip and exported PNG preserve the legacy and imported LUT render')
} finally {
  await browser.close()
}
