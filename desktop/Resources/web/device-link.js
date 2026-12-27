// PeerJS only handles discovery and ICE. The data channel carries the same
// authenticated profile packets as LAN sync. Playback uses its own channel.
window.IskraLink=(()=>{
 const site='https://cyberrat-blip.github.io/ISKRA/'
 const label='iskra-sync-v1',watchLabel='iskra-watch-v1',limit=1500000
 const tag=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join('')
 const format=id=>id.match(/.{4}/g).join(' ').toUpperCase()
 const url=id=>site+'#pair='+id
 function code(text){
  let s=String(text).trim()
  if(s.startsWith(site+'#pair='))s=s.slice(site.length+6)
  s=s.replace(/[ -]/g,'').toLowerCase()
  if(!/^[0-9a-f]{16}$/.test(s))throw Error('invitation')
  return s
 }
 const known=url=>/^p2p:[a-f0-9]{16}$/.test(url)
 const tasks={}
 function load(name){
  if(!tasks[name])tasks[name]=new Promise((resolve,reject)=>{
   const script=document.createElement('script')
   script.src='./vendor/'+name
   script.onload=resolve
   script.onerror=()=>{delete tasks[name];reject(Error('script'))}
   document.head.append(script)
  })
  return tasks[name]
 }
 async function scan(file){
  if(!file||!/^image\//.test(file.type))throw Error('photo')
  await load('jsQR.js')
  const image=new Image(),src=URL.createObjectURL(file)
  try{
   image.src=src;await image.decode()
   const scale=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight))
   const canvas=document.createElement('canvas')
   canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale)
   const ctx=canvas.getContext('2d',{willReadFrequently:true})
   ctx.drawImage(image,0,0,canvas.width,canvas.height)
   const data=ctx.getImageData(0,0,canvas.width,canvas.height)
   const text=window.jsQR(data.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})?.data
   return window.IskraAddress.home(text)||code(text)
  }finally{URL.revokeObjectURL(src)}
 }
 async function peer(id){
  if(!window.RTCPeerConnection)throw Error('webrtc')
  await load('peerjs.min.js')
  // Explicit STUN-only config. PeerJS's default TURN relay is not used.
  return new Peer('iskra-'+id,{secure:true,debug:0,config:{
   iceServers:[{urls:'stun:stun.l.google.com:19302'}],
   sdpSemantics:'unified-plan'
  }})
 }
 // An approved PC can be available across restarts without opening a listening
 // HTTP port. Stop/revoke remains effective even if the old QR is still known.
 function listen(id,answer,change,watch){
  let api,stopped=false,timer,retry,backoff=2500
  const inbound=new Set()
  function reset(){
   clearTimeout(timer);clearTimeout(retry)
   const prev=api;api=null
   for(const link of inbound)link.close()
   inbound.clear()
   prev?.destroy()
  }
  function later(reason){
   if(stopped)return
   reset()
   change(reason)
   if(reason==='webrtc')return
   retry=setTimeout(launch,backoff);backoff=Math.min(60000,backoff*2)
  }
  async function launch(){
   if(stopped||api)return
   change('opening')
   let p
   try{p=await peer(id)}catch(e){later(e.message);return}
   if(stopped){p.destroy();return}
   api=p
   timer=setTimeout(()=>later('offline'),15000)
   p.on('open',()=>{
    if(p!==api)return
    clearTimeout(timer);backoff=2500;change('ready')
   })
   p.on('disconnected',()=>{if(p===api)later('offline')})
   p.on('error',err=>{
    if(p===api&&!['peer-unavailable','webrtc'].includes(err.type))later(err.type==='unavailable-id'?'occupied':'offline')
   })
   p.on('call',call=>call.close())
   p.on('connection',link=>{
    const media=link.label===watchLabel&&!!watch
    if(p!==api||!media&&link.label!==label||inbound.size>=12){link.close();return}
    inbound.add(link)
    let start=Date.now(),count=0,idle,waiting=false
    const close=()=>{clearTimeout(idle);inbound.delete(link)}
    const arm=()=>{clearTimeout(idle);idle=setTimeout(()=>{close();link.close()},90000)}
    arm()
    link.on('close',close)
    link.on('error',()=>{close();link.close()})
    link.on('data',async message=>{
     if(Date.now()-start>10000){start=Date.now();count=0}
     if(!inbound.has(link)||p!==api||typeof message!=='string'||waiting||message.length>(media?8192:limit)||++count>(media&&link.authorized?400:45)){close();link.close();return}
     arm()
     try{
      waiting=true
      const result=media?await watch(message):answer(message)
      if(result.box){
       if(media)link.authorized=true
       else link.iskraActive=true
      }
      if(p===api&&link.open)link.send(JSON.stringify(result))
     }catch{close();link.close()}finally{waiting=false}
    })
   })
  }
  function online(){if(!api){clearTimeout(retry);launch()}}
  window.addEventListener('online',online)
  launch()
  return {
   changed(){for(const link of inbound)if(link.open&&link.iskraActive)try{link.send('changed')}catch{}},
   close(){stopped=true;window.removeEventListener('online',online);reset()}
  }
 }
 // Reuse an established connection. A timeout closes the channel so that
 // a delayed response can never be consumed as a reply to a later request.
 function client(changed,media=false){
  let api,link,destination='',current,opening,generation=0
  function reset(cause='offline'){
   generation++
   const p=api,l=link
   api=link=null;destination=''
   if(opening){clearTimeout(opening.timer);opening.reject(Error(cause));opening=null}
   if(current){clearTimeout(current.timer);current.reject(Error(cause));current=null}
   l?.close();p?.destroy()
  }
  async function ensure(id){
   if(destination===id&&link?.open)return
   reset()
   const token=generation,p=await peer(tag())
   if(token!==generation){p.destroy();throw Error('cancel')}
   api=p;destination=id
   return new Promise((resolve,reject)=>{
    let stage='signal'
    opening={reject,timer:setTimeout(()=>reset(stage),12500)}
    const fail=err=>{
     if(p!==api)return
     const kind=err?.type
     reset(kind==='peer-unavailable'?'missing':kind==='browser-incompatible'?'webrtc':stage)
    }
    p.on('connection',conn=>conn.close())
    p.on('call',call=>call.close())
    p.on('disconnected',()=>{if(!link?.open)fail()})
    p.on('error',fail)
    p.on('open',()=>{
     if(api!==p)return
     stage='route'
     const connection=p.connect('iskra-'+id,{label:media?watchLabel:label,reliable:true,serialization:'binary'})
     if(!connection){fail();return}
     link=connection
     link.on('error',fail);link.on('close',fail)
     link.on('open',()=>{
      if(p!==api||!opening)return
      stage='reply'
      clearTimeout(opening.timer);opening=null;resolve()
     })
     link.on('data',data=>{
      if(p!==api)return
      if(data==='changed'){changed();return}
      if(!current||typeof data!=='string'||data.length>limit){fail();return}
      clearTimeout(current.timer);current.resolve(data);current=null
     })
    })
   })
  }
  return {close:reset,async send(url,body){
   const lookup=!media&&/^pin:\d{8}$/.test(url)
   if((!lookup&&!known(url))||current||opening)throw Error('busy')
   await ensure(lookup?'pin-'+url.slice(4):url.slice(4))
   if(!link?.open)throw Error('offline')
   return new Promise((resolve,reject)=>{
    current={resolve,reject,timer:setTimeout(()=>reset('reply'),media?35000:12000)}
    try{link.send(body)}catch{reset()}
   })
  }}
 }
 // A short, temporary address resolves only to the full host fingerprint.
 // Approval still requires the independent PIN on both screens.
 function invite(id,update){
  let listener,attempts=0,closed=false
  function start(){
   const digits=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0')
   listener=listen('pin-'+digits,body=>body==='lookup'?{id}:{error:'closed'},state=>{
    if(closed)return
    if(state==='occupied'&&++attempts<4){listener.close();start();return}
    update(state==='ready'?digits:'')
   })
  }
  start()
  return {close(){closed=true;listener.close()}}
 }
 async function resolve(value){
  const input=value.trim().replace(/[ -]/g,'')
  if(!/^\d{8}$/.test(input))return code(value)
  const link=client(()=>{})
  try{
   const result=JSON.parse(await link.send('pin:'+input,'lookup'))
   return code(result.id)
  }finally{link.close()}
 }
 return {code,format,url,known,tag,scan,listen,client,site,invite,resolve}
})()
