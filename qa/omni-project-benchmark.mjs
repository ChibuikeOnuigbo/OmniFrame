// Run each fixture in a fresh process so its RSS high-water mark is independent:
// node --expose-gc qa/omni-project-benchmark.mjs unique
// node --expose-gc qa/omni-project-benchmark.mjs repeated
import assert from 'node:assert/strict'
import { buildOmniProjectBundle, parseOmniProjectBundle } from '../src/lib/omniProject.ts'

const fixture = process.argv[2]
assert.ok(fixture === 'unique' || fixture === 'repeated', 'Choose unique or repeated')
assert.ok(globalThis.gc, 'Run Node with --expose-gc')

const count = 8
const size = 8 * 1024 * 1024
const distinct = fixture === 'unique' ? count : 1
const urls = Array.from({ length: distinct }, (_, index) =>
  URL.createObjectURL(new Blob([new Uint8Array(size).fill(index + 1)])))
const assets = Array.from({ length: count }, (_, index) => ({
  id: `a${index}`,
  url: urls[index % distinct],
}))

globalThis.gc()
const start = performance.now()
const bundle = await buildOmniProjectBundle({ assets, tracks: [], clips: [] }, 'bench')
const saveMs = performance.now() - start
const maxSaveRssMiB = process.resourceUsage().maxRSS / 1024
globalThis.gc()
const openStart = performance.now()
const project = await parseOmniProjectBundle(new File([bundle], 'bench.omni'))
const openMs = performance.now() - openStart
const maxRssMiB = process.resourceUsage().maxRSS / 1024

try {
  assert.equal(project.state.assets.length, count)
  for (const [index, asset] of project.state.assets.entries()) {
    const restored = await (await fetch(asset.url)).blob()
    assert.equal(restored.size, size)
    const tail = await restored.slice(-1).arrayBuffer()
    assert.equal(new Uint8Array(tail)[0], index % distinct + 1)
  }
  console.log(JSON.stringify({ fixture, bytes: bundle.size, saveMs, openMs, maxSaveRssMiB, maxRssMiB }))
} finally {
  project.dispose()
  for (const url of urls) URL.revokeObjectURL(url)
}
