// Safari exposes synchronous private file handles in a dedicated worker.
// No picker or permission to the user's file system is involved.
let handle,position=0
self.onmessage=async({data})=>{
 try{
  if(data.id){
   if(!/^[0-9a-f-]{36}$/.test(data.id)||handle)throw Error('id')
   const root=await navigator.storage.getDirectory()
   const dir=await root.getDirectoryHandle('iskra-videos',{create:true})
   const file=await dir.getFileHandle(data.id,{create:true})
   handle=await file.createSyncAccessHandle()
   await handle.truncate(0)
  }else if(data.chunk){
   const n=await handle.write(data.chunk,{at:position})
   if(n!==data.chunk.byteLength)throw Error('short write')
   position+=n
  }else if(data.finish){
   await handle.flush()
   await handle.close()
   handle=null
  }
  postMessage({position})
 }catch(error){
  try{await handle?.close()}catch{}
  postMessage({error:error.name||'storage'})
 }
}
