import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [join(tmpdir(), 'al2023/lib'), tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  const id = name => page.getByTestId(name)
  const check = name => page.getByRole('checkbox', { name, exact: true })
  const apply = count => page.getByRole('button', { name: 'Apply to ' + count + ' clip', exact: count === 1 })
  const select = ids => page.evaluate(ids => window.__omniframe_store.getState().selectClips(ids), ids)
  const read = () => page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    return { clips: s.clips, history: s.past.length }
  })
  const pixel = (red, green, blue) => page.waitForFunction(rgb => {
    const canvas = document.querySelector('#of-canvas')
    if (!canvas?.width) return false
    const color = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
    return rgb.every((value, i) => Math.abs(value - color[i]) < 3)
  }, [red, green, blue])
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded' })
  await id('studio-scene').waitFor({ timeout: 60000 })
  const [source, one, two, locked] = await page.evaluate(async () => {
    const store = window.__omniframe_store
    store.getState().newProject()
    const s = store.getState()
    s.setPreviewQuality('low')
    const image = document.createElement('canvas')
    image.width = 640
    image.height = 360
    const ctx = image.getContext('2d')
    ctx.fillStyle = '#ef2010'
    ctx.fillRect(0, 0, 640, 360)
    const file = new File([await new Promise(resolve => image.toBlob(resolve))], 'Cherry.png', { type: 'image/png' })
    await s.importFiles([file])
    const asset = store.getState().assets.find(a => a.name === file.name)
    const row = s.createTrack('video')
    const safe = s.createTrack('video')
    const ids = []
    for (const [start, duration] of [[0, 4], [4, 2], [6, 3], [9, 1]]) {
      s.addClipToTrack(start === 9 ? safe : row, asset.id, start)
      const clip = store.getState().clips.at(-1)
      ids.push(clip.id)
      s.setClipProp(clip.id, { duration, name: start === 0 ? 'Cherry • Master' : 'Shot ' + ids.length })
    }
    const first = store.getState().clips[0]
    s.setClipProp(first.id, {
      transform: { ...first.transform, x: 80 },
      effects: { invert: 1 }, effectSourceOffset: 2, effectKeys: { invert: [{ t: 2, v: 1 }, { t: 6, v: 0 }] },
    })
    s.setClipKeyframe(first.id, 'position_x', 0, 80, 'linear')
    s.setClipKeyframe(first.id, 'position_x', 4, 0, 'linear')
    store.setState(prev => ({ tracks: prev.tracks.map(t => t.id === safe ? { ...t, locked: true } : t) }))
    s.setPlayhead(4)
    if (store.getState().monitorMode !== 'program' || store.getState().selectedClipIds[0] !== ids[3]) throw Error('Adding media left the previous source or selection active')
    s.selectClip(ids[0])
    return ids
  })
  await pixel(239, 32, 16)
  await page.keyboard.press('Control+c')
  await select([one, two, locked])
  const before = await read()
  const timelineClip = clipId => page.locator('[data-testid="timeline-clip"][data-clip-id="' + clipId + '"]')
  await timelineClip(one).click({ button: 'right' })
  await id('ctx-cmd-pasteAttributes').click()
  await id('paste-attributes').waitFor()
  assert(await check('Clip effects').isChecked())
  assert(!(await check('Transform & opacity').isChecked()))
  assert(await check('Scale timing to fit each clip').isChecked())
  assert(await apply(2).isEnabled())
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'paste-attributes.png') })
  await page.keyboard.press('Escape')
  assert.deepEqual(await read(), before)
  await page.keyboard.press('Control+Alt+v')
  await apply(2).click()
  const after = await read()
  assert.equal(after.history, before.history + 1)
  assert.deepEqual(after.clips[0], before.clips[0])
  assert.deepEqual(after.clips[3], before.clips[3])
  for (const i of [1, 2]) {
    const { effects, effectKeys, effectSourceOffset, ...untouched } = after.clips[i]
    assert.deepEqual(untouched, before.clips[i])
    assert.equal(effects.invert, 1)
    assert.equal(effectKeys.invert[1].t, 2 + untouched.duration)
    assert.equal(effectSourceOffset, 2)
  }
  await pixel(16, 223, 239)
  await page.keyboard.press('Control+z')
  assert.deepEqual(await read(), before)
  await pixel(239, 32, 16)
  await page.keyboard.press('Control+Shift+z')
  assert.deepEqual(await read(), after)
  await pixel(16, 223, 239)
  await page.evaluate(async () => {
    const s = window.__omniframe_store.getState()
    const file = new File([await s.saveOmniProject('Color test')], 'color.omni')
    await s.loadOmniProject(file)
    s.setPlayhead(4)
    s.setMonitorMode('program')
  })
  await pixel(16, 223, 239)
  await select([one])
  await page.keyboard.press('Control+Alt+v')
  assert.equal(await id('paste-attributes').count(), 0, 'a new project releases the old clipboard')
  await id('export-options-toggle').click()
  const download = page.waitForEvent('download')
  await id('subset-export-png-option').click()
  const png = PNG.sync.read(readFileSync(await (await download).path()))
  const offset = (Math.floor(png.height / 2) * png.width + Math.floor(png.width / 2)) * 4
  assert.deepEqual([...png.data.subarray(offset, offset + 4)], [16, 223, 239, 255])
  console.log('PASS right-click paste, shortcut, cancel, multiple durations, locks, undo, redo, .omni, preview and PNG pixels')

  const titles = await page.evaluate(async () => {
    const store = window.__omniframe_store
    const s = store.getState()
    s.newProject()
    const cues = '1\n00:00:00,000 --> 00:00:01,000\nSource\n\n2\n00:00:10,100 --> 00:00:10,200\nDestination\n\n3\n00:00:11,000 --> 00:00:12,400\nLast caption'
    await s.importSubtitleFile(new File([cues], 'test.srt'))
    const [one, two] = store.getState().clips
    s.setClipProp(one.id, { textStyle: { ...one.textStyle, fontSize: 66, bold: true, color: '#1188aa' } })
    s.setClipProp(two.id, { textStyle: { ...two.textStyle, charRanges: [{ start: 0, end: 1, style: { italic: true } }] } })
    return { ids: [one.id, two.id], duration: store.getState().duration }
  })
  assert(titles.duration >= 10.2)
  await page.setViewportSize({ width: 320, height: 640 })
  await select([titles.ids[0]])
  await page.keyboard.press('Control+c')
  await select([titles.ids[1]])
  await page.keyboard.press('Control+Alt+v')
  await id('paste-attributes').waitFor()
  assert(await check('Text style').isChecked())
  assert(await id('paste-attributes').evaluate(el => el.scrollWidth === el.clientWidth && el.getBoundingClientRect().right <= innerWidth))
  assert(await apply(1).isEnabled())
  await check('All text on this track').check()
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'style-captions.png') })
  await apply(2).click()
  const last = (await read()).clips[2]
  assert.equal(last.textStyle.text, 'Last caption')
  assert.equal(last.textStyle.fontSize, 66)
  assert.equal(last.duration, 12.4 - 11)
  const styled = (await read()).clips[1]
  assert.equal(styled.textStyle.text, 'Destination')
  assert.equal(styled.textStyle.fontSize, 66)
  assert.equal(styled.textStyle.charRanges[0].style.italic, true)
  await page.keyboard.press('Control+d')
  assert.deepEqual((await read()).clips[3].textStyle, styled.textStyle)
  assert.deepEqual(errors, [])
  console.log('PASS caption formatting, preserved words and character styles, title duplication and 320px layout')
} finally {
  await browser.close()
}
