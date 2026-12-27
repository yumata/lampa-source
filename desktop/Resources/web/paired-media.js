// A paired phone may request a search, select one of the returned videos, and
// read a bounded range. There is no remote URL, path, shell, settings or file API.
window.IskraMediaLink=(()=>{
 const block=384*1024
 const types={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',mkv:'video/x-matroska',avi:'video/x-msvideo',ts:'video/mp2t',m2ts:'video/mp2t'}
 const ext=s=>String(s).split('.').pop().toLowerCase()
 const hashOK=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
 const require=(ok,why='invalid')=>{if(!ok)throw Error(why)}
 const name=s=>String(s||'').slice(0,400).replace(/[\x00-\x1f]/g,' ')
 async function limited(r,max){
  require(!(+r.headers.get('Content-Length')>max),'response')
  const reader=r.body.getReader(),chunks=[]
  let length=0
  try{
   for(;;){
    const part=await reader.read()
    if(part.done)break
    length+=part.value.length
    require(length<=max,'response')
    chunks.push(part.value)
   }
  }finally{reader.cancel().catch(()=>{})}
  const bytes=new Uint8Array(length)
  let at=0
  for(const part of chunks){bytes.set(part,at);at+=part.length}
  return bytes
 }
 function service({hashOf,releaseLink,encode}){
  const active=new Map()
  function revoke(id){
   for(const [key,state] of active)if(!id||key===id){
    active.delete(key)
    state.work?.abort()
   }
  }
  async function perform(id,msg){
   const base=window.iskraEndpoint
   require(base&&window.iskraServer,'server')
   if(active.get(id)?.base!==base)revoke(id)
   if(!active.has(id))active.set(id,{base,rows:new Map(),playing:new Map(),search:[],adds:[]})
   const state=active.get(id)
   require(!state.work,'busy')
   const controller=state.work=new AbortController()
   const timer=setTimeout(()=>controller.abort(),msg.task==='bytes'?28000:14500)
   async function api(path,body,range){
    const result=await fetch(base+path,{
     method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
     headers:range?{Range:'bytes='+range.from+'-'+range.to}:{},signal:controller.signal,
     redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'
    })
    require(result.ok,'server')
    if(range){
     const exposed=result.headers.get('Content-Range')
     if(result.status!==206||exposed&&exposed!=='bytes '+range.from+'-'+range.to+'/'+range.total){
      controller.abort();throw Error('range')
     }
     const expected=range.to-range.from+1
     const data=await limited(result,expected)
     require(data.length===expected,'range')
     return {bytes:encode(data)}
    }
    const bytes=await limited(result,4*1024*1024)
    try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error('response')}
   }
   function budget(key,n){
    state[key]=state[key].filter(t=>t>Date.now()-60000)
    require(state[key].length<n,'busy');state[key].push(Date.now())
   }
   try{
    const {task,hash}=msg
    if(task==='ready')return true
    if(task==='search'){
     const q=msg.query
     require(typeof q==='string'&&q.trim()&&q.length<=200&&!/[\x00-\x1f]/.test(q))
     budget('search',30)
     const paths=['/search/']
     if(msg.alternate===true)paths.push('/torznab/search/')
     const result=await Promise.allSettled(paths.map(p=>api(p+'?query='+encodeURIComponent(q))))
     const rows=result.flatMap(x=>x.status==='fulfilled'&&Array.isArray(x.value)?x.value:[])
     require(result.some(x=>x.status==='fulfilled'&&Array.isArray(x.value)),'server')
     const out=[]
     for(const row of rows){
      if(!row||typeof row.Title!=='string')continue
      const key=hashOf(row)
      if(!hashOK(key))continue
      const item={Hash:key,Title:name(row.Title),Tracker:name(row.Tracker).slice(0,60),Voice:name(row.Voice).slice(0,95)}
      for(const k of ['Size','Peer','Seed','Downloaded','Completed'])if(row[k]!=null&&Number.isFinite(+row[k]))item[k]=+row[k]
      state.rows.delete(key)
      state.rows.set(key,{link:releaseLink(row),title:item.Title,until:Date.now()+30*60000})
      if(state.rows.size>480)state.rows.delete(state.rows.keys().next().value)
      out.push(item)
      if(out.length>=160)break
     }
     return out
    }
    require(hashOK(hash))
    if(task==='add'||task==='get'){
     const allowed=state.rows.get(hash)
     require(allowed&&allowed.until>Date.now(),'expired')
     if(task==='add'){
      budget('adds',18)
      state.playing.delete(hash)
      if(state.playing.size>=6)state.playing.delete(state.playing.keys().next().value)
      state.playing.set(hash,new Map())
     }
     const files=state.playing.get(hash)
     require(files,'expired')
     const result=await api('/torrents',task==='add'?{action:'add',link:allowed.link,save_to_db:false,title:allowed.title}:{action:'get',hash})
     const file_stats=[]
     for(const f of Array.isArray(result?.file_stats)?result.file_stats:[]){
      if(!f||!Number.isSafeInteger(+f.id)||+f.id<=0||!Number.isSafeInteger(+f.length)||+f.length<=0)continue
      const path=name(String(f.path||'').split(/[\\/]/).pop())
      if(!Object.hasOwn(types,ext(path))||!path.includes('.')||/(^|[\\/])sample[\\/]/i.test(f.path))continue
      const file={id:+f.id,length:+f.length,path}
      files.set(file.id,file);file_stats.push(file)
      if(file_stats.length>=350)break
     }
     return {file_stats}
    }
    require(task==='bytes')
    const file=state.playing.get(hash)?.get(msg.index)
    require(file,'expired')
    const {offset,count}=msg
    require(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(count)&&count>=1&&count<=block&&offset+count<=file.length)
    const path='/stream/'+encodeURIComponent(file.path)+'?link='+hash+'&index='+file.id+'&play'
    return await api(path,null,{from:offset,to:offset+count-1,total:file.length})
   }finally{
    clearTimeout(timer)
    if(state.work===controller)state.work=null
   }
  }
  return {perform,revoke}
 }
 const messages={
  denied:'На связанном устройстве откройте «Мои устройства» и разрешите просмотр для этого телефона.',
  server:'Проверьте, что на связанном устройстве подключён Server и доступен поиск.',
  offline:'Откройте ISKRA на связанном устройстве и проверьте связь. Для просмотра без него можно выбрать свой Server.',
  busy:'Слишком много запросов. Повторите через несколько секунд.',
  expired:'Источник устарел. Повторите поиск фильма.',
  worker:'Для просмотра откройте ISKRA в Safari или Chrome и обновите страницу.',
  range:'Этот Server не поддерживает просмотр по частям.'
 }
 function init(api){
  const {direct,check,random,parse,seal,unseal,encode,decode,me,allowed,target}=api
  const challenges=new Map(),pending=new Map(),host=service(api)
  function discard(id){
   clearTimeout(pending.get(id)?.timer)
   pending.delete(id)
  }
  function revoke(id){
   if(!id)challenges.clear();else challenges.delete(id)
   if(id)discard(id);else for(const key of pending.keys())discard(key)
   host.revoke(id)
  }
  function hello(id){
   const challenge=random()
   challenges.set(id,{challenge,expires:Date.now()+90000})
   return {id:me(),challenge}
  }
  // WebView's native bridge returns synchronously. Keep a single encrypted
  // result per approved device until the client collects it or access ends.
  function local(req){
   const {id,watch}=req
   if(!allowed(id))return {error:'denied'}
   const job=pending.get(id)
   if(watch!=='start'){
    if(!req.hello||!job||watch!==job.token)return {error:'expired'}
    if(!job.reply)return {wait:job.token}
    discard(id)
    return job.reply
   }
   if(req.hello)return hello(id)
   if(job&&!job.reply)return {error:'busy'}
   discard(id)
   const task={token:direct.tag()+direct.tag(),timer:setTimeout(()=>discard(id),36000)}
   pending.set(id,task)
   receive(JSON.stringify(req)).then(reply=>{if(pending.get(id)===task)task.reply=reply})
   return {wait:task.token}
  }
  async function receive(body){
   try{
    const req=parse(body),id=req.id
    require(check(id)&&allowed(id),'denied')
    if(req.hello)return hello(id)
    const now=challenges.get(id)
    require(now&&now.expires>Date.now(),'expired')
    const msg=unseal(req)
    require(msg.op==='watch'&&msg.challenge===now.challenge,'expired')
    const next=random(),ticket={challenge:next,expires:Date.now()+90000}
    challenges.set(id,ticket)
    let data,error
    try{data=await host.perform(id,msg)}
    catch(e){error=Object.hasOwn(messages,e.message)?e.message:'server'}
    require(allowed(id)&&challenges.get(id)===ticket,'denied')
    return seal(id,{data,error,reply:now.challenge,next})
   }catch(e){return {error:e.message==='expired'?'expired':'denied'}}
 }
 const channel=direct.client(()=>{},true),videos=new Map()
 let challenge='',last=0,queue=Promise.resolve(),epoch=0,worker
 function close(){
  epoch++;challenge='';channel.close();videos.clear()
 }
 async function request(fields,serial){
  const {id,url}=target()||{}
  require(serial===epoch&&id&&url,'offline')
  async function lan(data){
   const deadline=Date.now()+35000
   let body={...data,watch:'start'},delay=16
   for(;;){
    require(serial===epoch&&target()?.url===url&&Date.now()<deadline,'offline')
    const result=await api.exchange(url,body)
    if(!result.wait)return result
    require(/^[0-9a-f]{32}$/.test(result.wait),'offline')
    body={hello:true,id:me(),watch:result.wait}
    await new Promise(resolve=>setTimeout(resolve,delay))
    delay=Math.min(200,delay*2)
   }
  }
  async function send(data){
   const packet=direct.known(url)?parse(await channel.send(url,JSON.stringify(data))):await lan(data)
   require(epoch===serial&&target()?.id===id,'offline')
   if(packet.error)throw Error(packet.error)
   require(packet.id===id,'offline')
   return packet
  }
  if(!challenge||Date.now()-last>65000){
   const hello=await send({hello:true,id:me()})
   require(typeof hello.challenge==='string','offline')
   challenge=hello.challenge
  }
  const current=challenge
  challenge=''
  const reply=unseal(await send(seal(id,{...fields,op:'watch',challenge:current})))
  require(reply.reply===current&&typeof reply.next==='string','offline')
  challenge=reply.next;last=Date.now()
  if(reply.error)throw Error(reply.error)
  return reply.data
 }
 function run(fields){
  const serial=epoch
  const promise=queue.then(()=>request(fields,serial))
  queue=promise.catch(()=>{})
  return promise.catch(err=>{
   const code=Object.hasOwn(messages,err.message)?err.message:'offline'
   if(code==='offline'||code==='denied'){challenge='';channel.close()}
   throw Error(messages[code])
  })
 }
 async function ready(){
  if(window.iskraHome){
   if(!window.MediaSource&&!window.ManagedMediaSource)throw Error('Обновите браузер или подключитесь по коду в приложении ISKRA.')
   return
  }
  if(navigator.serviceWorker?.controller)return
  if(!navigator.serviceWorker||!isSecureContext)throw Error(messages.worker)
  if(window.iskraPlatform==='phone'&&!window.iskraHome){
   worker ||= navigator.serviceWorker.register('./paired-worker.js',{scope:'./',updateViaCache:'none'}).catch(()=>null)
  }else worker=window.iskraWorker
  if(!worker)throw Error(messages.worker)
  await Promise.race([worker,new Promise(r=>setTimeout(r,4500))])
  for(let n=0;n<35&&!navigator.serviceWorker.controller;n++)await new Promise(r=>setTimeout(r,100))
  if(!navigator.serviceWorker.controller)throw Error(messages.worker)
 }
 function url(hash,file){
  const token=direct.tag()+direct.tag()
  const suffix=ext(file.path)
  require(hashOK(hash)&&Object.hasOwn(types,suffix)&&Number.isSafeInteger(+file.length))
  if(videos.size>=500)videos.delete(videos.keys().next().value)
  videos.set(token,{hash,index:+file.id,size:+file.length,type:types[suffix]})
  return new URL('./__linked/'+token+'.'+suffix,location.href).href
 }
 // HTTP home pages cannot register a service worker. Feed the same
 // verified chunks directly to the in-page demuxer on those pages.
 if(window.iskraHome)window.IskraStream.reader=token=>{
  const video=videos.get(token)
  require(video&&target())
  const {hash,index,size}=video
  return {size,read(offset,end,signal){
   require(offset>=0&&end<=size&&end>offset)
   return new ReadableStream({
    async pull(controller){
     require(!signal.aborted&&videos.get(token)===video)
     const count=Math.min(block,end-offset)
     const result=await run({task:'bytes',hash,index,offset,count})
     const chunk=decode(result.bytes)
     require(!signal.aborted&&chunk.length===count)
     controller.enqueue(chunk)
     offset+=count
     if(offset===end)controller.close()
    }
   })
  }}
 }
 navigator.serviceWorker?.addEventListener('message',async event=>{
  const {kind,token,offset,count}=event.data||{}
  if(kind!=='iskra-video'||!event.ports.length||event.source!==navigator.serviceWorker.controller)return
  const port=event.ports[0]
  try{
   const video=videos.get(token)
   require(video&&target())
   const {hash,index,size,type}=video
   if(!count){port.postMessage({size,type});return}
   const result=await run({task:'bytes',hash,index,offset,count})
   const chunk=decode(result.bytes)
   require(chunk.length===count)
   port.postMessage(chunk.buffer,[chunk.buffer])
  }catch{port.postMessage(null)}
  finally{port.close()}
 })
 return {receive,local,close,revoke,url,run,ready}
 }
 return {init}
})()
