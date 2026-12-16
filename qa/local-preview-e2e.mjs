import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { chromium } from 'playwright'
import chrome, { inflate } from '@sparticuz/chromium'

const dir = 'qa-output/local-preview'
mkdirSync(dir, { recursive: true })
await inflate(resolve('node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH = [tmpdir() + '/al2023/lib', tmpdir(), process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
const browser = await chromium.launch({ executablePath: await chrome.executablePath(), args: ['--use-gl=swiftshader'] })
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
const url = process.env.URL || 'http://localhost:5173/#studio'
const db = 'omniframe-rendered-previews'
const errors = []
let page
const id = name => page.getByTestId(name)
const openStudio = async () => {
  page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url, {waitUntil:'networkidle'})
  await id('studio-scene').waitFor()
}
const load = async buffer => {
  const g = await page.evaluate(() => window.__omniframe_store.getState().projectGeneration)
  await id('omni-project-input').setInputFiles({name:'same-name.omni',mimeType:'application/octet-stream',buffer:Buffer.from(buffer)})
  await page.waitForFunction(g => window.__omniframe_store.getState().projectGeneration !== g, g)
}
const settings = async () => {
  await id('settings-button').click()
  await page.getByRole('button',{name:/Playback & Performance/}).click()
  await id('keep-local-previews').waitFor()
}
const close = () => page.getByRole('button',{name:'Close settings'}).click()
const render = async () => {
  await id('timeline-clip').first().click({button:'right'})
  await id('ctx-render-preview').click()
  await id('preview-range').first().waitFor()
}
const saved = () => page.getByText('Saved on this device',{exact:true}).waitFor({timeout:6000})
const save = async () => Buffer.from(await page.evaluate(async () => {
  const blob = await window.__omniframe_store.getState().saveOmniProject('Local preview')
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}))
const inspect = async action => page.evaluate(async ({db,action}) => {
  const request = indexedDB.open(db)
  const result = await new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = result.transaction('shots','readwrite')
  const store = tx.objectStore('shots')
  let records
  const query = store.openCursor()
  records = []
  query.onsuccess = () => {
    const cursor = query.result
    if (!cursor) return
    const {frames,range} = cursor.value
    records.push([cursor.key,range.count,frames.length])
    if (action === 'damage') cursor.update({range,frames:[]})
    cursor.continue()
  }
  await new Promise((resolve,reject) => {tx.oncomplete = resolve; tx.onabort = () => reject(tx.error)})
  result.close()
  return records
},{db,action})
try {
  await openStudio()
  await page.evaluate(async () => {
    const get = window.__omniframe_store.getState
    get().newProject()
    get().setCustomSequenceDimensions(320,180)
    get().setPreviewQuality('medium')
    get().setProjectFps(24)
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#ef4214'
    ctx.fillRect(0,0,320,180)
    const photo = await new Promise(resolve => c.toBlob(resolve))
    get().addAsset({id:'photo',name:'Layer',kind:'image',url:URL.createObjectURL(photo),width:320,height:180,size:photo.size,duration:1})
    get().addClipToTrack(get().createTrack('video'),'photo',0)
    get().setClipProp(get().selectedClipId,{duration:1})
  })
  await render()
  assert.ok(!await page.evaluate(async name => (await indexedDB.databases()).some(d=>d.name===name),db))
  await settings()
  assert.equal(await id('keep-local-previews').isChecked(),false)
  const search = page.getByRole('searchbox',{name:'Search settings'})
  await search.fill('draft')
  await id('settings-search-results').getByRole('button',{name:/Lower resolution during 3D/}).click()
  await page.waitForFunction(() => document.activeElement?.dataset.testid === 'setting-draft-3d')
  await search.fill('disk')
  await id('settings-search-results').getByRole('button',{name:/Keep previews/}).click()
  await page.waitForFunction(() => document.activeElement?.dataset.testid === 'keep-local-previews')
  await id('keep-local-previews').check()
  await page.getByText('Save the project to keep its preview.').waitFor()
  const file = await save()
  await saved()
  await id('erase-stored-previews').scrollIntoViewIfNeeded()
  await page.screenshot({path:dir+'/saved.png'})
  const files = unzipSync(file)
  assert.equal(Object.keys(files).length,2,'preview data must stay out of project files')
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(Object.hasOwn(manifest.state,'previewQuality'),false)
  const hash = 'v1-'+createHash('sha256').update(files['manifest.json']).digest('hex')
  assert.deepEqual(await inspect(),[[hash,24,24]])
  await page.close()
  await openStudio()
  await load(file)
  await id('preview-range').first().waitFor({timeout:6000})
  await settings()
  assert.ok(await id('keep-local-previews').isChecked())
  await saved()
  await close()
  await page.evaluate(() => {
    const s = window.__omniframe_store.getState()
    s.setClipProp(s.clips[0].id,{duration:.75})
  })
  await id('preview-range').first().waitFor({state:'detached'})
  const edited = await save()
  await load(edited)
  await page.waitForTimeout(300)
  assert.equal(await id('preview-range').count(),0)
  // A valid replacement asset keeps all IDs, names and clip settings identical.
  const photo = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#3070dd'
    ctx.fillRect(0,0,320,180)
    return c.toDataURL().split(',')[1]
  }),'base64')
  const ref = manifest.attachments[0]
  files[ref.path] = photo
  ref.size = photo.length
  ref.sha256 = createHash('sha256').update(photo).digest('hex')
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  const replacement = zipSync(files)
  const legacy = structuredClone(manifest)
  legacy.state.previewQuality = 'full'
  await load(zipSync({...files,'manifest.json':strToU8(JSON.stringify(legacy))}))
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().previewQuality),'medium')
  await load(replacement)
  assert.equal(await page.evaluate(() => window.__omniframe_store.getState().previewQuality),'medium')
  await page.waitForTimeout(350)
  assert.equal(await id('preview-range').count(),0)
  await render()
  await settings()
  await saved()
  assert.equal((await inspect()).length,2)
  await close()
  await load(file)
  await id('preview-range').waitFor()
  await id('timeline-clip').first().click({button:'right'})
  await id('ctx-clear-preview').click()
  await page.waitForTimeout(300)
  const remaining = await inspect('damage')
  assert.equal(remaining.length,1)
  assert.notEqual(remaining[0][0],hash)
  await load(replacement)
  await settings()
  await page.getByText(/Preview storage unavailable/).waitFor()
  assert.deepEqual(await inspect(),[])
  await close()
  await render()
  await settings()
  await saved()
  await id('erase-stored-previews').click()
  await page.getByText('Saved previews removed.').waitFor()
  assert.ok(!await page.evaluate(async name => (await indexedDB.databases()).some(d=>d.name===name),db))
  assert.equal(await id('preview-range').count(),1,'disk cleanup keeps the active in-memory preview')
  await id('keep-local-previews').uncheck()
  await close()
  await load(replacement)
  await page.waitForTimeout(300)
  assert.equal(await id('preview-range').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS opt-in, save after render, tab reopen, changed edit, replaced asset, render after open, targeted deletion, corruption, purge and disable')
} catch (error) {
  await page.screenshot({path:dir+'/failure.png'})
  console.error(errors,(await page.locator('body').innerText()).slice(-600))
  throw error
} finally { await browser.close() }
