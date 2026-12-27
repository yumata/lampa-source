const {chromium}=require('playwright')
const path=require('path'),fs=require('fs'),assert=require('assert')
const root=path.resolve('build/iskra')
const cp=require('node:child_process'),{once}=require('node:events')
;(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,chromiumSandbox:true,args:['--mute-audio']})
try{
async function open(mode,width=1280,height=720,options={}){
 const p=await browser.newPage({viewport:{width,height},locale:'ru-RU',hasTouch:mode==='phone'})
 const base='http://localhost:8181/'
 await p.route('**/*',async r=>{
  const url=new URL(r.request().url())
  if(url.origin==='http://localhost:8181'){
   const name=decodeURIComponent(url.pathname.slice(1))||'index.html'
   if(name==='session.js')return r.fulfill({body:'window.iskraPlatform="'+mode+'";',contentType:'application/javascript'})
   const file=path.resolve(root,name)
   if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file})
   return r.fulfill({status:404,body:''})
  }
  if(r.request().resourceType()==='script')return r.abort()
  return r.continue()
 })
 p.on('pageerror',e=>console.warn(e.message))
 await p.goto(base+(options.hash||''),{waitUntil:'domcontentloaded'})
 p.setDefaultTimeout(8500)
 await p.waitForSelector('#cinema .tools',{timeout:23000})
 await p.waitForSelector('#dawn',{state:'detached'})
 return p
}
 const tv=await open('tv')
 const phone=await open('phone',390,844)
 const java=cp.spawn(process.env.JAVA_HOME?path.join(process.env.JAVA_HOME,'bin','java'):'java',['-cp',['build','build/nanohttpd-2.3.1.jar'].join(path.delimiter),'app.iskra.HomeTest'],{stdio:['pipe','pipe','inherit'],windowsHide:true})
 const rl=require('readline').createInterface({input:java.stdout})
 try{
 await Promise.race([once(rl,'line'),once(java,'exit').then(()=>{throw Error('Test server stopped')})])
 const api='http://127.0.0.1:18765'
 let res=await fetch(api+'/session.js',{headers:{'accept-encoding':'identity'}});assert.match(await res.text(),/iskraHome/)
 res=await fetch(api+'/sync',{method:'POST',headers:{'accept-encoding':'identity',Origin:'http://other.test'},body:'{}'});await res.text();assert.equal(res.status,403)
 res=await fetch(api+'/../android/build.ps1');await res.text();assert.equal(res.status,404)
 console.log('Java session/invalid origin/missing file passed')
 rl.on('line',async data=>{
  try{
   let result=await tv.evaluate(x=>window.iskraHandle(x),data)
   if(result.error)console.log('API',result.error)
   java.stdin.write(JSON.stringify(result)+'\n')
  }catch{}
 })
 await phone.route('http://192.168.0.12:18765/sync',async r=>{
  try{
  const result=await fetch(api+'/sync',{method:'POST',body:r.request().postData(),headers:{'accept-encoding':'identity',Origin:'http://localhost:8181'}})
  await r.fulfill({status:result.status,body:await result.text(),headers:{'Access-Control-Allow-Origin':'http://localhost:8181'}})
  }catch{}
 })
 tv.on('dialog',d=>d.accept('http://192.168.0.12:18765'))
 const dev=p=>p.locator('[data-go=devices]').first().click()
 const btn=(p,name)=>p.locator('.devicePanel button').filter({hasText:name}).first().click()
 const state=p=>p.evaluate(()=>JSON.parse(localStorage['cinema-v2-local']||'{}'))
 await tv.waitForSelector('.heroActions button:visible',{timeout:24000})
 const pinFilm=async p=>{
  await p.locator('.heroActions [data-go=laterToggle]').click()

 }
 await pinFilm(tv)
 await dev(tv); await btn(tv,'QR по Wi-Fi');await tv.waitForSelector('.pairRow img')

 await dev(phone)
 await phone.locator('.devicePanel [data-mobile-code]').waitFor()
 await btn(phone,'Подключиться по IP')
 const parts=phone.locator('.ipEntry input')
 assert.equal(await parts.count(),4)
 await parts.nth(2).fill('0')
 await parts.nth(2).press('Enter')
 assert.equal(await parts.nth(3).evaluate(el=>el===document.activeElement),true)
 await parts.nth(3).fill('12')
 await btn(phone,'Подключить')
 await tv.waitForSelector('.pairPin',{timeout:5000}).catch(async e=>{console.log(await phone.locator('.pairStatus').textContent());throw e})
 const code=await tv.locator('.pairPin').textContent()
 assert.equal(await phone.locator('.pairPin').textContent(),code)

 await tv.keyboard.press('ArrowRight');await tv.keyboard.press('Enter')
 await phone.waitForSelector('.pairStatus:text("Обновлено")')
 const films=Object.keys((await state(tv)).later)
 assert(films.length>0);assert((await state(phone)).later[films[0]])
 console.log('TV to phone OK')
 await phone.locator('#cinemaDialog .cancel').click()
 await phone.locator('nav [data-go=playlists]').click()
 await phone.locator('[data-go=newList]').first().click()
 const fields=phone.locator('dialog[open] input')
 await fields.first().fill('Test 2026')
 await phone.locator('dialog[open] .primary').first().click()
 await phone.waitForTimeout(250)
 await dev(phone);await btn(phone,'Обновить')
 await tv.waitForFunction(()=>JSON.parse(localStorage['cinema-v2-local']).playlists.some(x=>x.name==='Test 2026'),null,{timeout:4000})
 console.log('Phone to TV OK')
 await phone.reload({waitUntil:'domcontentloaded'})
 await phone.waitForSelector('#cinema [data-go=devices]')
 await dev(phone)
 await phone.waitForSelector('.pairStatus:text("Обновлено")')
 assert.equal(await tv.locator('.pairPin').count(),0)
 console.log('Reconnected without a new PIN')
 await btn(tv,'Отключить')
 await btn(phone,'Обновить')
 await phone.waitForSelector('.pairStatus:text("Нет доступа")')
 console.log('Revocation OK')
 }finally{java.kill();rl.close()}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
