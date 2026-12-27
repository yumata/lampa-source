// WebKit on Windows does not ship WebRTC. Exercise the actual paired media
// worker with an in-memory transport, and isolate codecs from the range tests.
// node devices/test-worker.cjs sample.mp4 [--chromium]
const {chromium,webkit,devices}=require('playwright')
const mse=process.argv.includes('--chromium')
const path=require('node:path'),fs=require('node:fs'),http=require('node:http')
const assert=require('node:assert/strict')
const source=path.resolve('build/iskra')
const video=path.resolve(process.argv[2])
const size=fs.statSync(video).size,ext=path.extname(video).toLowerCase()
const server=http.createServer((req,res)=>{
 res.setHeader('Cache-Control','no-store')
 if(req.url==='/ISKRA/'){
  res.setHeader('Content-Type','text/html')
  res.end('<video playsinline muted></video><script src="./paired-media.js"></script><script src="./mobile-stream.js"></script>')
 }else if(/^\/ISKRA\/(paired-(worker|media)|mobile-stream|vendor\/mediabunny)\.js$/.test(req.url)){
  res.setHeader('Content-Type','application/javascript')
  res.end(fs.readFileSync(path.join(source,req.url.slice(7))))
 }else{res.writeHead(404);res.end()}
})
async function test(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const browser=mse?await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME,args:['--mute-audio']}):await webkit.launch()
 try{
  const page=await browser.newPage({...devices['iPhone 13'],locale:'ru-RU'})
  page.setDefaultTimeout(14000)
  const seen=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const data=fs.readFileSync(video)
  await page.exposeFunction('part',(offset,length)=>{
   assert.ok(offset>=0&&length>0&&length<=384*1024&&offset+length<=size)
   seen.push([offset,length])
   return data.subarray(offset,offset+length).toString('base64')
  })
  await page.goto('http://127.0.0.1:'+server.address().port+'/ISKRA/')
  const url=await page.evaluate(async ({size,ext})=>{
   window.iskraPWA=true
   window.iskraWorker=navigator.serviceWorker.register('./paired-worker.js',{scope:'./'})
   const id='test',channel={close(){},async send(_,body){
    const req=JSON.parse(body)
    if(req.hello)return {id,challenge:'initial'}
    if(req.task!=='bytes')throw Error('unexpected operation')
    return {id,reply:req.challenge,next:'next',data:{bytes:await part(req.offset,req.count)}}
   }}
   const same=x=>x
   const media=IskraMediaLink.init({
    direct:{tag:()=>'1'.repeat(16),known:()=>true,client:()=>channel},
    parse:same,seal:(_id,msg)=>msg,unseal:same,me:()=>id,target:()=>({id,url:'test'}),
    decode:s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
   })
   await media.ready()
   window.release=media.close
   return media.url('a'.repeat(40),{id:1,length:size,path:'clip'+ext})
  },{size,ext})
  const responses=await page.evaluate(async url=>{
   const read=async (range,method='GET')=>{
    const r=await fetch(url,{method,headers:range?{Range:range}:{}})
    return [r.status,r.headers.get('Content-Range'),r.headers.get('Content-Length'),[...new Uint8Array(await r.arrayBuffer())]]
   }
   return [await read(null,'HEAD'),await read('bytes=0-1'),await read('bytes=1000-1011'),await read('bytes=-6'),await read('bytes=9-2')]
  },url)
  assert.deepEqual(responses,[
   [200,null,String(size),[]],
   [206,'bytes 0-1/'+size,'2',[...data.subarray(0,2)]],
   [206,'bytes 1000-1011/'+size,'12',[...data.subarray(1000,1012)]],
   [206,'bytes '+(size-6)+'-'+(size-1)+'/'+size,'6',[...data.subarray(-6)]],
   [416,'bytes */'+size,null,[]]
  ])
  assert.equal(seen.length,3)
  console.log('HEAD, initial media probe, seek, suffix and invalid range OK')
  const capable=await page.evaluate(()=>!!(window.MediaSource||window.ManagedMediaSource))
  if(mse||capable){
   assert.ok(capable)
   const ok=await page.evaluate(url=>{
    const v=document.querySelector('video')
    window.v=v;v.muted=true;v.onerror=()=>window.failure=v.error.message||'media '+v.error.code
    return IskraStream.attach(v,url,()=>v.play().catch(()=>{}),msg=>window.failure=msg)
   },url)
   assert.ok(ok)
   async function frame(t){
    await page.waitForFunction(t=>window.failure||v.currentTime>t&&v.readyState>=2,t)
    const state=await page.evaluate(()=>({error:window.failure,time:v.currentTime,duration:v.duration,blob:v.src.startsWith('blob:'),audio:v.webkitAudioDecodedByteCount,width:v.videoWidth}))
    assert.ok(!state.error&&state.blob&&state.width,JSON.stringify(state))
    return state
   }
   const first=await frame(.2)
   const bytes=seen.reduce((n,item)=>n+item[1],0)
   console.log('Stream started',ext,first,bytes+'/'+size)
   assert.ok(first.duration>50&&bytes<size*.8)
   if(mse)assert.ok(first.audio>0,'Test file must contain an AAC audio track')
   for(const t of [first.duration-9,4,first.duration/2]){
    await page.evaluate(t=>v.currentTime=t,t)
    const result=await frame(t+.15)
    assert.ok(result.time<t+4)
   }
   await page.evaluate(()=>IskraStream.detach(v))
   console.log('Unbuffered forward and backward seeks OK')
  }else{
   const support=await page.evaluate(()=>({rtc:!!window.RTCPeerConnection,media:!!window.MediaSource,managed:!!window.ManagedMediaSource}))
   console.log('No media streaming API. This port only checks worker responses.',support)
  }
  assert.deepEqual(errors,[])
  const status=await page.evaluate(async url=>{
   const v=document.querySelector('video')
   v.removeAttribute('src');v.load()
   release()
   return (await fetch(url,{headers:{Range:'bytes=1-2'}})).status
  },url)
  assert.equal(status,503)
  console.log('Discarded handle denied OK')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
