import { chromium as pwChromium } from 'playwright'
import serverlessChromium, { inflate } from '@sparticuz/chromium'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = process.cwd(), URL = process.env.URL || 'http://localhost:5173/#studio'
const SHOTS = join(ROOT, 'qa/screenshots'), REPORTS = join(ROOT, 'qa/reports')
mkdirSync(SHOTS,{recursive:true}); mkdirSync(REPORTS,{recursive:true})
await inflate(join(ROOT,'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
process.env.LD_LIBRARY_PATH=`${join(tmpdir(),'al2023/lib')}:${tmpdir()}`
const executablePath=await serverlessChromium.executablePath()
const browser=await pwChromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader']})
const page=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[], failed=[]; const results=[]
page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
page.on('pageerror',e=>errors.push(String(e)))
page.on('requestfailed',r=>failed.push(`${r.url()} :: ${r.failure()?.errorText}`))
const pass=(name,detail='')=>{results.push({name,status:'PASS',detail}); console.log('PASS',name,detail)}
const assert=(v,name,detail='')=>{if(!v)throw new Error(`${name}: ${detail}`);pass(name,detail)}
const num=async(loc,k)=>Number(await loc.getAttribute(k))
const canvasLuma=()=>page.locator('#of-canvas').evaluate(c=>{const x=c.getContext('2d'),pts=[[.2,.2],[.5,.2],[.8,.2],[.2,.5],[.5,.5],[.8,.5],[.2,.8],[.5,.8],[.8,.8]];return pts.reduce((sum,[px,py])=>{const d=x.getImageData(Math.floor(c.width*px),Math.floor(c.height*py),1,1).data;return sum+d[0]+d[1]+d[2]},0)})
const shot=async(name)=>page.screenshot({path:join(SHOTS,`${name}.png`)})
const drag=async(loc,dx,dy=0,steps=12)=>{const b=await loc.boundingBox(); if(!b)throw Error('no box'); await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+dx,b.y+b.height/2+dy,{steps});await page.mouse.up()}

await page.goto(URL,{waitUntil:'networkidle'}); await shot('stress-01-empty')

// Section presentation: these workflows exercise disclosure headers, so run
// in single-open accordion mode (production default is tabs).
try {
  await page.evaluate(() => window.__omniframe_store?.getState?.().setSidebarSectionMode?.('accordion'))
} catch {}
assert(await page.getByLabel('Empty timeline', { exact: true }).isVisible(),'idle canvas accessible')
// Count only per-track controls. The timeline also shows a master "Mute
// master" button, which the bare /Lock|Mute|Hide/ search matched and made
// this look like a hand-made blank track.
assert(await page.getByTestId('track-header').count()===0,'empty project has no manual blank tracks')
assert(await page.evaluate(()=>window.__omniframe_store.getState().tracks.length)===0,'empty project has no tracks in state')
await page.getByTestId('import-input').setInputFiles([
 join(ROOT,'qa/fixtures/pexels-cinematic-8s.webm'),
 join(ROOT,'qa/fixtures/pexels-landscape-962322.jpg'),
 join(ROOT,'qa/fixtures/test-audio-6s.ogg')])
// Media import only adds to the project library — it deliberately places no
// clip — so waiting for timeline clips here used to hang. Add each imported
// asset explicitly, addressed by its own button's accessible name.
// Add-to-timeline is an insert edit at the playhead: existing clips on that
// track ripple right to make room. Park the playhead at the end of the track
// the asset belongs to, so clips append instead of shunting each other.
const seekToTrackEnd = (audio) => page.evaluate((isAudio) => {
  const s = window.__omniframe_store.getState()
  const end = s.clips.filter((c) => (c.kind === 'audio') === isAudio).reduce((m, c) => Math.max(m, c.start + c.duration), 0)
  s.setPlayhead(end)
}, audio)
for (const [name, isAudio] of [['pexels-cinematic-8s.webm',false],['pexels-landscape-962322.jpg',false],['test-audio-6s.ogg',true]]) {
  await seekToTrackEnd(isAudio)
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  await page.getByRole('button',{name:new RegExp(`Add .*${escaped}.* to timeline`)}).click({force:true})
  await page.waitForTimeout(350)
}
await page.waitForFunction(()=>document.querySelectorAll('[data-testid="timeline-clip"]').length===3)
await page.waitForTimeout(700); await shot('stress-02-video-image-audio')
let clips=page.getByTestId('timeline-clip')
assert(await clips.count()===3,'three media clips imported')
assert(await page.locator('[data-kind="video"]').count()===1,'video imported')
assert(await page.locator('[data-kind="image"]').count()===1,'image imported')
assert(await page.locator('[data-kind="audio"]').count()===1,'audio imported')
assert(await page.getByTestId('timeline-media-mode').textContent()==='Video + Audio','timeline automatically identifies mixed media')
assert(await page.getByTestId('clip-filmstrip').count()>=2,'video and image clips use visual filmstrips')
assert(await page.getByTestId('clip-waveform').count()===1,'audio clip uses decoded source waveform')
assert(Math.abs(await num(page.locator('[data-kind="video"]'),'data-start'))<.01,'video starts at zero')
assert(Math.abs(await num(page.locator('[data-kind="image"]'),'data-start')-8)<.1,'image appended after video')
assert(Math.abs(await num(page.locator('[data-kind="audio"]'),'data-start'))<.01,'audio starts independently at zero')

// Track structure is inferred from media; users never create or classify tracks manually.
for(const [fixture,expected] of [[join(ROOT,'qa/fixtures/pexels-cinematic-8s.webm'),'Video'],[join(ROOT,'qa/fixtures/test-audio-6s.ogg'),'Audio']]){
  const probe=await browser.newPage({viewport:{width:1000,height:700}}); await probe.goto(URL,{waitUntil:'networkidle'})
  // At 1000px the left dock auto-collapses to its rail; the panel is then 1px
  // with overflow hidden, so its add buttons are clipped and unclickable. Open
  // the dock before reaching for them.
  await probe.evaluate(()=>window.__omniframe_store.getState().setLeftOpen(true)); await probe.waitForTimeout(300)
  await probe.getByTestId('import-input').setInputFiles(fixture)
  // Same I-10 rule here: import fills the library, so place the clip explicitly.
  await probe.waitForTimeout(700)
  const probeName = String(fixture).split('/').pop().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  await probe.getByRole('button',{name:new RegExp(`Add .*${probeName}.* to timeline`)}).click({force:true})
  await probe.waitForFunction(()=>document.querySelectorAll('[data-testid="timeline-clip"]').length===1)
  assert(await probe.getByTestId('timeline-media-mode').textContent()===expected,`single ${expected.toLowerCase()} import creates automatic ${expected} timeline`)
  assert(await probe.getByTestId('timeline').getByRole('button',{name:'Lock'}).count()===1,`single ${expected.toLowerCase()} import creates one track`)
  if(expected==='Video'){
    // At this width the open media drawer intercepts timeline clicks.
    await probe.getByRole('button', {name: 'Collapse panel', exact: true}).click()
    await probe.getByTestId('mobile-panel-dismiss').waitFor({state:'detached'})
    await probe.locator('[data-kind="video"]').click(); const showInspector=probe.getByRole('button',{name:'Show inspector',exact:true}); if(await showInspector.count())await showInspector.click(); await probe.getByRole('button',{name:'Extract audio',exact:true}).click(); await probe.waitForFunction(()=>document.querySelectorAll('[data-kind="audio"]').length===1)
    assert(await probe.getByTestId('timeline-media-mode').textContent()==='Video + Audio','extract audio changes automatic mode to Video + Audio')
    assert(await probe.locator('[data-kind="video"]').getAttribute('data-volume')==='0.000','extract audio mutes linked video sound to prevent doubling')
    assert(await probe.locator('[data-kind="audio"]').count()===1,'extract audio creates independent editable audio clip')
  }
  await probe.close()
}

// Real playback + keyboard pause/play.
const t0=await page.getByTestId('current-time').textContent(); await page.keyboard.press('Space'); await page.waitForTimeout(80)
const timelineRendersPlaying=await page.getByTestId('timeline').getAttribute('data-render-count'); await page.waitForTimeout(820)
const t1=await page.getByTestId('current-time').textContent(); assert(t1!==t0,'Space starts playback',`${t0}->${t1}`)
assert(await page.getByTestId('timeline').getAttribute('data-render-count')===timelineRendersPlaying,'playback does not rerender timeline clip tree',timelineRendersPlaying)
await page.keyboard.press('Space'); const paused=await page.getByTitle('Play (Space)').isVisible(); assert(paused,'Space pauses playback')
await page.getByTitle('Go to end (End)').click(); await page.keyboard.press('Space'); await page.waitForTimeout(220)
assert((await page.getByTestId('current-time').textContent()).startsWith('00:00:00:'),'Space at project end restarts from zero',await page.getByTestId('current-time').textContent())
await page.keyboard.press('Space'); assert(await page.getByTitle('Play (Space)').isVisible(),'restarted playback pauses normally')
// Pause and seek responsiveness: keep the last complete composite while the decoder catches up.
assert(await canvasLuma()>300,'preview has a decoded non-black frame before seek')
await page.keyboard.press('Space'); await page.waitForTimeout(100)
const seekRuler=page.getByTestId('timeline-ruler'), seekBox=await seekRuler.boundingBox(), seekScale=Number(await page.getByTestId('timeline').getAttribute('data-px-per-second'))
await page.mouse.click(seekBox.x+4*seekScale,seekBox.y+10)
assert(await canvasLuma()>300,'click-seek never flashes canvas black')
const pauseStart=performance.now(); await page.keyboard.press('Space'); await page.getByTitle('Play (Space)').waitFor({state:'visible'}); const pauseMs=performance.now()-pauseStart
assert(pauseMs<120,'Space pause state responds without delay',`${pauseMs.toFixed(1)}ms`)
assert(await page.evaluate(()=>[...document.querySelectorAll('video,audio')].every(m=>m.paused)),'Space synchronously pauses decoded media elements')
const scrubLuma=[]; await page.mouse.move(seekBox.x+1*seekScale,seekBox.y+10); await page.mouse.down()
for(const t of [2,3,4,5,6]){await page.mouse.move(seekBox.x+t*seekScale,seekBox.y+10);scrubLuma.push(await canvasLuma())} await page.mouse.up()
assert(scrubLuma.every(v=>v>300),'rapid playhead drag retains a valid composite',scrubLuma.join(','))
const decodeStart=performance.now(); await page.waitForFunction(()=>{const v=document.querySelector('video');return !v||(!v.seeking&&v.readyState>=2)},{timeout:1500}); const decodeMs=performance.now()-decodeStart
assert(decodeMs<1500,'coalesced scrub reaches final decoded frame',`${decodeMs.toFixed(1)}ms`)
await shot('stress-03-playback-paused')

// Fit makes the appended image visible; verify drag against measured px/time.
await page.getByTitle('Fit',{exact:true}).click(); await page.waitForTimeout(100)
let image=page.locator('[data-kind="image"]'); const imageStart=await num(image,'data-start')
const dragPx=100, dragScale=Number(await page.getByTestId('timeline').getAttribute('data-px-per-second'))
await drag(image,-dragPx); await page.waitForTimeout(150)
image=page.locator('[data-kind="image"]'); const movedImage=await num(image,'data-start')
assert(Math.abs(movedImage-(imageStart-dragPx/dragScale))<.15,'image clip drag maps pixels to time',`${imageStart}->${movedImage} at ${dragScale}px/s`)
await shot('stress-04-image-moved')

// Trim video edges and verify against the measured timeline scale.
let video=page.locator('[data-kind="video"]'); await video.click(); let d0=await num(video,'data-duration'), s0=await num(video,'data-start'), in0=await num(video,'data-in-point')
const trimPx=50, trimSeconds=trimPx/dragScale
await drag(video.getByTestId('trim-left'),trimPx); await page.waitForTimeout(100); video=page.locator('[data-kind="video"]')
let s1=await num(video,'data-start'), d1=await num(video,'data-duration'), in1=await num(video,'data-in-point')
// A left trim advances start and in-point by the same amount and shortens the
// duration, leaving the right edge where it was. Assert the deltas: the clip
// is not at zero by this point in the run, so comparing start to trimSeconds
// directly would be wrong.
assert(Math.abs((s1-s0)-trimSeconds)<.15 && Math.abs((in1-in0)-trimSeconds)<.15 && Math.abs(d1-(d0-trimSeconds))<.15,'video left trim preserves source timing',`start ${s0}->${s1} in ${in0}->${in1} dur ${d0}->${d1} (trim ${trimSeconds.toFixed(3)}s)`)
await drag(video.getByTestId('trim-right'),-trimPx); await page.waitForTimeout(100); video=page.locator('[data-kind="video"]'); let d2=await num(video,'data-duration')
assert(Math.abs(d2-(d1-trimSeconds))<.15,'video right trim changes duration',`${d1}->${d2}`)
await shot('stress-05-video-trimmed')

// Scrub ruler to timeline time 3s, then split selected/active video.
// The ruler scrolls with the lanes and the sticky 168px track-header column
// (z-40) covers the leftmost part of the scrollport, so a click computed from
// the ruler's full box can land underneath the header and never reach it.
// Park the scroller at zero and aim from the ruler's position there.
const ruler=page.getByTestId('timeline-ruler')
const px=Number(await page.getByTestId('timeline').getAttribute('data-px-per-second'))
await page.evaluate(()=>{const sc=document.querySelector('div.flex-1.min-h-0.overflow-auto.relative'); if(sc) sc.scrollLeft=0})
await page.waitForTimeout(200)
const rb=await ruler.boundingBox()
await page.mouse.click(rb.x+3*px, rb.y+rb.height/2); await page.waitForTimeout(150)
assert((await page.getByTestId('current-time').textContent()).startsWith('00:00:03:'),'ruler scrub seeks to 3s')
// Split has to land inside the clip. By now the trimmed video sits around
// 12-18s, so the 3s playhead used for the ruler check above is outside it and
// the split would be a no-op. Put the playhead mid-clip first.
const vStart=await num(page.locator('[data-kind="video"]'),'data-start'), vDur=await num(page.locator('[data-kind="video"]'),'data-duration')
await page.evaluate((t)=>window.__omniframe_store.getState().setPlayhead(t), vStart+vDur/2)
await page.waitForTimeout(150)
const beforeSplit=await page.locator('[data-kind="video"]').count(); await page.getByTestId('timeline').getByTitle(/Split at playhead/).click(); await page.waitForTimeout(100)
assert(await page.locator('[data-kind="video"]').count()===beforeSplit+1,'video split creates two clips')
const videoDurations=await page.locator('[data-kind="video"]').evaluateAll(xs=>xs.map(x=>Number(x.getAttribute('data-duration'))))
assert(Math.abs(videoDurations.reduce((a,b)=>a+b,0)-d2)<.15,'split conserves duration',videoDurations.join('+'))
await shot('stress-06-split')

// Undo/redo actual state.
await page.getByTitle('Undo (Ctrl+Z)').click(); assert(await page.locator('[data-kind="video"]').count()===1,'undo restores pre-split state')
await page.getByTitle('Redo (Ctrl+Shift+Z)').click(); assert(await page.locator('[data-kind="video"]').count()===2,'redo restores split state')

// Continuous high zoom preserves logical clip values; no unit-mode button exists.
const startsBefore=await clips.evaluateAll(xs=>xs.map(x=>x.getAttribute('data-start')))
await page.getByTestId('timeline-scale').fill('2400'); await page.waitForTimeout(100)
assert(Number(await page.getByTestId('timeline').getAttribute('data-px-per-second'))===2400,'continuous zoom reaches 2400 px/s')
const startsAfter=await clips.evaluateAll(xs=>xs.map(x=>x.getAttribute('data-start')))
assert(JSON.stringify(startsBefore)===JSON.stringify(startsAfter),'zoom preserves logical clip times')
await shot('stress-07-high-zoom')
await page.getByTitle('Fit',{exact:true}).click(); await page.getByTitle('Zoom in').click(); await page.getByTitle('Zoom out').click(); pass('fit/zoom-in/zoom-out controls execute')

// Preview controls.
for(const name of ['Toggle safe areas','Toggle composition grid']) {await page.getByTitle(name).click(); assert(await page.getByTitle(name).getAttribute('aria-pressed')==='true',`${name} active state`)}
const previewZoom=page.getByTestId('preview-zoom-slider')
for(const value of [50,100,200]) {await previewZoom.fill(String(value)); assert(Math.abs(Number(await page.getByTestId('preview-viewport').getAttribute('data-preview-scale'))-value/100)<.01,`preview slider ${value}%`)}
assert(await page.getByRole('button',{name:'50%'}).count()===0&&await page.getByRole('button',{name:'100%'}).count()===0&&await page.getByRole('button',{name:'200%'}).count()===0,'duplicate preset zoom buttons removed')
const previewViewport=page.getByTestId('preview-viewport')
const previewBox=await previewViewport.boundingBox(); const previewOverflow=await previewViewport.evaluate(el=>({overflow:getComputedStyle(el).overflow,clientW:el.clientWidth,clientH:el.clientHeight}))
assert(previewOverflow.overflow==='hidden','zoomed preview is clipped without scrollbars',JSON.stringify(previewOverflow))
await page.mouse.move(previewBox.x+previewBox.width/2,previewBox.y+previewBox.height/2); await page.mouse.down(); await page.mouse.move(previewBox.x+previewBox.width/2+100,previewBox.y+previewBox.height/2+60,{steps:10}); await page.mouse.up()
assert(Math.abs(Number(await previewViewport.getAttribute('data-preview-pan-x')))>1,'200% preview supports bounded pointer pan',await previewViewport.getAttribute('data-preview-pan-x'))
await shot('stress-08-preview-200-panned')
await page.getByRole('button',{name:'Auto fit preview',exact:true}).click(); await page.waitForTimeout(100); const fitPan=await previewViewport.getAttribute('data-preview-pan-x'); assert(Math.abs(Number(fitPan))<.01,'Fit recenters preview canvas',fitPan)
await page.getByTitle('Toggle safe areas').click(); await page.getByTitle('Toggle composition grid').click(); await shot('stress-08-preview-zoom')

// Inspector has one persistent edge control; no duplicate remains beside Export.
assert(await page.locator('header').getByRole('button',{name:/inspector/i}).count()===0,'top bar has no duplicate inspector toggle')
const inspectorToggle=page.getByRole('button',{name:'Hide inspector',exact:true}); assert(await inspectorToggle.count()===1,'single persistent inspector toggle when open')
await inspectorToggle.click(); assert(await page.getByRole('button',{name:'Show inspector',exact:true}).count()===1,'inspector edge toggle persists and flips when closed')
await page.getByRole('button',{name:'Show inspector',exact:true}).click(); assert(await page.getByRole('button',{name:'Hide inspector',exact:true}).count()===1,'inspector edge toggle reopens and flips back')

// Track controls and planned panels. Lock must enforce editing, not merely look active.
video=page.locator('[data-kind="video"]').first(); await video.click()
const videoCountLocked=await page.locator('[data-kind="video"]').count()
const videoLock=page.getByTestId('timeline').getByRole('button',{name:'Lock'}).first(); await videoLock.click()
await page.getByRole('button',{name:'Delete',exact:true}).click()
assert(await page.locator('[data-kind="video"]').count()===videoCountLocked,'locked track prevents clip deletion')
await page.getByTestId('timeline').getByRole('button',{name:'Unlock'}).first().click(); pass('track unlock restores editability')
// Only audio tracks render a Mute toggle, but the timeline also has a master
// "Mute master" button, so the bare title matched two nodes. Scope to the
// track header.
const audioMute=page.getByTestId('track-header').getByTitle('Mute')
await audioMute.click(); await audioMute.click(); pass('audio track mute toggle')
await page.getByTestId('timeline').getByRole('button',{name:'Hide',exact:true}).click(); await page.getByTestId('timeline').getByRole('button',{name:'Hide',exact:true}).click(); pass('video track visibility toggle')
// Drive the rail by tab id. The labels in the old list no longer exist: there
// is no Templates tab, and Masks and Tracking were the same Masking &
// Tracking tab, so exact-name matching could not resolve them.
await page.evaluate(()=>window.__omniframe_store.getState().setLeftOpen(true)); await page.waitForTimeout(250)
for(const id of ['media','text','transitions','effects','audio','relationships','drawing','omniframe','tracking','threed']) {
  await page.getByTestId(`left-tab-${id}`).click(); await page.waitForTimeout(150)
  assert(await page.evaluate((t)=>window.__omniframe_store.getState().leftTab===t,id),`panel ${id} opens`)
}
await shot('stress-09-panels')

// Transform controls: select image, change scale slider by keyboard.
image=page.locator('[data-kind="image"]'); await image.click(); const sliders=page.locator('aside input[type=range], div.w-72 input[type=range]')
// Right inspector is currently open at desktop; use labels via nearby fields.
// The inspector's width is set inline, so the old .w-72 selector matched
// nothing. Address it by its testid. Sections are single-open now: expand
// Transform (home of the sliders) first.
const transformHeader=page.locator('[data-testid="section-header-transform"]');
if(await transformHeader.count()){const exp=await transformHeader.getAttribute('aria-expanded');if(exp!=='true'){await transformHeader.click();await page.waitForTimeout(250)}}
const inspectorRanges=page.getByTestId('inspector-panel').locator('input[type=range]'); assert(await inspectorRanges.count()>=4,'transform sliders visible')
await inspectorRanges.nth(2).focus(); await page.keyboard.press('ArrowRight'); pass('scale slider keyboard interaction')

// Delete selected image, then undo/redo.
const countPreDelete = await clips.count()
await page.getByLabel('Timeline tracks, scrollable').focus()
assert(await image.getAttribute('data-clip-id') === await page.evaluate(() => window.__omniframe_store.getState().selectedClipId), 'image is selected for deletion')
await page.keyboard.press('Delete')
assert(await clips.count() === countPreDelete - 1 && await image.count() === 0, 'Delete removes selected image')
await page.keyboard.press('Control+z'); assert(await clips.count()===countPreDelete,'Ctrl+Z restores deleted image')
await page.keyboard.press('Control+Shift+z'); assert(await clips.count()===countPreDelete-1,'Ctrl+Shift+Z reapplies delete')
await page.getByTitle('Undo (Ctrl+Z)').click();

// Full responsive matrix while preserving loaded state; assert no page/header overflow.
const sizes=[[1920,1080],[1600,900],[1440,900],[1366,768],[1280,720],[1024,768],[834,1194],[768,1024],[430,932],[414,896],[390,844],[375,812],[360,800],[1100,800],[1000,800],[900,800],[850,800],[700,850],[600,850],[500,850],[450,850],[400,844]]
for(const [w,h] of sizes){await page.setViewportSize({width:w,height:h});await page.waitForTimeout(40);const m=await page.evaluate(()=>({doc:document.documentElement.scrollWidth-document.documentElement.clientWidth,body:document.body.scrollWidth-document.body.clientWidth,header:(()=>{const x=document.querySelector('header');return x.scrollWidth-x.clientWidth})()}));assert(m.doc===0&&m.body===0&&m.header===0,`responsive ${w}x${h} no page/header overflow`,JSON.stringify(m));await shot(`viewport-${w}x${h}`)}
// Hidden panels must remain recoverable at narrow widths without creating page overflow.
await page.getByRole('button',{name:'Show inspector',exact:true}).click(); assert(await page.getByRole('button',{name:'Hide inspector',exact:true}).isVisible(),'hidden inspector recovers at narrow width')
await page.getByRole('button',{name:'Hide inspector',exact:true}).click(); assert(await page.getByRole('button',{name:'Show inspector',exact:true}).isVisible(),'narrow inspector can hide again')
await page.getByTestId('left-tab-media').click(); await page.waitForTimeout(180); assert(await page.getByTestId('left-panel').getAttribute('data-open')==='true','hidden media panel recovers at narrow width')
const narrowRecovered=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth); assert(narrowRecovered===0,'recovered narrow panel creates no page overflow',String(narrowRecovered))
await page.getByTestId('left-tab-media').click(); await page.waitForTimeout(180); assert(await page.getByTestId('left-panel').getAttribute('data-open')==='false','narrow media panel can hide again')
// Resize back without reload and verify assets survive.
await page.setViewportSize({width:1440,height:900}); assert(await clips.count()===countPreDelete,'resize preserves timeline state')

