// The build prepends a revision and an explicit, same-origin asset list.
importScripts('./shelf-db.js','./paired-worker.js')
const scope=new URL(self.registration.scope)
const prefix='iskra-shell:'+scope.pathname+':',current=prefix+revision
const urls=assets.map(name=>new URL(name,scope).href)
const allowed=new Set(urls)
self.addEventListener('message',event=>{
 if(event.data==='iskra:activate')event.waitUntil(self.skipWaiting())
})
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(current)
 // Small batches avoid a burst of speculative requests on cellular data.
 for(let i=0;i<urls.length;i+=6){
  await cache.addAll(urls.slice(i,i+6).map(url=>new Request(url,{credentials:'omit',cache:'reload',redirect:'error'})))
 }
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==current)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||!['GET','HEAD'].includes(req.method))return
 const path=url.pathname.slice(scope.pathname.length)
 const media=/^__video\/([0-9a-f-]{36})$/.exec(path)
 if(media){
  event.respondWith(IskraShelf.response(media[1],req).catch(()=>new Response(null,{status:503})))
  return
 }
 if(req.method!=='GET'||req.headers.has('range')||req.headers.has('authorization'))return
 const canonical=path===''?new URL('index.html',scope).href:url.origin+url.pathname
 if(!allowed.has(canonical))return
 event.respondWith(caches.open(current).then(cache=>cache.match(canonical)).then(hit=>hit||fetch(req)))
})
