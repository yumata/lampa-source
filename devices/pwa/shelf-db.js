// Shared by the app and its service worker. Video never enters localStorage,
// the shell cache, a sync packet or a public URL. The final row is committed last.
self.IskraShelf=(()=>{
 const CHUNK=2*1024*1024
 let database
 function open(){
  if(!database)database=new Promise((resolve,reject)=>{
   const request=indexedDB.open('iskra-pocket-1',1)
   request.onupgradeneeded=()=>{
    const db=request.result
    db.createObjectStore('entries',{keyPath:'key'}).createIndex('owner','owner')
    db.createObjectStore('files',{keyPath:'id'})
    db.createObjectStore('parts')
   }
   request.onsuccess=()=>{
    const db=request.result
    db.onversionchange=()=>{db.close();database=null}
    resolve(db)
   }
   request.onerror=()=>{database=null;reject(request.error)}
  })
  return database
 }
 async function tx(tables,write,run){
  const db=await open()
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(tables,write?'readwrite':'readonly')
   const store=name=>tx.objectStore(name)
   let result
   tx.oncomplete=()=>resolve(result?.result)
   tx.onabort=()=>reject(tx.error||Error('storage'))
   try{result=run(store)}catch(e){tx.abort();reject(e)}
  })
 }
 function list(owner){return tx(['entries'],false,s=>s('entries').index('owner').getAll(owner))}
 function record(key){return tx(['entries'],false,s=>s('entries').get(key))}
 function file(id){return tx(['files'],false,s=>s('files').get(id))}
 function part(id,n){return tx(['parts'],false,s=>s('parts').get([id,n]))}
 async function directory(){
  return (await navigator.storage.getDirectory()).getDirectoryHandle('iskra-videos')
 }
 async function removeFile(id){
  try{await (await directory()).removeEntry(id)}catch{}
 }
 async function sweep(){
  if(!navigator.storage?.getDirectory)return
  try{
   const dir=await directory()
   for await(const name of dir.keys()){
    if(/^[0-9a-f-]{36}$/.test(name)&&!(await file(name)))await removeFile(name)
   }
  }catch{}
 }
 async function nativeFile(id){
  const info=await file(id)
  if(!info||info.partial||!info.privateFile)return null
  const handle=await (await directory()).getFileHandle(id)
  const source=await handle.getFile()
  if(source.size!==info.size)throw Error('missing')
  return source.slice(0,source.size,info.type)
 }
 async function writer(id){
  if(!navigator.storage?.getDirectory||typeof Worker==='undefined')return null
  const api=new Worker('./file-writer.js')
  function message(data){
   return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('timeout')),20000)
    api.onmessage=({data:answer})=>{
     clearTimeout(timeout)
     if(answer.error)reject(new DOMException('Запись не удалась',answer.error))
     else resolve(answer.position)
    }
    api.onerror=()=>{clearTimeout(timeout);reject(Error('worker'))}
    api.postMessage(data,data.chunk?[data.chunk]:[])
   })
  }
  try{
   await message({id})
   return {write:chunk=>message({chunk}),finish:()=>message({finish:true}),close:()=>api.terminate()}
  }catch(e){
   api.terminate()
   await removeFile(id)
   if(e.name==='QuotaExceededError')throw e
   return null
  }
 }


 function drop(s,id){
  if(!id)return
  s('parts').delete(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]))
  s('files').delete(id)
 }
 function forget(key,onlyFile=false){
  return tx(['entries','files','parts'],true,s=>{
   const req=s('entries').get(key)
   req.onsuccess=()=>{
    const row=req.result
    if(!row)return
    drop(s,row.file)
    if(onlyFile&&row.url){
     delete row.file;delete row.size;delete row.type
     s('entries').put(row)
    }else s('entries').delete(key)
   }
  }).then(sweep)
 }
 function clear(owner){
  return tx(['entries','files','parts'],true,s=>{
   const req=s('entries').index('owner').getAll(owner)
   req.onsuccess=()=>{for(const row of req.result){drop(s,row.file);s('entries').delete(row.key)}}
   const drafts=s('files').openCursor()
   drafts.onsuccess=()=>{
    const cur=drafts.result
    if(!cur)return
    if(cur.value.owner===owner&&cur.value.partial)drop(s,cur.value.id)
    cur.continue()
   }
  }).then(sweep)
 }
 async function cleanup(){
  return tx(['files','parts'],true,s=>{
   const req=s('files').openCursor()
   req.onsuccess=()=>{
    const cur=req.result
    if(!cur)return
    // Allow a second open tab to finish its own download.
    if(cur.value.partial&&Date.now()-cur.value.modified>86400000)drop(s,cur.value.id)
    cur.continue()
   }
  }).then(sweep)
 }
 // Never let an unsuccessful replacement delete the previously playable copy.
 function commit(row,info){
  return tx(['entries','files','parts'],true,s=>{
   const req=s('entries').get(row.key)
   req.onsuccess=()=>{
    const old=req.result
    const item={...old,...row,modified:Date.now()}
    if(info){
     drop(s,old?.file)
     s('files').put(info)
     Object.assign(item,{file:info.id,size:info.size,type:info.type})
    }
    s('entries').put(item)
   }
  })
 }
 function detect(buffer,header){
  const b=new Uint8Array(buffer),txt=String.fromCharCode(...b.subarray(0,12))
  if(['ftyp','moov','free','wide','mdat'].includes(txt.slice(4,8)))return header==='video/quicktime'?'video/quicktime':'video/mp4'
  if(txt.startsWith('OggS'))return 'video/ogg'
  if(txt.startsWith('\x1aE\xdf\xa3'))return header==='video/x-matroska'?'video/x-matroska':'video/webm'
  throw Error('format')
 }
 async function download(row,stream,total,header,signal,notify){
  if(!stream?.getReader)throw Error('unavailable')
  const reader=stream.getReader(),id=crypto.randomUUID()
  let size=0,n=0,offset=0,chunk=new Uint8Array(CHUNK),type
  const check=()=>{if(signal.aborted)throw new DOMException('Отменено','AbortError')}
  async function write(){
   check()
   if(!n)type=detect(chunk,header.split(';')[0].trim())
   const body=offset===CHUNK?chunk.buffer:chunk.buffer.slice(0,offset)
   if(output){
    await output.write(body)
    if(!chunk.byteLength)chunk=new Uint8Array(CHUNK)
    if(++n%32===0)await draft()
   }else await tx(['parts','files'],true,s=>{
    s('files').put({id,owner:row.owner,partial:true,modified:Date.now()})
    s('parts').put(body,[id,n++])
   })
   offset=0
   notify(size,total)
  }
  let output
  const draft=()=>tx(['files'],true,s=>s('files').put({id,owner:row.owner,partial:true,modified:Date.now()}))
  const stop=()=>reader.cancel().catch(()=>{})
  signal.addEventListener('abort',stop,{once:true})
  try{
   const storage=await navigator.storage?.estimate?.().catch(()=>null)
   if(storage?.quota&&total>storage.quota-storage.usage)throw new DOMException('Недостаточно места','QuotaExceededError')
   await draft()
   output=await writer(id)
   for(;;){
    check()
    const {value,done}=await reader.read()
    if(done)break
    for(let pos=0;pos<value.length;){
     const amount=Math.min(value.length-pos,CHUNK-offset)
     chunk.set(value.subarray(pos,pos+amount),offset)
     size+=amount;pos+=amount;offset+=amount
     if(offset===CHUNK)await write()
    }
   }
   check()
   if(!size||total>0&&size!==total)throw Error('incomplete')
   if(offset)await write()
   check()
   if(output&&await output.finish()!==size)throw Error('incomplete')
   check()
   await commit(row,{id,owner:row.owner,size,type,privateFile:!!output})
   await sweep()
  }catch(e){
   stop()
   output?.close()
   await removeFile(id)
   await tx(['parts','files'],true,s=>drop(s,id)).catch(()=>{})
   throw e
  }finally{
   output?.close()
   signal.removeEventListener('abort',stop)
   reader.releaseLock()
  }
 }
 // Safari probes with bytes=0-1 before seeking. Fetch at most one 2 MiB part per pull.
 async function response(id,req){
  const info=await file(id)
  if(!info||info.partial)return new Response(null,{status:404})
  const {size,type}=info,range=req.headers.get('range')
  let start=0,end=size-1
  const headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
  if(range){
   const m=/^bytes=(\d*)-(\d*)$/i.exec(range)
   const invalid=()=>new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
   if(!m||(!m[1]&&!m[2]))return invalid()
   if(m[1]){
    start=Number(m[1])
    if(m[2])end=Math.min(end,Number(m[2]))
   }else start=Math.max(0,size-Number(m[2]))
   if(start>end||start>=size)return invalid()
   headers['Content-Range']='bytes '+start+'-'+end+'/'+size
  }
  headers['Content-Length']=String(end-start+1)
  const body=req.method==='HEAD'?null:info.privateFile?(await nativeFile(id)).slice(start,end+1).stream():new ReadableStream({
   async pull(controller){
    const pos=start%CHUNK
    const data=await part(id,Math.floor(start/CHUNK))
    if(!data||pos>=data.byteLength)throw Error('missing')
    const slice=new Uint8Array(data,pos,Math.min(data.byteLength-pos,end-start+1))
    start+=slice.length
    controller.enqueue(slice)
    if(start>end)controller.close()
   }
  })
  return new Response(body,{status:range?206:200,headers})
 }
 return {list,record,forget,clear,cleanup,commit,download,response,nativeFile}
})()
