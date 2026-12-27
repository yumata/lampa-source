// A Windows profile and an iPhone with WebRTC unavailable. All requests are intercepted.
// node devices/test-pairing.cjs build/web-<id>/app
const {chromium,webkit,devices}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const work=fs.mkdtempSync(path.resolve('build','pairing-'))
const pc='http://localhost:8181',app='https://mobile.invalid',home='http://192.168.0.12:18765'
const desktop=path.resolve('build/iskra'),site=path.resolve(process.argv[2])
const errors=[]
async function setup(page,host){
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(30000)
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(['blob:','data:'].includes(url.protocol))return route.continue()
  if(![app,pc,home].includes(url.origin))return route.abort()
  const name=url.pathname.slice(1)||'index.html'
  if(url.origin===home&&name==='sync'){
   const reply=await host.evaluate(body=>window.iskraHandle(body),req.postData())
   return route.fulfill({json:reply})
  }
  if(name==='session.js'&&url.origin!==app){
   const body=url.origin===pc?'window.iskraDeviceHost=true':"window.iskraPlatform='web';window.iskraHome=location.origin;window.iskraHomeKind='pc'"
   return route.fulfill({body,contentType:'application/javascript'})
  }
  const dir=url.origin===app?site:desktop,file=path.resolve(dir,name)
  if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort()
  return route.fulfill({path:file})
 })
 await page.addInitScript(()=>{
  Object.defineProperty(window,'RTCPeerConnection',{value:undefined})
  if(location.hostname!=='localhost')return
  const hooks=[]
  const post=(devices,value)=>setTimeout(()=>hooks.forEach(fn=>fn({data:{devices,value}})),5)
  window.chrome.webview={
   addEventListener(name,fn){if(name==='message')hooks.push(fn)},
   postMessage(msg){
    if(msg==='devices:networks')post('networks',{'192.168.0.12':'Home'})
    if(msg==='devices:stop')post('stopped')
   }
  }
  window.launches=[];window.failBind=true
  window.open=url=>{
   window.launches.push(url)
   if(url.endsWith('/devices/open/192.168.0.12'))post(window.failBind?'bindFailed':'ready','http://192.168.0.12:18765')
  }
 })
}
async function ready(p,url){
 await p.goto(url,{waitUntil:'domcontentloaded'})
 await p.waitForSelector('#cinema .tools')
 await p.waitForSelector('#dawn',{state:'detached'})
}
async function test(){
 console.log(work)
 const chrome=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME})
 const safari=await webkit.launch()
 try{
  const host=await chrome.newPage({viewport:{width:1300,height:825},locale:'ru-RU'})
  const mobile=await safari.newPage({...devices['iPhone 13'],locale:'ru-RU',serviceWorkers:'block'})
  const click=s=>host.locator(s).first().click()
  const shot=async(selector,name)=>{
   await host.mouse.move(10,10)
   await host.locator(selector).screenshot({animations:'disabled',path:path.join(work,name+'.png')})
  }
  await setup(host);await setup(mobile,host)
  await ready(host,pc)
  await click('.tools [data-go=profile]')
  await host.locator('.profilePrefs').waitFor()
  assert.equal(await host.locator('.prefRow').count(),4)
  await shot('.profilePrefs','profile')
  await click('.previewPanel')
  await shot('dialog','preview')
  assert(await host.locator('.prefPicker button').evaluateAll(items=>items.every(x=>x.scrollWidth<=x.clientWidth+1)))
  for(const val of ['local','off','all']){
   await click('[data-go=previewSetting][data-val='+val+']')
   assert.equal(await host.evaluate(()=>JSON.parse(localStorage['cinema-v2-local']).preview),val)
   if(val!=='all')await click('.previewPanel')
  }
  await click('.choosePlayer')
  await shot('dialog','player')
  await click('[data-go=playerSetting][data-val=vlc]')
  assert.match(await host.locator('.choosePlayer').innerText(),/VLC/)
  await click('[data-val=friends]')
  await shot('dialog','friends')
  await click('[data-val=invite]')
  await host.locator('dialog [data-arg=public]').waitFor()
  await click('dialog .cancel')
  await click('.profilePrefs [data-go=devices]')
  await host.locator('[data-pair=start]').waitFor()
  assert.equal(await host.locator('.devicePanel .primary').getAttribute('data-pair'),'start')
  await shot('dialog','devices')
  await click('[data-pair=mobile]')
  await host.locator('.pairStatus').filter({hasText:/WebRTC|прям/}).waitFor()
  assert.deepEqual(await host.evaluate(()=>window.launches),[])
  await click('[data-pair=start]')
  await host.locator('.pairStatus').filter({hasText:'порт 18765'}).waitFor()
  assert.equal(await host.locator('.pairRow img').count(),0)
  await host.evaluate(()=>window.failBind=false)
  await click('[data-pair=start]')
  await host.locator('.pairRow img').waitFor()
  await host.locator('.pairProgress').filter({hasText:'Сервер запущен'}).waitFor()
  assert.match(await host.locator('[data-pair-time]').innerText(),/Wi-Fi · [0-5]:\d{2}/)
  assert.equal(await host.locator('.pairAddress').innerText(),new URL(home).host)
  const qr=await host.locator('.pairRow img').screenshot({type:'png'})
  await shot('dialog','wifi')
  await click('[data-os=android]')
  await shot('dialog','wifi-android')
  console.log('Profile settings, consent and explicit Wi-Fi fallback OK')
  await ready(mobile,app+'/#pair=abcdabcdabcdabcd')
  const submit=()=>mobile.locator('.devicePanel .primary').first().tap()
  await submit()
  await mobile.locator('[data-scan]').filter({hasText:'по Wi-Fi'}).waitFor()
  await mobile.screenshot({path:path.join(work,'fallback.png'),scale:'css'})
  await mobile.locator('.devicePanel input[type=file]').setInputFiles({name:'wifi.png',mimeType:'image/png',buffer:qr})
  const link=mobile.locator('[data-home-link]')
  await link.waitFor().catch(async e=>{console.log(await mobile.locator('dialog').innerText(),errors);throw e})
  assert.equal(await link.getAttribute('href'),home+'/#pair')
  await link.tap()
  await mobile.waitForSelector('.devicePanel .primary')
  await mobile.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await mobile.locator('.devicePanel input').count(),0)
  await submit()
  const pin=await host.locator('.pairPin').innerText()
  assert.equal(pin,await mobile.locator('.pairPin').innerText())
  await click('.devicePanel .primary')
  await mobile.locator('.pairStatus').filter({hasText:'Обновлено'}).waitFor()
  await mobile.locator('dialog[open] .cancel').tap()
  await mobile.waitForSelector('dialog[open]',{state:'detached'})
  await mobile.evaluate(()=>{location.hash='#pair'})
  await mobile.locator('.devicePanel').filter({hasText:'Подключено'}).waitFor()
  assert.equal(await host.locator('.pairPin').count(),0)
  assert.deepEqual(errors,[])
  console.log('Internet QR failure → scan actual Wi-Fi QR → WebKit local page → confirmed PIN and sync OK')
 }finally{await chrome.close();await safari.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
