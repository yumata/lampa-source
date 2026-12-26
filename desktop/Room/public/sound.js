// Indexed files and local streams. The library and the host share the same track and seek logic.
window.IskraSound=class {
 static label(t,i){
  const tags=t.Tags||t.tags||{},lang=(tags.Language||tags.language||'').toLowerCase()
  const name=({ru:'Русский',rus:'Русский',eng:'Английский',en:'Английский',jpn:'Японский',ukr:'Украинский',kor:'Корейский',deu:'Немецкий',fra:'Французский'})[lang]||(!lang||lang==='und'?'Язык не указан':lang)
  return (i+1)+'. '+[name,tags.Title||tags.title,t.codec_name?.toUpperCase(),({1:'моно',2:'стерео',6:'5.1',8:'7.1'})[t.channels]].filter(Boolean).join(' · ')
 }
 constructor(video,url,notify){
  this.video=video;this.url=url;this.notify=notify;this.tracks=[];this.index=-1;
  this.abort=new AbortController();
  for(const name of ['playing','seeked','timeupdate','volumechange','ratechange','pause','waiting','seeking','ended']){
   video.addEventListener(name,()=>this.sync(name),{signal:this.abort.signal})
  }
 }
 async prepare(host=false,preferred=-1,known=null){
  const v=this.video;this.host=host
  try{
   let tracks=known
   if(!tracks){
    const res=await fetch(this.url+'?iskra=tracks',{signal:AbortSignal.any([this.abort.signal,AbortSignal.timeout(20000)])})
    if(!res.ok)throw Error()
    tracks=await res.json()
   }
   this.tracks=Array.isArray(tracks)?tracks:[]
   if(this.abort.signal.aborted)return
   if(!this.tracks.length){this.notify('В файле нет звуковой дорожки');return}
   const idx=this.tracks[preferred]?preferred:Math.max(0,this.tracks.findIndex(t=>/^(rus|ru)$/i.test(t.Tags?.Language)))
   this.defaultIndex=idx
   const audio=this.tracks[idx]
   const supported=/^(aac|mp3|opus|vorbis|flac)$/i.test(audio.codec_name)
   if(!host&&supported&&v.audioTracks?.length===this.tracks.length){
    this.useNative(idx)
   }else if(host||preferred>=0||idx>0||!supported||v.audioTracks?.length===0){
    await this.select(idx)
   }else if(!host&&typeof v.webkitAudioDecodedByteCount==='number'){
    this.checkSilent=true
   }
  }catch{
   if(!this.abort.signal.aborted&&(!v.audioTracks?.length&&v.webkitAudioDecodedByteCount===0))
    this.notify(this.url.includes('/voice/')?'Не удалось прочитать звук потока. Попробуйте VLC или сохраните фильм.':'Не удалось проверить звук. Нужны FFmpeg и FFprobe на компьютере ведущего.')
  }
 }
 useNative(i){
  const v=this.video
  this.clear()
  this.checkSilent=typeof v.webkitAudioDecodedByteCount==='number'
  this.firstTime=null;this.startBytes=v.webkitAudioDecodedByteCount
  this.defaultIndex=i
  const tracks=Array.from(v.audioTracks||[])
  tracks.forEach((x,n)=>{if(i!==n)x.enabled=false})
  if(tracks[i])tracks[i].enabled=true
 }
 async select(i){
  const v=this.video
  if(this.abort.signal.aborted||!Number.isFinite(v.duration)||!v.duration)return
  this.clear();this.checkSilent=false;this.blocked=false
  if(i<0||!this.tracks[i])return
  this.index=i
  const a=this.audio=new Audio()
  a.preload='auto';a.crossOrigin='anonymous';a.volume=v.volume;a.playbackRate=v.playbackRate
  a.src=this.url+'?iskra=pcm&track='+i+'&length='+v.duration
  this.originalMute=v.muted;v.muted=true;this.waiting=false
  try{
   await new Promise((resolve,reject)=>{
    const timeout=setTimeout(reject,11000)
    a[this.host?"onloadeddata":"onloadedmetadata"]=()=>{clearTimeout(timeout);resolve()}
    a.onerror=()=>{clearTimeout(timeout);reject()}
    a.load()
   })
   if(this.audio!==a)return
   a.onerror=()=>this.fail(a)
   this.sync('seeked')
  }catch{this.fail(a)}
 }
 fail(a){
  if(this.audio!==a)return
  this.clear()
  this.notify('Дорожка не открылась. Выберите другую в меню звука.')
 }
 sync(name){
  const v=this.video,a=this.audio
  if(!a){
   if(this.checkSilent&&name==='timeupdate'&&!v.paused&&v.readyState>=3){
    this.firstTime??=v.currentTime
    if(v.webkitAudioDecodedByteCount>(this.startBytes||0))this.checkSilent=false
    else if(v.currentTime-this.firstTime>1.2)this.select(this.defaultIndex??0)
   }
   return
  }
  if(name==='waiting'||name==='seeking')this.waiting=true
  if(name==='playing'||name==='seeked')this.waiting=false
  a.volume=v.volume
  if(v.paused||v.ended||v.seeking||this.waiting)a.pause()
  if(!a.readyState||v.seeking)return
  const drift=a.currentTime-v.currentTime
  if(name==='seeked'||Math.abs(drift)>.32&&!a.seeking)a.currentTime=v.currentTime
  a.playbackRate=v.playbackRate*(Math.abs(drift)>.065?drift>0?.98:1.02:1)
  if(!v.paused&&!v.ended&&!this.waiting&&a.paused&&!this.blocked){
   a.play().catch(e=>{if(e.name==='NotAllowedError'&&a===this.audio){this.blocked=true;this.notify('Нажмите ▶ для включения звука');this.video.dispatchEvent(new Event('soundblocked'))}})
  }
  if(name==='pause')this.blocked=false
 }
 capture(){
  const stream=this.video.captureStream()
  if(this.audio){
   const tracks=this.audio.captureStream().getAudioTracks()
   if(!tracks.length)throw Error('audio track unavailable')
   for(const track of stream.getAudioTracks()){stream.removeTrack(track);track.stop()}
   stream.addTrack(tracks[0])
  }
  return stream
 }
 clear(){
  const a=this.audio
  if(!a)return
  this.audio=null;this.index=-1;a.onerror=null;a.pause();a.removeAttribute('src');a.load()
  this.video.muted=this.originalMute
 }
 destroy(){this.abort.abort();this.clear()}
}
