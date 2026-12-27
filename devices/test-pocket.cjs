// node devices/test-pocket.cjs build/web-<id>/app path/to/silent-test-video.mp4
// Use a local H.264 clip, at least 6 seconds long, larger than 2 MiB.
const {chromium,devices}=require('playwright')
const express=require('express'),path=require('node:path'),fs=require('node:fs')
const assert=require('node:assert/strict')
const app=express()
const dir=path.resolve(process.argv[2]),clip=path.resolve(process.argv[3])
const output=fs.mkdtempSync(path.resolve('build','pocket-test-'))
const media=fs.readFileSync(clip)
assert(media.length>2097170&&media.length<64*1024*1024)
app.get('/ISKRA/sample.mp4',(_req,res)=>res.sendFile(clip))
app.use('/ISKRA',express.static(dir))
async function test(){
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 const base='http://127.0.0.1:'+server.address().port+'/ISKRA/'
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,chromiumSandbox:true,args:['--mute-audio']})
 const page=await browser.newPage({...devices['iPhone 13'],locale:'ru-RU'})
 const errors=[]
 page.setDefaultTimeout(18000)
 page.on('pageerror',e=>errors.push(e.message.slice(0,130)))
 const el=s=>page.locator(s).first(),click=s=>el(s).click()
 const screen=async name=>{
  await page.waitForTimeout(400)
  await page.screenshot({path:path.join(output,name+'.png'),scale:'css'})
 }
 const ready=async()=>{
  await page.waitForSelector('#cinema .tools',{timeout:25000})
  await page.waitForSelector('#dawn',{state:'detached'})
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
 }
 try{
  await page.context().route('**/*',route=>{
   const u=new URL(route.request().url())
   return u.origin===new URL(base).origin||['blob:','data:'].includes(u.protocol)?route.continue():route.abort()
  })
  await page.addInitScript(()=>{
   const key='cinema-v2-local'
   if(!localStorage.getItem(key)){
    const c={id:7002,name:'Тестовый сериал',original_name:'Test',media_type:'tv',source:'tmdb'}
    localStorage.setItem(key,JSON.stringify({history:[c]}))
    localStorage.setItem('file_view',JSON.stringify({100:{card:'tv_7002',season:2,episode:3,duration:9,time:3,percent:33,updated:10}}))
   }
   const get=window.fetch.bind(window)
   window.fetch=async(url,opts)=>{
    const target=new URL(url.url||url,location.href)
    if(target.origin!=='https://server.invalid')return get(url,opts)
    if(target.pathname==='/echo')return new Response('MatriX.1')
    if(target.pathname==='/settings')return Response.json({})
    if(target.pathname==='/search/')return Response.json([{Title:'Синтетическое видео',Hash:'a'.repeat(40),Size:20000000,Seed:1,Peer:1}])
    if(target.pathname==='/torrents')return Response.json({file_stats:[{id:1,path:'Test.S02E02.mp4'},{id:2,path:'Test.S02E03.mp4'}]})
    if(target.pathname.startsWith('/stream/')&&target.searchParams.get('index')==='2')return get('./sample.mp4',opts)
    throw Error('Unexpected source')
   }
  })
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await ready()
  await click('nav [data-go=media]')
  await click('.tile[data-key="tv_7002"] .tileOpen')
  await click('.filmHero [data-go=play]')
  await screen('sources')
  await click('[data-pick=server]')
  await click('[data-manual-server]')
  await el('input[aria-label="Адрес Server"]').fill('https://server.invalid')
  assert.ok(await el('[data-remember]').isChecked())
  await click('[data-connect]')
  await click('.sourceUnit [data-go=inspect]')
  await el('select.fileIndex').selectOption('2')
  await screen('server')
  await click('.sourceExtra .secondary.applySource')
  assert.equal(await el('[name=season]').inputValue(),'2')
  assert.equal(await el('[name=episode]').inputValue(),'3')
  await click('.pocketForm [data-save]')
  await el('.pocketWatch').waitFor()
  assert.match(await el('.pocketWatch').innerText(),/2 сезон, 3 серия/)
  await screen('saved')
  const id=await page.evaluate(async()=>{
   const uid=JSON.parse(localStorage['cinema-v2-local-profiles']).main.uid
   return (await IskraShelf.list(uid))[0].file
  })
  const route='./__video/'+id
  const checks=await page.evaluate(async route=>{
   async function check(range){
    const r=await fetch(route,{headers:{Range:'bytes='+range}})
    return [r.status,Array.from(new Uint8Array(await r.arrayBuffer()))]
   }
   return [await check('0-1'),await check('2097146-2097156'),await check('-8'),await check('99100000-')]
  },route)
  assert.deepEqual(checks.map(a=>a[0]),[206,206,206,416])
  assert.deepEqual(checks[1][1],[...media.subarray(2097146,2097157)])
  assert.deepEqual(checks[2][1],[...media.subarray(-8)])
  console.log('Server choice, S02E03 and byte ranges passed')
  const interrupt=await page.evaluate(async()=>{
   const uid=JSON.parse(localStorage['cinema-v2-local-profiles']).main.uid
   const original=(await IskraShelf.list(uid))[0]
   const signal=new AbortController()
   const response=await fetch('./sample.mp4')
   let reason
   try{
    await IskraShelf.download(original,response.body,0,'video/mp4',signal.signal,()=>signal.abort())
   }catch(e){reason=e.name}
   const after=await IskraShelf.list(uid)
   return {reason,stable:after.length===1&&after[0].file===original.file}
  })
  assert.deepEqual(interrupt,{reason:'AbortError',stable:true})
  await click('.pocketAdd')
  await click('[data-pick=file]')
  await el('.pocketFile input').setInputFiles(clip)
  await click('.pocketForm [data-save]')
  await page.waitForFunction(()=>document.querySelectorAll('.pocketWatch').length===2)
  await click('.pocketAdd')
  await click('[data-pick=url]')
  await el('.pocketForm [type=url]').fill('javascript:void(0)')
  await click('.pocketForm [data-play]')
  assert.match(await el('.pocketForm [role=status]').innerText(),/HTTPS/)
  await el('.pocketForm [type=url]').fill(base+'sample.mp4')
  await click('.pocketForm [data-play]')
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>.15)
  await click('#pocketVideo header button')
  console.log('Aborted replacement, local import, rejected URL and online video passed')
  server.close();server.closeAllConnections()
  await page.context().setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await ready()
  assert.equal(await page.evaluate(()=>window.iskraEndpoint),'https://server.invalid')
  await screen('offline')
  const play=()=>page.locator('.pocketWatch').filter({hasText:'Тестовый сериал'}).click()
  await play()
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>3)
  const start=await page.evaluate(()=>document.querySelector('#pocketVideo video').currentTime)
  assert(start<5)
  await page.evaluate(()=>document.querySelector('#pocketVideo video').currentTime=5)
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>5.05)
  await click('#pocketVideo header button')
  await el('#pocketVideo').waitFor({state:'detached'})
  await play()
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>=5)
  await click('#pocketVideo header button')
  const time=await page.evaluate(()=>Lampa.Timeline.view(100,{card:'tv_7002',season:2,episode:3}).time)
  assert(time>=5)
  await page.locator('.pocketItems article').filter({hasText:'Тестовый сериал'}).locator('.pocketMore').click()
  await click('[data-delete]')
  assert.equal(await page.locator('.pocketWatch').count(),2)
  await click('[data-delete]')
  await page.waitForFunction(()=>document.querySelectorAll('.pocketWatch').length===1)
  assert.equal(await page.evaluate(async url=>(await fetch(url)).status,route),404)
  assert.deepEqual(errors,[])
  console.log('Server stopped, offline reload, cross-source resume, seek and deletion passed',output)
 }catch(e){
  console.log('QA:',output,'Errors:',errors)
  await screen('error').catch(()=>{})
  throw e
 }finally{await browser.close();server.closeAllConnections();server.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
