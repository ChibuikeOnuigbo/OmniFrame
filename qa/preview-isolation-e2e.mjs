// Check the paused program canvas on a simulated four-thread browser.
// Set CPU_RATE=4 for a slower renderer main thread (not a device benchmark).
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import chrome from '@sparticuz/chromium'

const browser = await chromium.launch({
  executablePath: await chrome.executablePath(),
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = [], demo = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (/assets\/(room|death_note)\//.test(request.url())) demo.push(request.url())
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
  const rate = Number(process.env.CPU_RATE || 1)
  if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/#studio', { waitUntil: 'networkidle', timeout: 90000 })
  const preferences = async () => page.evaluate(async () => {
    const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
    return [window.__omniframe_store.getState().previewQuality, usePerformanceSettings.getState().previewFps]
  })
  assert.deepEqual(await preferences(), ['medium', 30])
  assert.deepEqual(demo, [], 'an empty project should not fetch demo plates')

  const result = await page.evaluate(async () => {
    const { isPreviewFrameReady } = await import('/src/lib/playback.ts')
    const { usePerformanceSettings } = await import('/src/lib/performanceSettings.ts')
    const state = () => window.__omniframe_store.getState()
    state().newProject()
    state().setCustomSequenceDimensions(320, 180)
    state().setPreviewQuality('full')
    usePerformanceSettings.getState().setPreviewFps(60)
    state().setMonitorMode('program')
    state().setSequenceBackground('#101010')
    const source = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
    const x = source.getContext('2d')
    x.fillStyle = '#d43c5c'
    x.fillRect(0, 0, 320, 180)
    x.fillStyle = '#22ccff'
    x.fillRect(45, 25, 88, 65)
    state().addAsset({ id: 'source', name: 'Plate', kind: 'image', width: 320, height: 180,
      duration: 5, url: source.toDataURL(), size: 1024 })
    state().addClipToTrack(state().ensureTrack('video'), 'source', 0)
    state().setPlayhead(.8)
    const id = state().selectedClipId
    async function sample(label, patch) {
      if (patch) state().setClipProp(id, patch)
      const deadline = performance.now() + 10000
      while (performance.now() < deadline) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        const canvas = document.getElementById('of-canvas')
        if (!canvas || !isPreviewFrameReady(canvas)) continue
        const bytes = canvas.getContext('2d').getImageData(0, 0, 320, 180).data
        const rgb = (x, y) => Array.from(bytes.subarray(4 * (y * 320 + x), 4 * (y * 320 + x) + 3))
        let hash = 0
        for (const b of bytes) hash = Math.imul(hash, 31) + b | 0
        return { center: rgb(160, 90), patch: rgb(90, 60), corner: rgb(5, 5), hash }
      }
      throw Error('No committed canvas for ' + label)
    }
    const mask = { enabled: true, shape: 'ellipse', centerX: .5, centerY: .5, width: .6,
      height: .6, feather: 0, opacity: 1, inverted: false }
    // Saved clip data uses OmniFrame's internal blue-fastest representation.
    const lut = { id: 'invert', name: 'Invert', enabled: true, intensity: 1,
      cubeText: 'LUT_3D_SIZE 2\n1 1 1\n1 1 0\n1 0 1\n1 0 0\n0 1 1\n0 1 0\n0 0 1\n0 0 0' }
    const bare = await sample('source')
    const masked = await sample('mask', { mask })
    const single = await sample('LUT', { mask: undefined, adjustment: { luts: [lut] } })
    const double = await sample('LUT stack', { adjustment: { luts: [lut, { ...lut, id: 'second' }] } })
    const effects = { ngFamily: 'digital-slice', ngIntensity: 1, ngSliceAmp: 100 }
    const sliced = await sample('Glitch NG', { adjustment: undefined, effects })
    state().setClipProp(id, { effects: undefined })
    const parent = state().createCompoundClip([id])
    state().setClipProp(parent, { effects })
    const compound = await sample('compound NG')
    state().setClipProp(parent, { effects: undefined })
    const child = state().sequences.find(s => s.compoundClipId === parent)
    window.__omniframe_store.setState({ sequences: state().sequences.map(seq => seq !== child ? seq
      : { ...seq, clips: [{ ...child.clips[0], mask }] }) })
    const nestedMask = await sample('child mask')
    return { bare, masked, single, double, sliced, compound, nestedMask }
  })
  const { bare, masked, single, double, sliced, compound, nestedMask } = result
  assert.deepEqual(bare.center, [212, 60, 92])
  assert.deepEqual(bare.patch, [34, 204, 255])
  assert.deepEqual(masked.center, bare.center)
  assert.deepEqual(masked.corner, [16, 16, 16])
  assert.deepEqual(single.center, [43, 195, 163])
  assert.deepEqual(single.patch, [221, 51, 0])
  assert.deepEqual(double, bare)
  assert.notEqual(sliced.hash, bare.hash)
  assert.deepEqual(compound, sliced)
  assert.deepEqual(nestedMask, masked)
  await page.reload({ waitUntil: 'networkidle', timeout: 90000 })
  assert.deepEqual(await preferences(), ['full', 60], 'explicit preferences survive a new session')
  assert.deepEqual(errors, [])
  console.log('PASS four-thread startup, no demo downloads, saved overrides, mask, LUT, Glitch NG and compound pixels', { rate })
} finally {
  await browser.close()
}
