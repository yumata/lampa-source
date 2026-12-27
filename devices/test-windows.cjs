// Run after desktop/Build.ps1 -TestDevices. No traffic is sent to a LAN device.
// A WebKit page sees a non-secure home address, mapped onto the QA loopback server.
// --video <path> tests a 96s 480px H.264/AAC MP4 over the home connection.
// --published opts into WebRTC between a QA WebView2 and the public PWA.
const {webkit,chromium,devices}=require('playwright')
const live=process.argv.includes('--published')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const dir=fs.mkdtempSync(path.resolve('build','phone-test-'))
const profile=path.join(dir,'TestProfile')
const file=name=>path.join(profile,name)
const flag=(name,value='ok')=>fs.writeFileSync(file(name),value)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const local='http://127.0.0.1:18765',testOrigin='http://192.168.1.123:18765'
const exe=path.join(dir,'DeviceTest.exe')
fs.copyFileSync('desktop/bin/DeviceTest.exe',exe)
console.log('QA:',dir)
const clip=process.argv.includes('--video')&&path.resolve(process.argv[process.argv.indexOf('--video')+1])
let fake,ranges=0,bytes=0,add=0,search=0
if(clip){
 const http=require('node:http')

 const size=fs.statSync(clip).size

 fake=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:18090')
  res.setHeader('Access-Control-Allow-Origin','http://localhost:8181')
  res.setHeader('Access-Control-Expose-Headers','Content-Range')
  res.setHeader('Access-Control-Allow-Headers','Range, Content-Type')
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
  res.setHeader('Cache-Control','no-store')
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
  if(req.url==='/echo')return res.end('MatriX.151')
  if(url.pathname==='/search/'){search++;return res.end(JSON.stringify([{Title:'Тестовый ролик 96 секунд',Hash:'d'.repeat(40),Seed:7,Size:size}]))}
  if(url.pathname==='/torrents'){add++;return res.end(JSON.stringify({file_stats:[{id:1,path:'QA/clip.mp4',length:size}]}))}
  if(url.pathname==='/stream/clip.mp4'&&url.searchParams.get('link')==='d'.repeat(40)&&url.searchParams.get('index')==='1'){
   const m=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range||'')
   assert(m)
   const start=+m[1],end=+m[2]
   assert(start>=0&&end>=start&&end<size&&end-start<384*1024)
   ranges++;bytes+=end-start+1
   res.writeHead(206,{'Accept-Ranges':'bytes','Content-Type':'video/mp4','Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+size})
   return fs.createReadStream(clip,{start,end}).pipe(res)
  }
  res.writeHead(404);res.end()
 })
 fake.on('error',err=>{console.error(err.message);process.exit(1)})
 fake.listen(18090,'127.0.0.1')
}
const host=spawn(exe,live?['--published']:[],{windowsHide:true,cwd:dir})
host.on('error',err=>console.error(err))
async function until(name){
 for(let i=0;i<220;i++){
  if(fs.existsSync(file('error.txt')))throw Error(fs.readFileSync(file('error.txt'),'utf8'))
  if(fs.existsSync(file(name)))return
  if(host.exitCode!==null)throw Error('Host exited before '+name)
  await wait(200)
 }
 throw Error('Timeout: '+name)
}
async function check(){
 await until('ready')
 console.log('WebView2 opened QR after a real button click')
 const browser=clip?await chromium.launch({executablePath:process.env.CHROME,headless:true,chromiumSandbox:true,args:['--mute-audio']}):await webkit.launch({headless:true})
 try{
  const page=await browser.newPage({...devices['iPhone 13'],locale:'ru-RU'})
  page.setDefaultTimeout(17000)
  page.on('pageerror',e=>console.warn('Page error:',e.message))
  let requests=0
  await page.route('**/*',async route=>{
   try{
   const req=route.request(),url=new URL(req.url())
   if(url.protocol==='blob:'||url.protocol==='data:')return route.continue()
   if(url.origin!==testOrigin)return route.abort()
   assert(!url.pathname.includes('peerjs'))
   const isSync=url.pathname==='/sync'
   if(isSync){
    assert.equal(req.headers().origin,testOrigin)
    requests++
   }
   const res=await fetch(local+url.pathname+url.search,{method:req.method(),headers:isSync?{'Origin':local,'Content-Type':req.headers()['content-type']}:{},body:req.postDataBuffer()||undefined})
   if(isSync)assert.equal(res.status,200)
   await route.fulfill({status:res.status,body:Buffer.from(await res.arrayBuffer()),contentType:res.headers.get('content-type')||'application/octet-stream'})
   }catch(e){console.warn('Resource failed',e.message);await route.abort().catch(()=>{})}
  })
  if(clip){
   await page.addInitScript(()=>{
    if(!localStorage.getItem('cinema-v2-local'))localStorage.setItem('cinema-v2-local',JSON.stringify({history:[{id:7001,title:'Ролик',original_title:'QA',media_type:'movie',source:'tmdb'}]}))
   })
  }
  await page.addInitScript(()=>{
   Object.defineProperty(window,'RTCPeerConnection',{value:undefined})
   Object.defineProperty(window,'WebSocket',{value:undefined})
  })
  await page.goto(testOrigin+'/#pair',{waitUntil:'domcontentloaded'})
  const waitFor=text=>page.locator('.pairStatus').filter({hasText:text}).waitFor()
  await page.waitForSelector('.devicePanel .primary')
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await page.evaluate(()=>window.isSecureContext),false)
  assert.equal(await page.locator('.devicePanel input').count(),0)
  assert.equal(requests,0)
  await until('page')
  await page.screenshot({scale:'css',path:file('iphone.png')})
  await page.locator('.devicePanel .primary').tap()
  const code=await page.locator('.pairPin').innerText()
  assert.match(code,/^\d{6}$/)
  assert(!await page.evaluate(()=>localStorage['cinema-v2-local']?.includes('С компьютера')))
  await page.screenshot({scale:'css',path:file('iphone-pin.png')})
  flag('code',code)
  await waitFor('Обновлено')
  const names=()=>page.evaluate(()=>JSON.parse(localStorage['cinema-v2-local']).playlists.map(x=>x.name))
  assert((await names()).includes('С компьютера'))
  console.log('Matching codes and approval, PC → phone OK')
  await page.screenshot({scale:'css',path:file('iphone-linked.png')})
  await page.locator('dialog .cancel').tap()
  if(clip){
   const one=s=>page.locator(s).first()
   await one('nav [data-go=media]').click()
   await one('.tile[data-key="movie_7001"] .tileOpen').click()
   await one('.filmHero [data-go=play]').click()
   assert.equal(await page.locator('.serverSetup').count(),0)
   await one('.sourceUnit .sourceMain').click()
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>IskraStream.source(v)&&v.currentTime>.15&&v.readyState>=2),null,{timeout:18000})
   const stats=await page.evaluate(()=>{
    const v=[...document.querySelectorAll('video')].find(v=>IskraStream.source(v))
    const s={time:v.currentTime,duration:v.duration,width:v.videoWidth,audio:v.webkitAudioDecodedByteCount,noIP:!window.iskraEndpoint}
    v.currentTime=75;return s
   })
   assert(stats.noIP&&stats.width===480&&stats.duration>=95&&stats.audio>0)
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>IskraStream.source(v)&&!v.seeking&&v.currentTime>75.15&&v.readyState>=2),null,{timeout:18000})
   assert(ranges>0&&search&&add)
   console.log('Home network play and 75s seek OK',stats,{ranges,bytes,size:fs.statSync(clip).size})
   await page.screenshot({path:file('home-playback.png'),scale:'css'})
   await page.reload({waitUntil:'domcontentloaded'})
   await page.waitForSelector('#dawn',{state:'detached'})
  }
  await page.locator('nav [data-go=playlists]').tap()
  await page.locator('[data-go=newList]').first().tap()
  await page.locator('dialog[open] input').first().fill('С iPhone')
  await page.locator('[data-go=makeList]').tap()
  await until('received')
  console.log('Phone → PC via automatic sync OK')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForSelector('#cinema [data-go=devices]')
  await page.locator('#cinema [data-go=devices]').tap()
  await waitFor('Обновлено')
  assert.deepEqual((await names()).sort(),['С iPhone','С компьютера'].sort())
  flag('reconnected')
  await until('closed')
  await assert.rejects(fetch(local))
  flag('restart')
  await until('resumed')
  await page.locator('.devicePanel .primary').tap()
  await waitFor('Обновлено')
  flag('paired')
  console.log('Restart of host page closes port and preserves trusted device')
  await until('revoked')
  await page.locator('.devicePanel .primary').tap()
  await waitFor('Нет доступа')
  assert.doesNotMatch(await page.locator('.devicePanel').innerText(),/Подключено|Проверяем подключение/)
  flag('denied')
  await page.goto(testOrigin+(clip?'/?rescan':'/?rescan#pair'),{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#dawn',{state:'detached'})
  await waitFor('Нет доступа')
  assert.doesNotMatch(await page.locator('.devicePanel').innerText(),/Подключено|Проверяем подключение/)
  await page.screenshot({scale:'css',path:file('iphone-repair.png')})
  await page.getByRole('button',{name:'Связать заново'}).tap()
  const renewal=await page.locator('.pairPin').innerText()
  assert.match(renewal,/^\d{6}$/)
  flag('renew',renewal)
  await waitFor('Обновлено')
  assert.match(await page.locator('.devicePanel').innerText(),/Подключено/)
  assert.deepEqual((await names()).sort(),['С iPhone','С компьютера'].sort())
  flag('restored')
  console.log('QR reopened with stale access, fresh code approved, both playlists preserved')
  await until('complete')
  await assert.rejects(fetch(local))
  console.log('Reconnection, revocation and service shutdown OK')
 }catch(e){
  console.error(await browser.contexts()[0]?.pages()[0]?.locator('dialog').innerText({timeout:1000}).catch(()=>''))
  throw e
 }finally{await browser.close()}
}
async function publishedTest(){
 // Opt in explicitly. No user profile, files or video. Only two new QA profiles.
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,chromiumSandbox:true,args:['--mute-audio']})
 try{
  await until('ready')
  const pair=fs.readFileSync(file('invitation'),'utf8').replaceAll(' ','').toLowerCase()
  assert.match(pair,/^[a-f0-9]{16}$/)
  const page=await browser.newPage({...devices['iPhone 13'],locale:'ru-RU'})
  page.setDefaultTimeout(26000)
  await page.goto('https://cyberrat-blip.github.io/ISKRA/#pair='+pair,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#dawn',{state:'detached'})
  const field=page.locator('[data-mobile-code]')
  assert.equal((await field.inputValue()).replaceAll(' ','').toLowerCase(),pair)
  await page.locator('.devicePanel .primary').tap()
  const code=await page.locator('.pairPin').innerText()
  assert.match(code,/^\d{6}$/)
  assert(!await page.evaluate(()=>localStorage['cinema-v2-local']?.includes('С компьютера')))
  flag('code',code)
  await page.locator('.pairStatus').filter({hasText:'Обновлено'}).waitFor()
  assert(await page.evaluate(()=>JSON.parse(localStorage['cinema-v2-local']).playlists.some(x=>x.name==='С компьютера')))
  await page.locator('dialog .cancel').tap()
  await page.locator('nav [data-go=playlists]').tap()
  await page.locator('[data-go=newList]').first().tap()
  await page.locator('dialog[open] input').first().fill('С iPhone')
  await page.locator('[data-go=makeList]').tap()
  await until('received')
  await until('complete')
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
  await page.context().setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForSelector('#cinema .tools')
  await page.waitForSelector('#dawn',{state:'detached'})
  await page.locator('nav [data-go=playlists]').tap()
  await page.locator('#cinema main').getByText('С компьютера',{exact:true}).first().waitFor()
  await page.screenshot({scale:'css',path:file('after-shutdown.png')})
  console.log('WebView2 ↔ Pages paired. Both test playlists persisted with the PC closed and the web app offline.')
 }finally{await browser.close()}
}

const run=live?publishedTest:check
run().finally(()=>fake?.close()).catch(async err=>{
 console.error(err)
 if(fs.existsSync(profile))flag('abort')
 await wait(900)
 if(host.exitCode===null)host.kill()
 process.exitCode=1
})
