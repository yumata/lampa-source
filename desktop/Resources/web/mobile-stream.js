// Some mobile media stacks open video outside the controlled page. Request the
// authenticated ranges with fetch and remux encoded packets to fMP4 in the page.
// Only used for a paired movie. Other sources keep the platform player.
window.IskraStream=(()=>{
 const live=new WeakMap()
 const detach=v=>live.get(v)?.stop()
 const match=src=>{
  try{
   const url=new URL(src,location.href),prefix=new URL('./__linked/',location.href).href
   return url.href.startsWith(prefix)&&/^[a-f0-9]{32}\.(mp4|m4v|mov|mkv|webm)$/.test(url.href.slice(prefix.length))
  }catch{return false}
 }
 const apple=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
 function attach(video,src,play,fail){
  detach(video)
  const home=!!window.iskraHome
  if(!match(src)||!home&&(!(window.iskraPWA||window.iskraPlatform==='phone')||!navigator.serviceWorker?.controller))return false
  const Source=window.MediaSource||window.ManagedMediaSource
  if(!Source||!home&&!apple()&&!src.endsWith('.mkv'))return false
  const media=new Source(),object=URL.createObjectURL(media)
  const owner=new AbortController(),signal=owner.signal
  let input,buffer,started=false,revision=0,stopOutput
  const valid=()=>!signal.aborted&&live.get(video)?.url===src
  function stop(){
   if(!valid())return
   live.delete(video)
   owner.abort()
   input?.dispose()
   stopOutput?.()
   URL.revokeObjectURL(object)
  }
  live.set(video,{url:src,stop})
  function onError(){
   if(!valid())return
   stop()
   if(!home&&!started&&!video.error){
    // Unsupported remux format. A native decoder may still support the original.
    video.src=src;video.load();play()
   }else fail('Связь с видео прервалась. Проверьте второе устройство или выберите другой файл.')
  }
  media.addEventListener('sourceclose',stop,{signal})
  media.addEventListener('sourceopen',()=>open().catch(onError),{once:true,signal})
  video.disableRemotePlayback=true
  video.playsInline=true
  video.src=object;video.load();play()
  return true

  async function open(){
   const file=home&&window.IskraStream.reader(src.split('/').pop().split('.')[0])
   const [M,head]=await Promise.all([import('./vendor/mediabunny.js'),file?null:fetch(src,{method:'HEAD',signal,cache:'no-store'})])
   if(!valid())return
   const size=file?file.size:Number(head.headers.get('Content-Length'))
   if(!file&&!head.ok||!Number.isSafeInteger(size)||size<=0)throw Error('size')
   input=new M.Input({
    formats:[M.MP4,M.QTFF,M.MATROSKA,M.WEBM],
    source:new M.CustomSource({
     getSize:()=>size,maxCacheSize:6*1024*1024,prefetchProfile:'fileSystem',
     async read(start,end){
      if(file)return file.read(start,end,signal)
      const range='bytes='+start+'-'+(end-1)
      const response=await fetch(src,{headers:{Range:range},cache:'no-store',signal})
      if(response.status!==206||Number(response.headers.get('Content-Length'))!==end-start)throw Error('range')
      return response.body
     }
    })
   })
   async function describe(track){
    const [codec,param,decoderConfig,lang,flags]=await Promise.all([
     track.getCodec(),track.getCodecParameterString(),track.getDecoderConfig(),track.getLanguageCode(),track.getDisposition()
    ])
    if(!codec||!param||!decoderConfig)return null
    return {track,param,codec,decoderConfig,sink:new M.EncodedPacketSink(track),rank:(lang==='rus'||lang==='ru'?2:0)+(flags.default?1:0)}
   }
   const picture=await input.getPrimaryVideoTrack()
   const videoTrack=picture&&await describe(picture)
   if(!videoTrack)throw Error('video')
   const audio=await input.getAudioTracks()
   const type=t=>'video/mp4; codecs="'+videoTrack.param+(t?', '+t.param:'')+'"'
   let audioTrack
   for(const track of audio.slice(0,32)){
    const info=await describe(track).catch(()=>null)
    if(info&&(!audioTrack||info.rank>audioTrack.rank)&&Source.isTypeSupported(type(info)))audioTrack=info
    if(audioTrack?.rank===3)break
   }
   if(audio.length&&!audioTrack||!Source.isTypeSupported(type(audioTrack)))throw Error('codec')
   const duration=await input.getDurationFromMetadata()||await input.computeDuration()
   if(!valid())return
   if(!Number.isFinite(duration)||duration<=0)throw Error('duration')
   buffer=media.addSourceBuffer(type(audioTrack))
   media.duration=duration
   function change(action){
    return new Promise((resolve,reject)=>{
     const clear=()=>{
      buffer.removeEventListener('updateend',done)
      buffer.removeEventListener('error',bad)
      signal.removeEventListener('abort',bad)
     }
     const done=()=>{clear();resolve()}
     const bad=()=>{clear();reject(Error('buffer'))}
     buffer.addEventListener('updateend',done)
     buffer.addEventListener('error',bad)
     signal.addEventListener('abort',bad,{once:true})
     try{action()}catch{bad()}
    })
   }
   let current=Promise.resolve()
   function seek(){
    const epoch=++revision,at=video.currentTime
    const ok=()=>valid()&&epoch===revision
    current=current.then(()=>ok()&&pump(at,ok)).catch(()=>{if(ok())onError()})
   }
   function hasFrame(at){
    const list=video.buffered
    for(let i=0;i<list.length;i++)if(list.start(i)<=at&&at<list.end(i)-.15)return true
    return false
   }
   video.addEventListener('seeking',()=>{if(!hasFrame(video.currentTime))seek()},{signal})
   seek()
   async function pump(at,ok){
    // Seek by decode keyframe, keeping the original timeline and bounded
    // lookahead. Only one generation may write to the SourceBuffer.
    if(buffer.buffered.length)await change(()=>buffer.remove(0,Infinity))
    const chunks=[]
    const add=data=>chunks.push(data)
    const output=new M.Output({target:new M.NullTarget(),format:new M.Mp4OutputFormat({
     fastStart:'fragmented',minimumFragmentDuration:1,onFtyp:add,onMoov:add,onMoof:add,onMdat:add
    })})
    const cancel=()=>{output.cancel().catch(()=>{})}
    stopOutput=cancel
    let finished=false
    try{
     const first=await videoTrack.sink.getKeyPacket(at)||await videoTrack.sink.getFirstPacket()
     if(!first||!ok())return
     const lanes=[]
     function lane(info,packet,isVideo){
      const source=isVideo?new M.EncodedVideoPacketSource(info.codec):new M.EncodedAudioPacketSource(info.codec)
      if(isVideo)output.addVideoTrack(source)
      else output.addAudioTrack(source)
      lanes.push({packet,source,sink:info.sink,meta:{decoderConfig:info.decoderConfig}})
     }
     lane(videoTrack,first,true)
     if(audioTrack){
      const start=await audioTrack.sink.getPacket(Math.max(first.timestamp,0))||await audioTrack.sink.getFirstPacket()
      if(!start)throw Error('audio')
      lane(audioTrack,start,false)
     }
     if(!ok())return
     await output.start()
     async function flush(){
      while(chunks.length&&ok()){
       const data=chunks.shift()
       await change(()=>buffer.appendBuffer(data))
      }
      if(buffer.buffered.length&&ok()){
       started=true
       const trim=video.currentTime-14
       if(buffer.buffered.start(0)+6<trim)await change(()=>buffer.remove(0,trim))
      }
     }
     while(ok()&&lanes.length){
      const index=lanes.length===1||lanes[0].packet.timestamp<=lanes[1].packet.timestamp?0:1
      const lane=lanes[index]
      const ahead=lane.packet.timestamp-video.currentTime
      if(started&&ahead>18&&hasFrame(video.currentTime)){
       await new Promise(resolve=>setTimeout(resolve,200));continue
      }
      await lane.source.add(lane.packet,lane.meta)
      lane.meta=undefined
      if(chunks.length)await flush()
      if(!ok())return
      lane.packet=await lane.sink.getNextPacket(lane.packet)
      if(!lane.packet){lane.source.close();lanes.splice(index,1)}
     }
     if(!ok())return
     await output.finalize()
     finished=true
     await flush()
     if(ok()&&media.readyState==='open')media.endOfStream()
    }finally{
     if(!finished&&stopOutput===cancel)cancel()
     stopOutput=null
    }
   }
  }
 }
 return {attach,detach,source:v=>live.get(v)?.url}
})()
