// A short-lived URL names an in-memory selection in the player tab. Never cache
// these responses or fall back to the network, even after a device disconnects.
;(()=>{
 const scope=new URL(self.registration.scope)
 function ask(client,token,offset,count){
  return new Promise((resolve,reject)=>{
   const pipe=new MessageChannel()
   const done=(ok,value)=>{clearTimeout(timer);pipe.port1.close();ok?resolve(value):reject(Error('unavailable'))}
   const timer=setTimeout(()=>done(false),count?60000:3000)
   pipe.port1.onmessage=event=>done(!!event.data,event.data)
   try{client.postMessage({kind:'iskra-video',token,offset,count},[pipe.port2])}
   catch{done(false)}
  })
 }
 async function respond(event,token){
  const request=event.request
  // Safari may omit the client id for media requests. Only the tab that created
  // this random handle has a matching entry. Other tabs return no data.
  const initiator=event.clientId&&await self.clients.get(event.clientId)
  const pages=initiator?[initiator]:await self.clients.matchAll({type:'window'})
  const {client,info}=await Promise.any(pages.filter(c=>c.url.startsWith(scope.href)).map(async client=>({client,info:await ask(client,token,0,0)})))
  const size=info.size
  if(!Number.isSafeInteger(size)||size<=0)throw Error('size')
  const headers={'Accept-Ranges':'bytes','Content-Type':info.type,'Cache-Control':'no-store',
   'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
  const range=request.headers.get('Range')
  let start=0,end=size-1
  if(range){
   const m=/^bytes=(\d*)-(\d*)$/i.exec(range.trim())
   if(m&&(m[1]||m[2])){
    start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
    if(m[1]&&m[2])end=Math.min(end,Number(m[2]))
   }else start=size
   if(!Number.isSafeInteger(start)||start>end||start>=size)
    return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}})
   headers['Content-Range']='bytes '+start+'-'+end+'/'+size
  }
  headers['Content-Length']=String(end-start+1)
  let stopped=false
  const body=request.method==='HEAD'?null:new ReadableStream({
   async pull(controller){
    if(stopped||request.signal.aborted){controller.close();return}
    const count=Math.min(384*1024,end-start+1)
    const buffer=await ask(client,token,start,count)
    if(stopped)return
    if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==count)throw Error('short read')
    controller.enqueue(new Uint8Array(buffer))
    start+=count
    if(start>end)controller.close()
   },
   cancel(){stopped=true}
  })
  return new Response(body,{status:range?206:200,headers})
 }
 self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return
  const match=/^__linked\/([a-f0-9]{32})\.[a-z0-9]{2,5}$/.exec(url.pathname.slice(scope.pathname.length))
  if(!match)return
  if(!['GET','HEAD'].includes(event.request.method)||event.request.mode==='navigate'){
   event.respondWith(new Response(null,{status:405}));return
  }
  event.respondWith(respond(event,match[1]).catch(()=>new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})))
 })
 // Android uses this script on its own. The PWA has its own lifecycle handlers.
 if(self.location.pathname.endsWith('/paired-worker.js')){
  self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
  self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
 }
})()
