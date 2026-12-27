// Run after desktop/Build.ps1 with a local H.264/AAC test clip. No external signalling.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const work=fs.mkdtempSync(path.resolve('build','room-ui-'))
const keys=['aaaaaaaaaaaaaaaa','bbbbbbbbbbbbbbbb','cccccccccccccccc','dddddddddddddddd']
const names=['Вечер в горах','Город у моря','Открытый космос','Летняя ночь']
const videos=keys.map((id,i)=>path.join(work,names[i]+' ['+id+'].mp4'))
for(const v of videos)fs.copyFileSync(process.argv[2],v)
const child=spawn('desktop/bin/LampaRoom.exe',['-auto','-saved','-test-port'],{windowsHide:true})
const errors=[]
async function test(){
 console.log(work)
 const start=once(child.stdout,'data')
 child.stdin.write(JSON.stringify(videos.slice(0,3))+'\n')
 const target=String((await start)[0]).trim()
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
 try{
 const host=await browser.newPage({viewport:{width:1240,height:880},locale:'ru-RU'})
 const guest=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU'})
 for(const p of [host,guest]){
  p.setDefaultTimeout(18000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>r.request().url().startsWith(new URL(target).origin+'/')?r.continue():r.abort())
  await p.addInitScript(()=>{
   window.RTCPeerConnection=class extends RTCPeerConnection{constructor(){super({iceServers:[]})}}
  })
 }
 let attached=false
 await host.exposeFunction('addVideo',()=>{child.stdin.write(JSON.stringify([videos[3]])+'\n');attached=true})
 await host.addInitScript(({keys,names})=>{
  let listener,download=false
  window.iskraRoomBridge={
   addEventListener:(k,fn)=>{listener=fn},
   postMessage(value){
    if(value==='download:movie_4'){download=true;return}
    if(value==='attach:'+keys[3]){window.addVideo();return}
    if(!value.startsWith('query:'))return
    const q=JSON.parse(value.slice(6))
    const rows=names.map((title,i)=>({key:'movie_'+(i+1),title,year:'2025',job:keys[i]}))
    let data={ref:q.ref,action:q.action}
    if(q.action==='init')Object.assign(data,{name:'Воскресное кино',rows:rows.slice(0,3)})
    if(q.action==='search')data.rows=[{title:names[3],key:'movie_4',year:'2025'}]
    if(q.action==='state')data.rows=q.rows.map(r=>({...r,job:keys[3],state:download?'ready':'new'}))
    setTimeout(()=>listener({data}),10)
   }
  }
 },{keys,names})
 await host.goto(target)
 await host.locator('#start').waitFor()
 await host.screenshot({path:path.join(work,'setup.png')})
 await host.click('#start')
 await host.locator('#copy').waitFor({timeout:36000})
 await host.locator('#lineup li').nth(2).waitFor()
 assert.equal(await host.locator('#lineup .current b').innerText(),names[0])
 const link=await host.locator('#invite').inputValue()
 await host.locator('#monitorVolume').press('Home')
 assert.equal(await host.locator('video').evaluate(v=>v.volume),0)
 await host.locator('#monitorVolume').press('End')
 await host.evaluate(()=>loadingLink(false))
 await host.screenshot({path:path.join(work,'generating.png')})
 await host.evaluate(()=>showInvite(location.origin))
 await host.locator('#copy').waitFor()
 await guest.goto(link)
 await guest.click('#start')
 const permit=host.locator('#requests button.primary')
 await permit.waitFor()
 await host.waitForFunction(()=>!document.querySelector('#requests button.primary')?.disabled)
 assert((await host.locator('#requests b').innerText()).includes(await guest.locator('#shortCode').innerText()))
 await permit.click()
 await guest.locator('#lineup li').nth(2).waitFor()
 assert.equal(await guest.locator('#lineup .getItem').count(),0)
 await guest.locator('#lineup li').nth(2).locator('.vote').click()
 await host.locator('#lineup li').nth(2).locator('.vote').filter({hasText:'1'}).waitFor()
 assert.equal(await host.locator('.upNext b').innerText(),names[2])
 await guest.fill('#findFilm','Летняя ночь')
 await guest.click('#suggest button')
 await guest.click('#results button')
 await host.locator('#lineup .getItem').waitFor()
 assert(!attached)
 assert.equal(await guest.locator('#lineup .getItem').count(),0)
 await guest.fill('#message','Включим следующим?')
 await guest.click('#send')
 await host.locator('#chat p').waitFor()
 await host.screenshot({path:path.join(work,'host.png'),fullPage:true})
 await guest.screenshot({path:path.join(work,'guest.png'),fullPage:true})
 assert(await guest.evaluate(()=>document.body.scrollWidth<=innerWidth))
 await host.locator('#lineup .getItem').click()
 await host.locator('#lineup li').last().locator('.playItem').waitFor()
 assert(attached)
 await host.locator('#next').click()
 await guest.locator('.current b').filter({hasText:names[3]}).waitFor()
 await guest.waitForFunction(()=>document.querySelector('video').videoWidth>0)
 assert.equal(await guest.locator('.vote[aria-pressed=true]').count(),0)
 assert.deepEqual(errors,[])
 console.log('Queue, approval, guest proposal, vote transfer, host-only download, live append, volume and WebRTC switch OK')
 }catch(e){
  console.error(errors)
  for(const c of browser.contexts())for(const p of c.pages())console.error((await p.locator('body').innerText()).slice(0,500))
  throw e
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>child.stdin.end())
