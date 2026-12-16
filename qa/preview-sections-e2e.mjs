import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const dir = 'qa-output/preview-sections'
mkdirSync(dir, { recursive: true })
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib',tmpdir(),process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args:['--use-gl=swiftshader'] })
const context = await browser.newContext({ viewport:{ width:1280, height:720 } })
const errors = []
const url = process.env.URL || 'http://localhost:5173/#studio'
let page
const id = name => page.getByTestId(name)
async function studio() {
  page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url, {waitUntil:'networkidle'})
  await id('studio-scene').waitFor()
  await page.evaluate(async () => {
    window.cache = await import('/src/lib/previewCache.ts')
    window.get = window.__omniframe_store.getState
  })
}
async function settings() {
  await id('settings-button').click()
  await page.getByRole('button',{name:/Playback & Performance/}).click()
}
async function menu(n, button) {
  await id('timeline-clip').nth(n).click({button:'right'})
  await id(button).click()
}
const close = () => page.getByRole('button',{ name:'Close settings' }).click()
const ready = count => page.waitForFunction(n => {
  const state = window.cache.usePreviewCache.getState()
  return state.ranges.length === n && state.progress === null && !state.error &&
    window.cache.useLocalPreviews.getState().status === 'saved'
}, count)
const ranges = () => page.evaluate(()=>window.cache.usePreviewCache.getState().ranges.map(r => [r.start,r.end]))
const pixels = () => page.evaluate(async () => {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', {willReadFrequently:true})
  const colors = []
  for (const [time,speed] of [[0,1],[.999,1],[1,1],[1.25,1],[.999,-1],[.25,-1],[1.5,1]]) {
    const state = { ...window.get(), playing:true, speed }
    const timeout = performance.now() + 3000
    let bitmap
    while (!(bitmap = window.cache.previewBitmap(time,state))) {
      if (performance.now()>timeout) throw Error('Missing frame at ' + time)
      await new Promise(r=>setTimeout(r,12))
    }
    ctx.drawImage(bitmap,0,0,20,20)
    const [r,g,b] = ctx.getImageData(10,10,1,1).data
    colors.push(r>200 && b<30 ? 'red' : b>200 && r<30 ? 'blue' : [r,g,b])
  }
  if (window.cache.previewBitmap(2,{ ...window.get(), playing:true })) throw Error('Cache extended beyond its end')
  return colors
})
const correct = ['red','red','blue','blue','red','red','blue']
try {
  await studio()
  const file = Buffer.from(await page.evaluate(async () => {
    const get = window.get
    get().newProject()
    get().setCustomSequenceDimensions(320,180)
    get().setPreviewQuality('medium')
    get().setProjectFps(24)
    const track = get().createTrack('video')
    for (const [at,name] of ['red','blue','green'].entries()) {
      const c = document.createElement('canvas')
      c.width = 320
      c.height = 180
      const ctx = c.getContext('2d')
      ctx.fillStyle = name
      ctx.fillRect(0,0,320,180)
      get().addAsset({id:name,name,kind:'image',url:c.toDataURL(),duration:1,width:320,height:180,size:1000})
      get().addClipToTrack(track,name,at)
      get().setClipProp(get().selectedClipId,{duration:1})
    }
    window.cache.keepLocalPreviews(true)
    return Array.from(new Uint8Array(await (await get().saveOmniProject('Sections')).arrayBuffer()))
  }))
  await menu(0,'ctx-render-preview')
  await ready(1)
  await menu(1,'ctx-render-preview')
  await ready(2)
  assert.deepEqual(await pixels(), correct)
  await page.evaluate(async () => {
    const cache = window.cache
    const job = cache.renderPreview(window.get().clips[2].id)
    cache.cancelPreview()
    await job
  })
  assert.deepEqual(await ranges(),[[1,2],[0,1]])
  await page.evaluate(async () => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function(callback, type, ...args) {
      if (type==='image/jpeg') return callback(null)
      return original.call(this, callback, type, ...args)
    }
    try { await window.cache.renderPreview(window.get().clips[0].id) }
    finally { HTMLCanvasElement.prototype.toBlob = original }
  })
  await page.getByText('Could not encode preview.').waitFor()
  await id('preview-cancel').click()
  assert.deepEqual(await pixels(),correct)
  await page.evaluate(() => {
    const s = window.get()
    s.setPlayhead(.75)
    s.setExportIn()
    s.setPlayhead(1.25)
    s.setExportOut()
  })
  await menu(1,'ctx-render-marked')
  await ready(3)
  assert.deepEqual(await pixels(),correct)
  await page.close()
  await studio()
  const reopen = () => id('omni-project-input').setInputFiles({name:'sections.omni',mimeType:'application/octet-stream',buffer:file})
  await reopen()
  await ready(3)
  assert.deepEqual(await ranges(),[[.75,1.25],[1,2],[0,1]])
  assert.deepEqual(await pixels(),correct)
  await settings()
  const panel = id('preview-sections')
  await panel.scrollIntoViewIfNeeded()
  await page.screenshot({path:dir+'/sections.png'})
  await panel.getByTitle('Go to start').nth(1).click()
  assert.equal(await page.evaluate(()=>window.get().playhead),.75)
  await panel.getByRole('button',{name:/Clear preview/}).nth(1).click()
  await ready(2)
  await close()
  await page.close()
  await studio()
  await reopen()
  await ready(2)
  assert.deepEqual(await pixels(),correct)
  // Count every section against disk limits. A malformed sibling should be
  // discarded on reopen while the other two remain available.
  await page.evaluate(async () => {
    const db = await new Promise((resolve,reject) => {
      const request = indexedDB.open('omniframe-rendered-previews')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction(['shots','sizes'],'readwrite')
    const ordered = tx.objectStore('sizes').getAll()
    const query = tx.objectStore('shots').openCursor()
    query.onsuccess = () => {
      const cursor = query.result
      const item = cursor.value
      const size = item.range.bytes + item.earlier[0].range.bytes
      if (ordered.result[0].bytes !== size) { tx.abort(); return }
      item.earlier.push({range:{},frames:[]})
      cursor.update(item)
    }
    await new Promise((resolve,reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error || Error('Incorrect combined disk usage'))
    })
    db.close()
  })
  await page.close()
  await studio()
  await reopen()
  await ready(2)
  assert.deepEqual(await pixels(),correct)
  await menu(0,'ctx-clear-preview')
  await ready(1)
  assert.deepEqual(await ranges(),[[1,2]])
  await page.evaluate(()=>window.get().setClipEffect(window.get().clips[1].id,{brightness:.4}))
  assert.deepEqual(await ranges(),[])
  assert.deepEqual(errors,[])
  console.log('PASS adjacent colors in both directions, cancel, failed replacement, overlapping marks, three reopens, seeking, disk accounting, damaged section recovery, individual removal and edit invalidation')
} catch (e) {
  console.error(errors, await ranges().catch(()=>[]))
  await page.screenshot({path:dir+'/error.png'})
  throw e
} finally {
  await browser.close()
}
