// Run after desktop/Build.ps1 -TestDevices. No traffic is sent to a LAN device.
// A WebKit page sees a non-secure home address, mapped onto the QA loopback server.
const {webkit,devices}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const dir=fs.mkdtempSync(path.resolve('build','phone-test-'))
const profile=path.join(dir,'TestProfile')
const file=name=>path.join(profile,name)
const flag=(name,value='ok')=>fs.writeFileSync(file(name),value)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const local='http://127.0.0.1:18765',testOrigin='http://192.168.0.12:18765'
const exe=path.join(dir,'DeviceTest.exe')
fs.copyFileSync('desktop/bin/DeviceTest.exe',exe)
console.log('QA:',dir)
const host=spawn(exe,[],{windowsHide:true,cwd:dir})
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
 const browser=await webkit.launch({headless:true})
 try{
  const page=await browser.newPage({...devices['iPhone 13'],locale:'ru-RU'})
  page.setDefaultTimeout(17000)
  page.on('pageerror',e=>console.warn('Page error:',e.message))
  let requests=0
  await page.route('**/*',async route=>{
   try{
   const req=route.request(),url=new URL(req.url())
   if(url.protocol==='blob:'||url.protocol==='data:')return route.continue()
   if(url.origin!==testOrigin){
    if(req.resourceType()==='script'||url.hostname.startsWith('192.168.'))return route.abort()
    return route.continue()
   }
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
  await page.goto(testOrigin+'/#pair',{waitUntil:'domcontentloaded'})
  const waitFor=text=>page.locator('.pairStatus').filter({hasText:text}).waitFor()
  await page.waitForSelector('.devicePanel .primary')
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await page.evaluate(()=>window.isSecureContext),false)
  assert.equal(await page.locator('.devicePanel input').count(),0)
  assert.equal(requests,0)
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
  console.log('Matching codes and approval, PC → WebKit OK')
  await page.screenshot({scale:'css',path:file('iphone-linked.png')})
  await page.locator('dialog .cancel').tap()
  await page.locator('nav [data-go=playlists]').tap()
  await page.locator('[data-go=newList]').first().tap()
  await page.locator('dialog[open] input').first().fill('С iPhone')
  await page.locator('[data-go=makeList]').tap()
  await until('received')
  console.log('WebKit → PC via automatic sync OK')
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
  flag('denied')
  await until('complete')
  await assert.rejects(fetch(local))
  console.log('Reconnection, revocation and service shutdown OK')
 }finally{await browser.close()}
}
check().catch(async err=>{
 console.error(err)
 if(fs.existsSync(profile))flag('abort')
 await wait(900)
 if(host.exitCode===null)host.kill()
 process.exitCode=1
})
