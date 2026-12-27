// Integration test. Two isolated browser profiles, real WebRTC data channels,
// a loopback-only signaling server, and no production data or cloud traffic.
// node devices/test-direct.cjs build/web-<id>/app
const {chromium,devices}=require('playwright')
const {ExpressPeerServer}=require('peer')
const http=require('node:http'),express=require('express')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const clip=process.argv[3]&&path.resolve(process.argv[3])
let ranges=0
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
 host.get('/session.js',(_req,res)=>res.type('js').send('window.iskraDeviceHost=true;'+(clip?'window.iskraEndpoint=location.origin;':'')))
 if(clip){
  const length=fs.statSync(clip).size
  host.get('/search/',(req,res)=>res.json([{Title:'Тестовое видео',Hash:'a'.repeat(40),Seed:11,Size:length,Link:'http://private.invalid/test',Password:'not-shared'}]))
  host.post('/torrents',express.text({type:'*/*'}),(req,res)=>{
   const data=JSON.parse(req.body)
   assert.equal(data.action,'add')
   assert.equal(data.link,'magnet:?xt=urn:btih:'+'a'.repeat(40))
   assert.equal(data.save_to_db,false)
   res.json({file_stats:[{path:'private/folder/clip.mp4',id:1,length},{path:'readme.txt',id:2,length:42}]})
  })
  host.get('/stream/clip.mp4',(req,res)=>{
   assert.equal(req.query.link,'a'.repeat(40));assert.equal(req.query.index,'1')
   assert.match(req.headers.range,/^bytes=\d+-\d+$/)
   ranges++
   res.sendFile(clip)
  })
 }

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
   const p=await browser.newPage({...(pc?{viewport:{width:1240,height:820}}:devices['iPhone 13']),locale:'ru-RU',serviceWorkers:pc||!clip?'block':'allow'})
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
  const guide=os=>pc.locator('#cinemaDialog').screenshot({path:path.join(work,'guide-'+os+'.png'),scale:'css'})
  await pc.locator('[data-short-code]').waitFor()
  await guide('iphone')
  const imageBefore=await pc.locator('.pairRow img').getAttribute('src')
  await pc.locator('[data-os=android]').click()
  assert.match(await pc.locator('.pairGuide').innerText(),/Chrome/)
  assert.equal(await pc.locator('.pairRow img').getAttribute('src'),imageBefore)
  await snap(pc,'android')
  await guide('android')
  await pc.locator('.pairGuide summary').click()
  await pc.locator('.pairGuide details p').filter({hasText:'главный экран'}).waitFor()
  await pc.locator('[data-os=iphone]').click()
  assert.match(await pc.locator('.pairGuide').innerText(),/Safari/)
  await pc.locator('.pairGuide summary').click()
  await pc.locator('.pairGuide details p').filter({hasText:'Поделиться'}).waitFor()
  await pc.waitForFunction(()=>/^\d{4} \d{4}$/.test(document.querySelector('.pairAddress').innerText))
  const short=await pc.locator('.pairAddress').innerText()
  const code=await pc.locator('.pairRow img').getAttribute('data-invitation')
  assert.match(code,/^[a-f0-9]{16}$/)
  const qr=await pc.locator('.pairRow img').screenshot({type:'png'})
  const phone=await page(false)
  await phone.goto(base+'#pair='+code,{waitUntil:'domcontentloaded'})
  await appReady(phone)
  const field=phone.locator('[data-mobile-code]')
  await phone.locator('[data-edit-code]').waitFor()
  assert.equal(await field.isVisible(),false)
  assert(!phone.url().includes(code))
  assert.equal((await field.inputValue()).replaceAll(' ','').toLowerCase(),code)
  await phone.locator('[data-edit-code]').click()
  await phone.locator('.devicePanel input[type=file]').setInputFiles({name:'code.png',mimeType:'image/png',buffer:qr})
  await phone.locator('[data-edit-code]').waitFor()
  assert.equal((await field.inputValue()).replaceAll(' ','').toLowerCase(),code)
  await phone.locator('[data-edit-code]').click()
  await field.fill(short)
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
  console.log('QR, 8-digit lookup, PIN, explicit permission and resume from desktop passed')
  await close(phone)
  if(clip){
   const grant=pc.locator('.pairPeer .watchGrant input')
   if(await grant.isChecked())await grant.uncheck()
   await phone.evaluate(()=>IskraAddress.save('https://previous.invalid',true))
   await phone.locator('nav [data-go=media]').click()
   await phone.locator('.tile[data-key="movie_7001"] .tileOpen').first().click()
   await phone.locator('.filmHero [data-go=play]').click()
   await phone.locator('[data-pick=manual]').waitFor()
   await phone.locator('[data-pick=server]').filter({hasText:'Смотреть через ПК'}).click()
   await phone.locator('#cinemaDialog').filter({hasText:'разрешите просмотр'}).waitFor()
   assert.equal(ranges,0)
   await grant.check()
   await phone.locator('[data-go=retryStream]').click()
   await phone.locator('.sourceUnit [data-go=inspect]').first().click()
   await phone.locator('.sourceExtra [data-go=streamSource],.sourceExtra .primary.applySource').first().waitFor()
   assert.ok(!(await phone.locator('#cinemaDialog').innerText()).includes('private'))
   assert.equal(await phone.evaluate(()=>window.iskraEndpoint),'')
   assert.equal(await phone.evaluate(()=>localStorage.getItem('iskra-server-url')),'https://previous.invalid')
   await snap(phone,'film')
   await phone.locator('.sourceExtra .primary.applySource').first().click()
   await phone.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>(IskraStream.source(v)||v.src).includes('/__linked/')&&v.readyState>=2),null,{timeout:55000})
   const url=await phone.evaluate(()=>{
    const v=[...document.querySelectorAll('video')].find(v=>(IskraStream.source(v)||v.src).includes('/__linked/'))
    if(!IskraStream.source(v))throw Error('Expected the mobile stream')
    v.pause();v.currentTime=Math.min(51,v.duration*.6);return IskraStream.source(v)
   })
   await phone.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>IskraStream.source(v)&&!v.seeking&&v.currentTime>2&&v.readyState>=2),null,{timeout:40000})
   assert.ok(ranges>0)
   const data=fs.readFileSync(clip)
   const checks=await phone.evaluate(async url=>{
    const responses=[]
    for(const range of ['0-1','2097146-2097156','-8','99100000-']){
     const r=await fetch(url,{headers:{Range:'bytes='+range}})
     responses.push([r.status,[...new Uint8Array(await r.arrayBuffer())]])
    }
    return responses
   },url)
   assert.deepEqual(checks.map(r=>r[0]),[206,206,206,416])
   assert.deepEqual(checks[1][1],[...data.subarray(2097146,2097157)])
   assert.deepEqual(checks[2][1],[...data.subarray(-8)])
   const via=await phone.evaluate(async url=>{
    const res=await fetch(url)
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await res.arrayBuffer()))]
   },url)
   assert.deepEqual(via,[...require('node:crypto').createHash('sha256').update(data).digest()])
   await grant.uncheck()
   assert.ok(await phone.evaluate(async url=>{
    try{const r=await fetch(url,{headers:{Range:'bytes=1-4'}});if(!r.ok)return true;await r.arrayBuffer();return false}catch{return true}
   },url))
   console.log('Remote permission, real playback, seek, byte-for-byte video and revocation OK. Requests:',ranges)
   await phone.reload({waitUntil:'domcontentloaded'});await appReady(phone)
   assert.equal(await phone.evaluate(()=>window.iskraEndpoint),'https://previous.invalid')
  }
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
  if(clip){
   await pc.locator('[data-pair=mobile]').click()
   await pc.locator('[data-short-code]').waitFor()
   const second=await pc.locator('[data-short-code]').innerText()
   const guest=await page(false)
   await guest.addInitScript(key=>localStorage.setItem(key,JSON.stringify({history:[
    {id:7002,title:'Ролик',original_title:'Synthetic',media_type:'movie',source:'tmdb'}
   ]})),key)
   await guest.goto(base,{waitUntil:'domcontentloaded'})
   await appReady(guest)
   await guest.locator('nav [data-go=media]').click()
   await guest.locator('.tile[data-key="movie_7002"] .tileOpen').first().click()
   await guest.locator('.filmHero [data-go=play]').click()
   await guest.locator('[data-pick=server]').click()
   await guest.locator('[data-mobile-code]').fill(second)
   await guest.locator('[data-mobile-code]').press('Enter')
   await pc.locator('.pairPin').waitFor()
   assert.equal(await pc.locator('.pairPin').innerText(),await guest.locator('.pairPin').innerText())
   await refresh(pc)
   await guest.locator('.sourceUnit .sourceMain').first().waitFor()
   assert.equal(await guest.locator('.serverSetup').count(),0)
   assert.match(await guest.locator('dialog h2').innerText(),/Ролик/)
   console.log('Pairing from a film resumes the chosen title without a Server form')
   await pc.getByRole('button',{name:'Показать QR'}).click()
  }else await pc.locator('[data-pair=mobile]').click()
  await pc.locator('.pairRow img').waitFor()
  await phone.goto(base+'?rescan#pair='+code,{waitUntil:'domcontentloaded'})
  await appReady(phone)
  const repair=phone.getByRole('button',{name:'Связать заново'})
  await repair.waitFor()
  assert.doesNotMatch(await phone.locator('.devicePanel').innerText(),/Подключено|Проверяем подключение/)
  assert.equal(await pc.locator('.pairPin').count(),0)
  await repair.click()
  assert.equal(await pc.locator('.pairPin').innerText(),await phone.locator('.pairPin').innerText())
  await refresh(pc)
  await synced(phone)
  assert.equal((await read(phone)).playlists.length,2)
  console.log('Internet QR restores a revoked pairing after explicit approval')
 }catch(error){
  for(const [i,p] of profiles.entries()){
   await snap(p,'error'+i).catch(()=>{})
   console.log('Screen',i,await p.locator('#cinemaDialog').innerText({timeout:800}).catch(()=>'-'))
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
