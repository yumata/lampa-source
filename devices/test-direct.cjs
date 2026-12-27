// Integration test. Two isolated browser profiles, real WebRTC data channels,
// a loopback-only signaling server, and no production data or cloud traffic.
// node devices/test-direct.cjs build/web-<id>/app
const {chromium,devices}=require('playwright')
const {ExpressPeerServer}=require('peer')
const http=require('node:http'),express=require('express')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const app=express(),server=http.createServer(app)
const pcDir=path.resolve('build/iskra'),webDir=path.resolve(process.argv[2])
const pcOrigin='http://localhost:8181'
const work=fs.mkdtempSync(path.resolve('build','direct-test-'))
const key='cinema-v2-local'
async function run(){
 const signal=ExpressPeerServer(server,{path:'/'})
 app.use('/signal',signal)
 app.use('/ISKRA',express.static(webDir))
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const port=server.address().port,base='http://127.0.0.1:'+port+'/ISKRA/'
 const host=express()
 host.get('/session.js',(_req,res)=>res.type('js').send('window.iskraDeviceHost=true;'))
 host.use(express.static(pcDir))
 const desktop=await new Promise((resolve,reject)=>{const instance=host.listen(8181,'127.0.0.1',()=>resolve(instance));instance.on('error',reject)})
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME,args:['--mute-audio']})
 const appReady=async p=>{
  await p.waitForSelector('#cinema .tools',{timeout:25000})
  await p.waitForSelector('#dawn',{state:'detached'})
 }
 const snap=async(p,name)=>{
  await p.waitForTimeout(300)
  await p.screenshot({path:path.join(work,name+'.png'),scale:'css'})
 }
 const profiles=[]
 try{
  async function page(pc,isNew=true){
   const p=await browser.newPage({...(pc?{viewport:{width:1240,height:820}}:devices['iPhone 13']),locale:'ru-RU',serviceWorkers:'block'})
   profiles.push(p)
   p.setDefaultTimeout(16000)
   p.on('pageerror',e=>console.error('Page:',e.stack?.slice(0,440)))
   await p.addInitScript(({pc,port,key,isNew})=>{
    if(!localStorage.getItem(key)&&pc&&isNew){
     const card={id:7001,title:'Тестовое видео',original_title:'Synthetic',media_type:'movie',source:'tmdb'}
     localStorage.setItem(key,JSON.stringify({history:[card],playlists:[{name:'На ПК',items:[card]}]}))
     localStorage.setItem('file_view',JSON.stringify({'341':{card:'movie_7001',duration:200,time:56,percent:28,updated:100}}))
    }
    let constructor
    Object.defineProperty(window,'Peer',{
     configurable:true,get:()=>constructor,
     set(Ctor){constructor=class extends Ctor{
      constructor(id,opts){super(id,{...opts,host:'127.0.0.1',port,secure:false,path:'/signal',config:{iceServers:[]}})}
     }}
    })
    if(pc){
     let listeners=[]
     window.chrome.webview={
      addEventListener(name,receive){if(name==='message')listeners.push(receive)},
      postMessage(message){
       if(message==='devices:networks')setTimeout(()=>listeners.forEach(fn=>fn({data:{devices:'networks',value:{'192.168.0.10':'Test'}}})),10)
      }
     }
    }
   },{pc,port,key,isNew})
   await p.route('**/*',async r=>{
    const url=new URL(r.request().url())
    if(url.hostname==='127.0.0.1'&&url.port===String(port)||['blob:','data:'].includes(url.protocol))return r.continue()
    if(pc&&url.origin===pcOrigin)return r.continue()
    return r.abort()
   })
   return p
  }
  const pc=await page(true)
  await pc.goto(pcOrigin+'/',{waitUntil:'domcontentloaded'})
  await appReady(pc)
  const devicesButton=p=>p.locator('#cinema .tools [data-go=devices]').click()
  const close=p=>p.locator('#cinemaDialog .cancel').click()
  const refresh=p=>p.locator('.devicePanel .primary').click()
  const synced=p=>p.locator('.pairStatus').filter({hasText:'Обновлено'}).waitFor()
  const read=p=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  await devicesButton(pc)
  await snap(pc,'desktop')
  await pc.locator('[data-pair=mobile]').click()
  await pc.locator('.pairRow img').waitFor()
  await snap(pc,'invitation')
  const code=(await pc.locator('.pairAddress').innerText()).replaceAll(' ','').toLowerCase()
  assert.match(code,/^[a-f0-9]{16}$/)
  const qr=await pc.locator('.pairRow img').screenshot({type:'png'})
  const phone=await page(false)
  await phone.goto(base+'#pair='+code,{waitUntil:'domcontentloaded'})
  await appReady(phone)
  const field=phone.locator('[data-mobile-code]')
  await field.waitFor()
  assert(!phone.url().includes(code))
  assert.equal((await field.inputValue()).replaceAll(' ','').toLowerCase(),code)
  await field.fill('')
  await phone.locator('.devicePanel input[type=file]').setInputFiles({name:'code.png',mimeType:'image/png',buffer:qr})
  await phone.locator('.pairStatus').filter({hasText:'распознан'}).waitFor()
  assert.equal((await field.inputValue()).replaceAll(' ','').toLowerCase(),code)
  await snap(phone,'pairing')
  await refresh(phone)
  await pc.locator('.pairPin').waitFor()
  assert.equal(await pc.locator('.pairPin').innerText(),await phone.locator('.pairPin').innerText())
  assert(!(await read(phone)).playlists.length)
  await snap(phone,'confirm')
  await refresh(pc)
  await synced(phone)
  assert.equal((await read(phone)).playlists[0].name,'На ПК')
  assert.equal(await phone.evaluate(()=>Lampa.Timeline.view(899,{card:'movie_7001'}).time),56)
  console.log('QR, PIN, explicit permission and resume from desktop passed')
  await close(phone)
  await phone.locator('nav [data-go=playlists]').click()
  await phone.locator('[data-go=newList]').first().click()
  await phone.locator('dialog[open] input').first().fill('С телефона')
  await phone.locator('[data-go=makeList]').click()
  await pc.waitForFunction(key=>JSON.parse(localStorage[key]).playlists.some(x=>x.name==='С телефона'),key)
  await pc.evaluate(()=>Lampa.Timeline.view(341,{card:'movie_7001'}).handler(50,100,200))
  await phone.waitForFunction(()=>Lampa.Timeline.view(899,{card:'movie_7001'}).time===100)
  console.log('Two-way sync and immediate progress updates passed')
  await pc.reload({waitUntil:'domcontentloaded'})
  await appReady(pc)
  await devicesButton(pc)
  await pc.locator('.pairStatus').filter({hasText:'включена'}).waitFor()
  await phone.reload({waitUntil:'domcontentloaded'})
  await appReady(phone)
  await devicesButton(phone)
  await synced(phone)
  assert.equal(await pc.locator('.pairPin').count(),0)
  console.log('Remembered pairing after both clients restart passed')
  await pc.locator('.pairPeer button').click()
  await pc.locator('[data-pair=mobile]').waitFor()
  await refresh(phone)
  await phone.locator('.pairStatus').filter({hasText:/недоступно|Нет доступа/}).waitFor()
  assert.equal((await read(phone)).playlists.length,2)
  console.log('Revocation preserves the phone’s own copy. QA:',work)
 }catch(error){
  for(const [i,p] of profiles.entries()){
   await snap(p,'error'+i).catch(()=>{})
   console.log('Screen',i,await p.locator('.devicePanel').innerText({timeout:800}).catch(()=>'-'))
  }
  console.error(work)
  throw error
 }finally{
  await browser.close()
  desktop.closeAllConnections();desktop.close()
  server.closeAllConnections();server.close()
 }
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
