// Smoke-test the desktop UI against a synthetic library and a local catalogue.
const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const work=fs.mkdtempSync(path.resolve('build','shelf-'))
const desktop=path.resolve('build/iskra'),origin='http://localhost:8181'
const data=Array.from({length:65},(_,i)=>({
 id:1000+i,media_type:'movie',title:['Дорога домой','В поисках света','Ночь над океаном','Старый маяк','Море и ветер','На краю света'][i%6],
 release_date:'2025-07-14',overview:'На небольшом острове хранитель старого маяка находит письмо. Чтобы узнать, кто его отправил, ему придётся отправиться в море.',genre_ids:[18,12],vote_average:8.1,
 poster_path:'/test-'+i+'.jpg',backdrop_path:'/test-'+i+'.jpg'
}))
const errors=[]
async function run(){
 console.log(work)
 const b=await chromium.launch({executablePath:process.env.CHROME,chromiumSandbox:true,headless:true})
 const p=await b.newPage({viewport:{width:1300,height:835},locale:'ru-RU'})
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(12800)
 try{
 await p.route('**/*',async r=>{
  const url=new URL(r.request().url())
  if(url.protocol==='data:'||url.protocol==='blob:')return r.continue()
  if(url.pathname.endsWith('/session.js'))return r.fulfill({body:'window.iskraDeviceHost=true;window.iskraServer=false;window.iskraUpdateTarget="win-x64";',contentType:'application/javascript'})
  if(url.hostname==='api.github.com'){
   const name='ISKRA-Devices-5.10.0-win-x64.exe'
   return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[{tag_name:'v5.10.0',assets:[{
    name,state:'uploaded',size:2048,digest:'sha256:'+'a'.repeat(64),browser_download_url:'https://github.com/CyberRat-blip/ISKRA/releases/download/v5.10.0/'+name
   }]}]})
  }
  if(url.origin!==origin)return r.abort()
  const f=path.resolve(desktop,url.pathname.slice(1)||'index.html')
  if(!f.startsWith(desktop+path.sep)||!fs.existsSync(f))return r.abort()
  return r.fulfill({path:f})
 })
 await p.addInitScript(data=>{
  const hooks=[]
  window.chrome.webview={
   addEventListener(name,fn){if(name==='message')hooks.push(fn)},
   postMessage(){}
  }
  window.postFixture=data=>hooks.forEach(fn=>fn({data}))
  localStorage.setItem('cinema-v2-local',JSON.stringify({playlists:[{name:'Вечер кино',items:data.slice(1,3)}],later:{movie_1000:data[0]}}))
 },data)
 const click=s=>p.locator(s).first().click()
 const shot=async name=>{await p.mouse.move(2,2);await p.screenshot({path:path.join(work,name+'.png'),animations:'disabled'})}
 await p.goto(origin)
 await p.waitForSelector('#cinema .tools')
 await p.waitForSelector('#dawn',{state:'detached'})
 await p.evaluate(data=>{
  Lampa.Api.img=()=>'/icons/iskra-mark.svg'
  Lampa.Api.sources.tmdb.get=(key,params,ok)=>{
   const page=+(key.match(/page=(\d+)/)?.[1]||1)
   if(key.includes('/images?'))return ok({backdrops:[{file_path:'/one.jpg'},{file_path:'/two.jpg'}]})
   ok({results:data.slice((page-1)*20,page*20),total_pages:4})
  }
  window.postFixture({library:'state',data:{Folder:'C:/QA',Items:['ready','paused'].map((State,i)=>({
   Key:'movie_'+(1001+i),Title:data[1+i].title,Kind:'movie',Name:'movie.mp4',Label:'Кино',ID:'abcdefghijklmno'+i,Year:'2025',Total:1048576,Done:1048576,State
  }))}})
 },data)
 await click('nav [data-go=playlists]')
 await p.waitForSelector('.listTools')
 await shot('lists')
 await click('.listFind[data-i="-1"]')
 await p.fill('input[name=title]','весна')
 await click('.searchResults [data-key="movie_1004"] .toTarget')
 assert(await p.evaluate(()=>!!JSON.parse(localStorage['cinema-v2-local']).later.movie_1004))
 await click('[data-go=finishList]')
 await click('[data-go=listMenu][data-i="0"]')
 await p.waitForSelector('dialog [data-go=saveList]')
 await click('dialog .cancel')
 await click('nav [data-go=media]')
 await click('[data-go=subpage][data-val=queue]')
 await click('.dlRows .dlCover')
 await click('.filmHero [data-go=addTo]')
 await click('dialog [data-go=addTrack][data-i="0"]')
 assert(!await p.evaluate(()=>JSON.parse(localStorage['cinema-v2-local']).playlists[0].items.some(x=>x.id===1002)))
 await click('nav [data-go=media]')
 await click('[data-go=subpage][data-val=downloads]')
 await click('.dlRows .jobTitle')
 await p.waitForSelector('.filmHero [data-go=addTo]')
 await click('nav [data-go=browse]')
 await p.waitForSelector('.pickSynopsis')
 await p.locator('.pickFrame img').first().evaluate(img=>img.decode())
 await shot('recommendations')
 await p.waitForSelector('.updateIcon:not([hidden])')
 assert.match(await p.locator('.updateIcon').getAttribute('title'),/5\.10\.0/)
 await p.evaluate(()=>{window.open=url=>{window.requestedUpdate=url}})
 await click('.updateIcon')
 assert.equal(await p.evaluate(()=>window.requestedUpdate),'/app-update/5.10.0')
 const lead=p.locator('.pick').first(),picture=lead.locator('.pickFrame'),before=await picture.boundingBox()
 await picture.hover()
 await lead.locator('.teaser.ready').waitFor()
 assert.equal(await p.locator('.previewFloat').count(),0)
 assert.deepEqual(await lead.locator('.teaser').boundingBox(),before)
 assert.deepEqual(await picture.boundingBox(),before)
 await p.screenshot({path:path.join(work,'lead-preview.png')})
 await p.mouse.move(3,4)
 await lead.locator('.teaser').waitFor({state:'detached'})
 await p.locator('.pickFrame').nth(1).hover({position:{x:62,y:34}})
 await p.waitForSelector('.previewFloat .teaser')
 await p.mouse.move(3,4)
 await p.waitForSelector('.previewFloat',{state:'detached'})
 assert(await p.locator('.pickSynopsis').first().evaluate(el=>el.clientHeight>parseFloat(getComputedStyle(el).lineHeight)))
 assert.equal(await p.locator('.pickTools').first().locator('button').count(),4)
 const count=await p.locator('.pick').count()
 await p.evaluate(()=>{const root=document.querySelector('#cinema');root.scrollTop=root.scrollHeight})
 await p.waitForFunction(n=>document.querySelectorAll('.pick').length>n,count)
 await p.setViewportSize({width:390,height:844})
 await p.evaluate(()=>{document.querySelector('#cinema').scrollTop=0})
 await shot('mobile')
 assert(await p.locator('header .tools').first().evaluate(el=>el.getBoundingClientRect().right<=innerWidth))
 assert(await p.evaluate(()=>document.querySelector('.picks').scrollWidth<=document.querySelector('.picks').clientWidth+1))
 assert.deepEqual(errors,[])
 console.log('Watch Later, playlist actions, queued and saved film details, responsive and infinite recommendations OK')
 }catch(e){await p.screenshot({path:path.join(work,'error.png')});console.log(errors);throw e}
 finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
