import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { buildOmniProjectBundle, parseOmniProjectBundle } from '../src/lib/omniProject.ts'
const shared = { effectKeys: { blur: [{ t: 0, v: 0 }, { t: 2, v: 12 }] }, bytes: new Uint8Array([1, 2, 3]) }
const state = { assets: [], tracks: [], clips: [{ id: 'left', ...shared }, { id: 'right', ...shared }], nested: new Map([['a', shared], ['b', shared]]), list: new Set([shared, { ...shared }]) }
const bundle = await buildOmniProjectBundle(state, 'Shared clip data')
const project = await parseOmniProjectBundle(new File([bundle], 'shared.omni'))
assert.deepEqual(project.state.clips[0].effectKeys, shared.effectKeys)
assert.deepEqual(project.state.clips[1].effectKeys, shared.effectKeys)
assert.deepEqual([...project.state.clips[1].bytes], [1, 2, 3])
project.dispose()

// Sibling assets previously raced to fetch and archive the same media URL.
const source = new File([new Uint8Array(100_000).fill(42)], 'shared.webm', { type: 'video/webm' })
const url = URL.createObjectURL(source)
try {
  const assets = [{ url }, { url }, { style: `url(${url})` }]
  const repeated = await buildOmniProjectBundle({ ...state, assets, files: [source, source] }, 'Shared media')
  const files = unzipSync(new Uint8Array(await repeated.arrayBuffer()))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.attachments.length, 3, 'one attachment each for the URL, File and shared typed view')
  const parsed = await parseOmniProjectBundle(new File([repeated], 'media.omni'))
  try {
    const [left, right, style] = parsed.state.assets
    assert.equal(left.url, right.url)
    assert.equal(style.style, `url(${left.url})`)
    assert.deepEqual(await (await fetch(left.url)).arrayBuffer(), await source.arrayBuffer())
    assert.equal(parsed.state.files[1].name, source.name)
    assert.equal(parsed.state.files[1].lastModified, source.lastModified)
    const [first, second] = parsed.state.clips
    first.bytes[0] = 99
    assert.equal(second.bytes[0], 1, 'reopened mutable views stay independent')
  } finally {
    parsed.dispose()
  }
} finally {
  URL.revokeObjectURL(url)
}
for (const cyclic of [{}, [], new Map(), new Set()]) {
  if (cyclic instanceof Map) cyclic.set('self', cyclic)
  else if (cyclic instanceof Set) cyclic.add(cyclic)
  else if (Array.isArray(cyclic)) cyclic.push(cyclic)
  else cyclic.self = cyclic
  await assert.rejects(buildOmniProjectBundle({ nested: cyclic }, 'Invalid'), /cyclic object/)
}
console.log('PASS shared URL, File and typed view deduplication, independent edits, Map/Set reuse and true cycle rejection')