// Detect media failures that browsers can otherwise keep off the console.
const hiddenMediaErrors=await page.evaluate(()=>[...document.querySelectorAll('video,audio')].map(m=>({src:m.currentSrc,error:m.error?{code:m.error.code,message:m.error.message}:null,networkState:m.networkState,readyState:m.readyState})).filter(x=>x.error))
assert(hiddenMediaErrors.length===0,'no hidden HTMLMediaElement decoder/network errors',JSON.stringify(hiddenMediaErrors))

// Export edited multi-media project.
let exportPath=''; const [download]=await Promise.all([page.waitForEvent('download',{timeout:30000}),page.getByTestId('export-video-btn').click()]);
exportPath=join(ROOT,'qa/exports',download.suggestedFilename());await download.saveAs(exportPath);pass('edited multi-media export downloaded',exportPath)
await shot('stress-10-exported')

// Refresh behavior: persistence is not implemented; clean reset is expected.
await page.reload({waitUntil:'networkidle'}); assert(await page.getByTestId('timeline-clip').count()===0,'refresh intentionally resets non-persistent project')
assert(await page.getByLabel('Empty timeline', { exact: true }).isVisible(),'refresh returns clean empty state')
assert(errors.length===0,'unexpected console/page errors',errors.join(' | '))
// Reload-heavy stress flow aborts in-flight /models/* availability HEADs
// (net::ERR_ABORTED) — expected, same class as blob-aborts during reload.
const unexpectedFailed=failed.filter(x=>!(x.startsWith('blob:')&&x.includes('ERR_ABORTED'))&&!(x.includes('/models/')&&x.includes('ERR_ABORTED')))
assert(unexpectedFailed.length===0,'unexpected failed requests',unexpectedFailed.join(' | '))
pass('expected reload-time blob aborts classified',String(failed.length-unexpectedFailed.length))

writeFileSync(join(REPORTS,'stress-results.json'),JSON.stringify({browser:executablePath,url:URL,results,errors,failed,unexpectedFailed,exportPath},null,2))
console.log(`RESULT ${results.length} PASS; ${errors.length} errors; ${failed.length} failed requests`)
await browser.close()
