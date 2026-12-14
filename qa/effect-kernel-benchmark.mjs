// Start Vite, then run node qa/effect-kernel-benchmark.mjs [--all|--large] > /tmp/effects.csv
// The default covers each distinct set of parameter names and generated family at 320x180.
// --large repeats those at 960x540 plus probes for off-frame motion and red keying.
// --all times one 48x27 frame per registered ID, including saved directional aliases.
// This isolates the browser kernels from timeline, media decoding and UI work.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
import chrome from '@sparticuz/chromium'

const all = process.argv.includes('--all')
const large = process.argv.includes('--large')
assert(!(all && large), 'Choose one of --all or --large')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  // Load the real Vite modules on a blank same-origin document, avoiding editor
  // timers. Cross-origin isolation enables higher resolution timing in Chromium.
  await page.route('**/kernel-bench', route => route.fulfill({
    contentType: 'text/html',
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
    body: '<!doctype html><title>Effect benchmark</title>',
  }))
  await page.goto(new URL('/kernel-bench', process.env.URL || 'http://127.0.0.1:5173/').href)
  const count = await page.evaluate(async ({ all, large }) => {
    const { getFxCatalog, fxCatalogById, loadGlitchRecipeCatalog } = await import('/src/lib/effectCatalog.ts')
    const bank = await import('/src/lib/effectRecipeBank.ts')
    const { mergeFxInstances } = await import('/src/lib/fxInstances.ts')
    const { effectFilterString } = await import('/src/lib/effectFilter.ts')
    const { hasPixelGrade, applyPixelGrade } = await import('/src/lib/pixelGrade.ts')
    const { hasNg, applyGlitchNG } = await import('/src/lib/glitchNG.ts')
    const { hasClipFxLayers, applyClipFxLayers } = await import('/src/lib/particleFx.ts')
    const { applyLightComposite } = await import('/src/lib/lightFx.ts')
    const { ensureKeyedDevice, hasDeviceOverlay, drawDeviceOverlay } = await import('/src/lib/device3d.ts')
    const pfx = await import('/src/lib/proceduralFx.ts')
    await loadGlitchRecipeCatalog()
    const catalog = getFxCatalog()
    const examples = new Map()
    for (const entry of catalog) {
      const keys = Object.keys(entry.patch).sort().join(',')
      if (!examples.has(keys)) examples.set(keys, entry)
    }
    const entries = all ? catalog : Array.from(examples.values())
    if (large) {
      // Absolute pixel offsets can move every copy outside a 48x27 viewport.
      // Include the 360 px Prism Repeat radius and both 40 px vertical shifts.
      for (const id of ['osc-90-triangle-40', 'osc-270-triangle-40', 'ofx-002938', 'ckey-red']) {
        if (!entries.some(entry => entry.id === id)) entries.push(fxCatalogById(id))
      }
    }
    const generated = all ? bank.GENERATED_RECIPE_COUNT : bank.GENERATED_RECIPE_FAMILIES.length
    for (const { patch } of entries) {
      if (!hasDeviceOverlay(patch)) continue
      const deadline = performance.now() + 5000
      while (!ensureKeyedDevice(patch)) {
        if (performance.now() > deadline) throw Error('Unable to load device ' + patch.deviceOverlay)
        await new Promise(resolve => setTimeout(resolve, 30))
      }
    }

    const width = all ? 48 : large ? 960 : 320
    const height = all ? 27 : large ? 540 : 180
    const makeCanvas = () => Object.assign(document.createElement('canvas'), { width, height })
    const source = makeCanvas()
    const plate = source.getContext('2d')
    const gradient = plate.createLinearGradient(0, 0, width, height)
    gradient.addColorStop(0, '#ff086c')
    gradient.addColorStop(0.45, '#fff')
    gradient.addColorStop(0.6, '#000')
    gradient.addColorStop(1, '#248bff')
    plate.fillStyle = gradient
    plate.fillRect(0, 0, width, height)
    plate.fillStyle = '#00ff00'
    plate.fillRect(0, 0, width / 6, height / 2)
    if (large) {
      plate.fillStyle = '#e01b1b'
      plate.fillRect(0, height / 2, width / 6, height / 2)
    }
    plate.clearRect(width * 0.7, height / 4, width / 6, height / 2)
    const canvas = makeCanvas()
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const readPixels = () => ctx.getImageData(0, 0, width, height).data
    ctx.drawImage(source, 0, 0)
    const original = readPixels()

    function render(effect, time) {
      ctx.save()
      ctx.clearRect(0, 0, width, height)
      ctx.filter = effectFilterString(effect) || 'none'
      // A horizontal pan at 1/3 plate width per second exposes time remapping
      // and motion ghosts even without an external video decoder.
      const draw = sample => {
        const local = pfx.pfxLocalTime(effect, sample, 0, 4)
        const shake = pfx.pfxShake(effect, local)
        const wave = pfx.pfxOscillate(effect, local)
        ctx.drawImage(source, (local - time) * width / 3 + shake.dx + wave.dx, shake.dy + wave.dy)
      }
      draw(time)
      for (const ghost of [...pfx.pfxEchoTimes(effect, time), ...pfx.pfxMotionBlurSamples(effect, time, 30)]) {
        if (ghost.time < 0) continue
        ctx.globalAlpha = ghost.alpha
        draw(ghost.time)
      }
      ctx.restore()
      if (hasPixelGrade(effect)) applyPixelGrade(canvas, effect, Math.round(time * 24))
      if (hasNg(effect)) applyGlitchNG(canvas, effect, time)
      if (hasClipFxLayers(effect)) applyClipFxLayers(canvas, effect, time)
      applyLightComposite(ctx, width, height, effect)
      if (hasDeviceOverlay(effect)) drawDeviceOverlay(ctx, width, height, ensureKeyedDevice(effect), time)
      return readPixels()
    }

    window.runBatch = (start, end) => {
      const rows = []
      for (let i = start; i < end; i++) {
        const entry = entries[i] ?? bank.generatedRecipeAt(i - entries.length)
        const { id, patch } = entry
        const group = id.startsWith('ofx-') ? entry.name.split(' · ')[0] : entry.cat
        const time = patch.ngFamily ? patch.ngLead + patch.ngAttack + patch.ngHold / 2
          : patch.burstFx ? 0.35 * patch.burstCycle / patch.burstSpeed : 0.737
        if (!Number.isFinite(time)) throw Error('Invalid timing for ' + id)
        const effect = mergeFxInstances({ effects: patch, start: 0 }, time)
        const timings = []
        let pixels
        try {
          for (let n = all ? 0 : -3; n < (all ? 1 : 7); n++) {
            const start = performance.now()
            pixels = render(effect, time)
            if (n >= 0) timings.push(performance.now() - start)
          }
        } catch (error) {
          throw Error(id + ': ' + error.message)
        }
        timings.sort((a, b) => a - b)
        const median = timings[Math.floor(timings.length / 2)]
        const changed = pixels.some((byte, j) => byte !== original[j])
        const visible = pixels.some((byte, j) => j % 4 === 3 && byte > 0)
        rows.push([id, group, median.toFixed(3), !visible ? 'transparent' : changed ? 'changed' : 'unchanged'])
      }
      return rows
    }
    return entries.length + generated
  }, { all, large })

  const ids = new Set()
  const results = { changed: 0, unchanged: 0, transparent: 0 }
  const size = all ? 1000 : 20
  console.log('id,group,median_ms,output')
  for (let offset = 0; offset < count; offset += size) {
    const end = Math.min(offset + size, count)
    const rows = await page.evaluate(([a, b]) => window.runBatch(a, b), [offset, end])
    for (const [id, , , output] of rows) {
      assert(!ids.has(id), 'Duplicate recipe ID ' + id)
      ids.add(id)
      results[output]++
    }
    if (!process.stdout.write(rows.map(row => row.join(',') + '\n').join(''))) await once(process.stdout, 'drain')
    if (end % 10000 === 0) console.error(end, '/', count)
  }
  assert.equal(ids.size, count)
  assert(results.changed > 0)
  console.error(browser.version(), count, results)
} finally {
  await browser.close()
}
