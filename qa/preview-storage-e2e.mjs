import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath() })
const url = process.env.URL || 'http://localhost:5173/#studio'
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e=>errors.push(e.message))
  await page.goto(url, { waitUntil:'networkidle' })
  const result = await page.evaluate(async () => {
    window.disk = await import('/src/lib/previewStorage.ts')
    const { storedPreview, storePreview, deleteStoredPreviews } = window.disk
    // Exercise the index with synthetic sizes without allocating hundreds of MiB.
    const put = async (key, bytes=100) => {
      await storePreview(key,{range:{bytes},frames:[]})
      await new Promise(r=>setTimeout(r,5))
    }
    for (let i=0;i<8;i++) await put('key'+i)
    await put('key0')
    await put('key8')
    const first = []
    for (let i=0;i<9;i++) if (await storedPreview('key'+i)) first.push(i)
    await deleteStoredPreviews()
    for (const key of ['a','b','c']) await put(key,90*1024*1024)
    const large = []
    for (const key of ['a','b','c']) if (await storedPreview(key)) large.push(key)
    await deleteStoredPreviews()
    return { first, large }
  })
  assert.deepEqual(result,{first:[0,2,3,4,5,6,7,8],large:['b','c']})
  // Chromium's test quota override can report a new quota before enforcing
  // it. Fail the second object store deterministically, after the index write.
  const rollback = await page.evaluate(async () => {
    const disk = window.disk
    await disk.storePreview('keep',{range:{bytes:100},frames:[]})
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'shots') throw new DOMException('Storage full','QuotaExceededError')
      return original.apply(this,args)
    }
    try {
      await disk.storePreview('keep',{range:{bytes:500},frames:[]})
      return false
    } catch {
      return (await disk.storedPreview('keep')).range.bytes === 100
    } finally {
      IDBObjectStore.prototype.put = original
    }
  })
  assert.ok(rollback,'Failed replacement should keep the previous preview')
  await page.evaluate(async () => {
    const cache = await import('/src/lib/previewCache.ts')
    const get = window.__omniframe_store.getState
    get().newProject()
    get().setProjectFps(24)
    get().setCustomSequenceDimensions(320,180)
    const canvas = document.createElement('canvas')
    get().addAsset({id:'sample',name:'Sample',url:canvas.toDataURL(),width:300,height:150,duration:1,size:1500,kind:'image'})
    get().addClipToTrack(get().createTrack('video'),'sample',0)
    get().setClipProp(get().selectedClipId,{duration:1})
    window.file = new File([await get().saveOmniProject('Local preview')], 'sample.omni')
    cache.keepLocalPreviews(true)
    await cache.renderPreview(get().selectedClipId)
    window.cache = cache
  })
  await page.waitForFunction(()=>window.cache.useLocalPreviews.getState().status==='saved')
  await page.evaluate(async () => {
    const get = window.__omniframe_store.getState
    get().newProject()
    await get().loadOmniProject(window.file)
  })
  await page.waitForFunction(()=>window.cache.useLocalPreviews.getState().status==='saved')
  await page.evaluate(()=>window.cache.eraseLocalPreviews())
  await page.waitForFunction(()=>window.cache.useLocalPreviews.getState().status==='cleared')
  // Read beyond the seven decoded frames to force a new decode after deletion.
  await page.waitForFunction(()=>!!window.cache.previewBitmap(.8, {...window.__omniframe_store.getState(),playing:true}))
  await page.evaluate(async () => {
    const state = window.__omniframe_store.getState()
    Object.defineProperty(window,'indexedDB',{get:()=>{throw new DOMException('Access denied','SecurityError')}})
    await window.cache.renderPreview(state.clips[0].id)
  })
  await page.waitForFunction(()=>window.cache.useLocalPreviews.getState().status==='unavailable')
  assert.ok(await page.evaluate(async () => {
    const s = window.__omniframe_store.getState()
    const active = window.cache.usePreviewCache.getState()
    return active.range?.count===24 && !active.error && !!window.cache.previewBitmap(.01,{...s,playing:true}) &&
       (await s.saveOmniProject('Still editable')).size>0
  }))
  assert.deepEqual(errors,[])
  console.log('PASS version and size eviction, simulated quota failure and rollback, fresh decode after purge, denied storage, in-memory playback and saving')
} finally { await browser.close() }
