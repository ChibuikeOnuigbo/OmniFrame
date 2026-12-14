/** Live editor extraction, shared preview compositor and undo. No output files. */
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(path.resolve(import.meta.dirname, '../node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [path.join(os.tmpdir(), 'al2023/lib'), os.tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.goto(process.env.URL || 'http://localhost:5173/#studio', { waitUntil: 'networkidle' })
  await page.evaluate(async () => {
    const { PreviewEngine } = await import('/src/lib/playback.ts')
    const store = window.__omniframe_store, read = store.getState
    const check = (ok, message) => { if (!ok) throw new Error(message) }
    const image = document.createElement('canvas')
    image.width = 320
    image.height = 180
    const ctx = image.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 320, 180)
    ctx.fillStyle = '#000'
    ctx.fillRect(62, 46, 36, 20)
    const asset = { id: 'asset', name: 'Test.png', kind: 'image', url: image.toDataURL(), width: 320, height: 180, size: 500, duration: 5 }
    const canvas = document.createElement('canvas')
    const engine = new PreviewEngine(canvas, 320, 180, { sampling: true })
    // Check every pixel, including the edges of the filled source rectangle.
    async function verify(label, lefts, top = 46, clips = read().clips) {
      for (let i = 0; i < 120; i++) {
        engine.renderFrame(2, { ...read(), clips })
        if (engine.sampleVisualsReady()) break
        await new Promise(requestAnimationFrame)
      }
      check(engine.sampleVisualsReady(), label + ' decode timed out')
      const pixels = canvas.getContext('2d').getImageData(0, 0, 320, 180).data
      for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
        const expected = y >= top && y < top + 20 && lefts.some(l => x >= l && x < l + 36) ? 0 : 255
        const i = (y * 320 + x) * 4
        if (pixels[i] !== expected || pixels[i + 1] !== expected || pixels[i + 2] !== expected) {
          throw new Error(`${label} at (${x},${y}): expected ${expected}, got ${pixels.slice(i, i + 4)}`)
        }
      }
    }
    try {
      read().newProject()
      store.setState({ sequenceSettings: { ...read().sequenceSettings, width: 640, height: 360 }, sequenceBackground: '#ffffff' })
      read().addAsset(asset)
      const trackId = read().createTrack('video')
      read().addClipToTrack(trackId, asset.id, 1)
      const sourceId = read().selectedClipId
      const clip = id => read().clips.find(c => c.id === id)
      const prior = { enabled: false, shape: 'ellipse', centerX: .5, centerY: .5, width: .7, height: .7, rotation: 0, opacity: 1, feather: 4, expansion: 0, inverted: false }
      read().setClipProp(sourceId, { duration: 2, mask: prior })
      await verify('original', [62])
      const baseline = read().past.length
      const selected = await read().omniTransparentSelect({ rect: [40, 30, 120, 90] })
      check(selected.pixels === 720 && String(selected.bbox) === '62,46,97,65', 'matte bounds')
      const cut = read().omniExtractCutout()
      check(read().tracks[0].id === cut.trackId && read().tracks[1].id === trackId, 'cutout track above source')
      check(read().past.length === baseline + 1 && !read().omniSelection && !read().omniExtractCutout(), 'single-step atomic extraction')
      check(read().clips.every(c => c.start === 1 && c.duration === 2), 'source timing changed')
      await verify('cutout only', [62], 46, [clip(cut.clipId)])
      await verify('initial composite', [62])
      read().undo()
      check(read().tracks.length === 1 && read().clips.length === 1 && !clip(sourceId).omniHole, 'undo extraction')
      read().redo()
      read().selectClip(cut.clipId)
      await verify('redo extraction', [62], 46, [clip(cut.clipId)])
      const t = clip(cut.clipId).transform
      read().setClipProp(cut.clipId, { transform: { ...t, x: t.x + 480 } })
      await verify('move', [62, 182])
      read().omniSetPatchUnder(true)
      read().omniSetPatchUnder(true)
      const { patch, mask } = clip(sourceId)
      check(read().past.length === baseline + 2, 'duplicate history entry')
      check(patch.x0 === 124 && patch.y0 === 92 && patch.x1 === 196 && patch.y1 === 132 && mask.width === 36 / 320, 'sequence coordinates')
      await verify('patch on', [182])
      read().undo()
      await verify('undo patch', [62, 182])
      read().redo()
      await verify('redo patch', [182])
      const { buildOmniProjectBundle, parseOmniProjectBundle } = await import('/src/lib/omniProject.ts')
      const { assets, clips, tracks } = read()
      const bundle = await buildOmniProjectBundle({ assets, clips, tracks, transitions: [] }, 'Cutout')
      const restored = await parseOmniProjectBundle(new File([bundle], 'cutout.omni'))
      const saved = restored.state.clips.find(c => c.id === sourceId)
      check(saved.omniCutoutId === cut.clipId && saved.omniBeforePatch.mask.shape === prior.shape &&
        saved.patch.x0 === patch.x0 && saved.mask.inverted, 'patch or previous mask lost on round trip')
      read().omniSetPatchUnder(false)
      check(JSON.stringify(clip(sourceId).mask) === JSON.stringify(prior), 'pre-existing mask lost')
      await verify('patch off', [62, 182])
      read().selectClip(sourceId)
      read().setClipProp(sourceId, { transform: { ...clip(sourceId).transform, x: 40, y: -20 } })
      await read().omniSelectMainElement()
      const translated = read().omniExtractCutout()
      await verify('translated source', [72], 41, [clip(translated.clipId)])
      const before = read().past.length
      await read().omniTransparentSelect()
      read().selectClip(sourceId)
      check(!read().omniExtractCutout() && read().past.length === before, 'stale selection committed')
      await read().omniTransparentSelect()
      store.setState({ assets: [{ ...asset, url: 'data:,' }] })
      check(!read().omniExtractCutout() && read().past.length === before, 'replaced media committed')
      store.setState({ assets: [asset] })
      const superseded = read().omniTransparentSelect().catch(error => error.name)
      const latest = await read().omniTransparentSelect({ rect: [0, 0, 2, 2] })
      check(await superseded === 'AbortError' && latest.pixels === 0 && !read().omniExtractCutout(), 'superseded selection committed')
      const pending = read().omniTransparentSelect()
      read().newProject()
      await pending.catch(() => {})
      check(!read().omniSelection && !read().omniExtractCutout() && !read().clips.length, 'late selection crossed project reset')
    } finally {
      engine.dispose()
    }
  })
  console.log('PASS live cutout pixels, track ordering, patch, mask restoration, history and stale selection')
} finally {
  await browser.close()
}
