// URL=http://127.0.0.1:5173/#studio node qa/shot-detection-e2e.mjs
// Optional: supply four local continuous takes of at least two seconds each.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'
import ffmpeg from '@ffmpeg-installer/ffmpeg'

// --measure reports misses and extra detections for arbitrary footage.
const measure = process.argv[2] === '--measure'
const sources = process.argv.slice(measure ? 3 : 2)
assert.ok((!measure && !sources.length) || sources.length === 4)
const inputs = sources.length ? sources.flatMap(file => ['-t', '2', '-i', file])
  : ['testsrc2', 'color=c=navy', 'smptebars', 'testsrc'].flatMap(src =>
    ['-f', 'lavfi', '-i', src + (src.includes('=') ? ':' : '=') + 's=320x180:r=30:d=2'])
const normalize = [0, 1, 2, 3].map(i =>
  `[${i}:v]fps=30,scale=320:180,setsar=1,format=yuv420p,trim=end_frame=60,setpts=PTS-STARTPTS[v${i}];`).join('')
const directory = mkdtempSync(join(tmpdir(), 'omni-cuts-'))
const movie = join(directory, 'montage.webm')
execFileSync(ffmpeg.path, ['-loglevel', 'error', ...inputs, '-filter_complex',
  normalize + '[v0][v1][v2][v3]concat=n=4:v=1:a=0', '-threads', '2', '-g', '30',
  '-c:v', 'libvpx', '-deadline', 'realtime', '-b:v', '600k', movie])
const buf = readFileSync(movie)
unlinkSync(movie)
rmdirSync(directory)

await inflate(join(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = `${tmpdir()}/al2023/lib:${tmpdir()}:${process.env.LD_LIBRARY_PATH || ''}`
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = [], weights = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => { if (req.url().includes('omni-cuts-v1.onnx')) weights.push(req.url()) })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.waitForFunction(() => window.__omniframe_store && document.getElementById('of-canvas'), null, { timeout: 90000 })
  await page.evaluate(encoded => {
    const store = window.__omniframe_store
    store.setState({ clips: [], tracks: [], assets: [], markers: [], selectedClipId: null, playhead: 0 })
    const s = store.getState()
    const file = new File([Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0))], 'Montage.webm', { type: 'video/webm' })
    s.addAsset({ id: 'montage', kind: 'video', url: URL.createObjectURL(file), name: file.name,
      size: file.size, duration: 8, width: 320, height: 180 })
    s.addClipToTrack(s.ensureTrack('video'), 'montage', 0)
    s.setClipProp(store.getState().clips[0].id, { start: 3, inPoint: .4, duration: 7.2 })
    s.addMarker({ label: 'Original', time: 1, color: 'blue' })
    s.addMarker({ label: 'Manual', time: 4.6, color: 'blue' })
    s.selectClip(null)
    s.setLeftTab('storyboard')
  }, buf.toString('base64'))
  await page.locator('[data-testid^="storyboard-card-"] > button').first().click()
  await page.evaluate(() => window.__omniframe_store.getState().setPlayhead(5))
  assert.match(await page.getByTestId('storyboard-summary').innerText(), /0:10\.2 total/)
  const button = page.getByTestId('storyboard-mark-cuts')
  const status = page.getByTestId('storyboard-cut-status')
  const snapshot = () => page.evaluate(() => {
    const { markers, playhead, past } = window.__omniframe_store.getState()
    return { markers, playhead, steps: past.length }
  })
  const scan = async () => {
    await button.click()
    await page.getByRole('button', { name: 'Mark hard cuts' }).waitFor({ timeout: 125000 })
    console.log(await status.innerText())
  }
  const before = await snapshot()
  await button.evaluate(async node => {
    node.click()
    await Promise.resolve()
    if (!node.innerText.includes('Cancel')) throw Error('No cancellation action')
    node.click()
  })
  await page.getByText('Scan canceled.').waitFor()
  assert.deepEqual(await snapshot(), before)
  assert.equal(weights.length, 0)
  await scan()
  const after = await snapshot()
  console.log('Timeline times', after.markers.map(m => m.time))
  assert.equal(weights.length, 1)
  assert.equal(after.playhead, 5)
  assert.deepEqual(after.markers.find(m => m.label === 'Manual'), before.markers.find(m => m.label === 'Manual'))
  const expected = [4.6, 6.6, 8.6]
  const detected = after.markers.filter(m => m.label === 'Hard cut')
  const missed = expected.filter(time => !detected.some(m => Math.abs(m.time - time) <= 1 / 30 + 1e-6))
  const extras = detected.length - expected.length + missed.length
  console.log('Within one frame', { missed, extras })
  assert.equal(after.steps, before.steps + (detected.length ? 1 : 0))
  if (!measure) {
    assert.deepEqual(missed, [])
    assert.equal(extras, 0)
  }
  if (process.env.CUT_SCREENSHOT) await page.mouse.move(890, 410)
  if (process.env.CUT_SCREENSHOT) await page.getByTestId('storyboard-panel').screenshot({ path: process.env.CUT_SCREENSHOT })
  await scan()
  assert.deepEqual(await snapshot(), after, 'idempotent rescan')
  if (detected.length) await page.evaluate(() => window.__omniframe_store.getState().undo())
  assert.deepEqual((await snapshot()).markers, before.markers)
  await page.evaluate(async hasCuts => {
    const s = window.__omniframe_store.getState()
    if (hasCuts) s.redo()
    const bundle = await s.saveOmniProject('Montage')
    await s.loadOmniProject(new File([bundle], 'montage.omni'))
  }, detected.length > 0)
  assert.deepEqual((await snapshot()).markers, after.markers)
  assert.deepEqual(errors, [])
  console.log(detected.length ? 'PASS local ONNX, trims, playhead, one undo, rescan, redo and .omni round trip' : 'PASS no markers, history unchanged')
} finally {
  await browser.close()
}
