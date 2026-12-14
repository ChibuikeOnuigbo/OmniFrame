import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import chrome, { inflate } from '@sparticuz/chromium'
import { chromium } from 'playwright'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [
  join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH,
].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded' })
  await page.getByTestId('studio-scene').waitFor({ state: 'visible', timeout: 60000 })

  const fixture = await page.evaluate(() => {
    const store = window.__omniframe_store
    store.setState({
      assets: [], clips: [], tracks: [], sequences: [], rigs: [], activeSequenceId: 'main',
      selectedClipId: null, selectedClipIds: [], playhead: 0, leftTab: 'media', leftOpen: true,
    })
    const st = store.getState()
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 32
    const url = canvas.toDataURL()
    for (const [id, name] of [
      ['repeated', 'Repeated image'], ['hidden', 'Hidden image'], ['glyph', 'Glyph plate'],
      ['elsewhere', 'Other timeline image'], ['rig', 'Rig part image'], ['unused', 'Unused image'],
    ]) {
      st.addAsset({ id, name, kind: 'image', url, duration: 2, width: 32, height: 32, size: 100 })
    }
    const trackId = st.ensureTrack('video')
    const addClip = (assetId, start) => {
      st.addClipToTrack(trackId, assetId, start)
      return store.getState().selectedClipId
    }
    const direct = addClip('repeated', 2)
    const hidden = addClip('hidden', 8)
    st.setClipProp(hidden, { hidden: true })
    const nested = addClip('repeated', 50)
    const inner = st.createCompoundClip([nested], 'Inner compound')
    const outer = st.createCompoundClip([inner], 'Outer compound')
    st.setPlayhead(15)
    st.addTextTitleClip('Matte')
    const text = store.getState().clips.find((clip) => clip.id === store.getState().selectedClipId)
    st.setClipProp(text.id, { textStyle: { ...text.textStyle, insideVideo: 'Glyph plate' } })

    const state = store.getState()
    // A stale snapshot of the active timeline and a real inactive timeline.
    const other = { ...state.clips.find((clip) => clip.id === direct), id: 'other-clip' }
    store.setState({
      sequences: [
        ...state.sequences,
        { id: 'main', name: 'Old main snapshot', duration: 4, tracks: state.tracks, clips: [{ ...other, assetId: 'unused' }] },
        { id: 'other', name: 'Other timeline', duration: 4, tracks: state.tracks, clips: [{ ...other, assetId: 'elsewhere' }] },
      ],
      rigs: [{ id: 'stage-rig', name: 'Stage rig', parts: [{ id: 'part', sourceAssetId: 'rig' }] }],
    })
    st.setZoom(80)
    st.setPlayhead(0)
    st.selectClip(null)
    return { direct, hidden, nested, inner, outer, text: text.id, innerSequence: state.clips.find((clip) => clip.id === outer).sourceSequenceId }
  })

  const filter = page.getByRole('combobox', { name: 'Filter media by usage' })
  const type = page.getByRole('combobox', { name: 'Filter media by type' })
  const asset = (id) => page.locator(`[data-testid="media-asset"][data-asset-id="${id}"]`)
  const listed = () => page.getByTestId('media-asset').evaluateAll((nodes) => nodes.map((node) => node.dataset.assetId))
  assert.equal((await filter.boundingBox()).y, (await page.getByTestId('media-search').boundingBox()).y)
  await filter.selectOption('used')
  assert.deepEqual(await listed(), ['repeated', 'hidden', 'glyph', 'elsewhere', 'rig'])
  assert.equal(await asset('elsewhere').getByTestId('media-jump-to-timeline').count(), 0)
  assert.equal(await asset('rig').getByTestId('media-jump-to-timeline').count(), 0)

  await filter.selectOption('unused')
  assert.deepEqual(await listed(), ['unused'])
  const added = asset('unused')
  await added.hover()
  await added.getByTestId('add-to-timeline-btn').click()
  assert.deepEqual(await listed(), [], 'adding media immediately updates the filter')
  await page.evaluate(() => window.__omniframe_store.getState().undo())
  assert.deepEqual(await listed(), ['unused'], 'undo restores unused status')
  await type.selectOption('audio')
  assert.deepEqual(await listed(), [])
  await type.selectOption('image')
  await filter.selectOption('used')
  await page.getByTestId('media-search').fill('glyph')
  assert.deepEqual(await listed(), ['glyph'])
  await page.getByTestId('media-search').fill('')

  const jump = async (id, clipId, time) => {
    await asset(id).getByTestId('media-jump-to-timeline').focus()
    await page.keyboard.press('Enter')
    const navigation = await page.evaluate(() => {
      const st = window.__omniframe_store.getState()
      return { clipId: st.selectedClipId, time: st.playhead, monitor: st.monitorMode }
    })
    assert.deepEqual(navigation, { clipId, time, monitor: 'program' }, `jump to ${id}`)
  }
  await jump('repeated', fixture.direct, 2)
  await jump('repeated', fixture.outer, 50)
  await page.waitForFunction((id) => {
    const clip = document.querySelector(`[data-testid="timeline-clip"][data-clip-id="${id}"]`)
    const scroll = clip.closest('[aria-label="Timeline tracks, scrollable"]')
    const start = clip.getBoundingClientRect().left
    const bounds = scroll.getBoundingClientRect()
    const ruler = scroll.querySelector('[data-testid="timeline-ruler"]')
    return scroll.scrollLeft > 0 && start >= ruler.getBoundingClientRect().left + scroll.scrollLeft &&
      start < bounds.left + scroll.clientWidth
  }, fixture.outer)
  await jump('repeated', fixture.direct, 2)
  await jump('hidden', fixture.hidden, 8)
  await jump('glyph', fixture.text, 15)

  await page.evaluate((id) => window.__omniframe_store.getState().openSequence(id), fixture.innerSequence)
  await jump('repeated', fixture.inner, 0)
  await page.setViewportSize({ width: 390, height: 700 })
  const panel = page.getByTestId('left-panel')
  if (await panel.getAttribute('data-open') !== 'true') await page.getByTestId('left-tab-media').click()
  await filter.waitFor()
  const box = await filter.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'usage filter fits the phone drawer')
  assert.deepEqual(errors, [])
  console.log('PASS usage filters, cross-sequence and indirect references, hidden clips, undo, chronological timeline jumps and phone drawer bounds')
} finally {
  await browser.close()
}
