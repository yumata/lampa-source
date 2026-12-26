// ISKRA transport for the built-in HTML5 player. Lampa still owns streams,
// subtitles, playlists, progress and the return callback.
window.iskraPlayer=function(L){
 const paths={
  back:'M21 12H3M11 4l-8 8 8 8',
  play:'M6 3v18l15-9Z',pause:'M7 4v16M17 4v16',
  jump:'M4 8a9 9 0 1 1 0 9M4 2v6h6',
  sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6',
  full:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  subs:'M2 5h20v14H2ZM6 11h3m4 0h5M6 15h6m4 0h2',
  next:'M4 4v16l12-8ZM20 4v16',list:'M3 5h18M3 12h18M3 19h18',
  audio:'M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4',
  more:'M4 12h.1m7.9 0h.1m7.9 0h.1'
 }
 const icon=k=>'<svg viewBox="0 0 24 24" fill="'+(['play','next'].includes(k)?'currentColor':'none')+'" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="'+(['pause','more'].includes(k)?3.75:1.85)+'"><path d="'+paths[k]+'"/></svg>'
 const button=(name,label,body=icon(name))=>'<button type="button" data-act="'+name+'" title="'+label+'" aria-label="'+label+'">'+body+'</button>'
 const time=n=>{
  n=Number.isFinite(n)?Math.max(0,Math.floor(n)):0
  const pad=x=>String(x).padStart(2,'0')
  return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60)
 }
 let dispose=()=>{}
 L.Player.listener.follow('destroy',()=>dispose())
 L.Player.listener.follow('ready',data=>{
  dispose()
  const player=L.Player.render()?.[0]||document.querySelector('.player')
  const v=L.PlayerVideo.video()
  if(data.iptv||data.youtube||!(v instanceof HTMLVideoElement)||!player)return
  const events=new AbortController()
  const on=(node,event,fn,capture=false)=>node.addEventListener(event,fn,{signal:events.signal,capture})
  const ui=document.createElement('div');ui.id='iskraControls'
  const jump=icon('jump')+'<small>10</small>'
  ui.innerHTML=`<div class="filmTop">${button('back','Закрыть плеер')}<b></b></div>
  <div class="playerFeedback" role="status" hidden></div>
  <div class="filmBottom">
   <div class="transportTime"><span></span><input name="seek" type="range" min="0" max="10000" value="0" aria-label="Позиция просмотра"><span></span></div>
   <div class="transportRow">
    ${button('play','Пауза или воспроизведение')}${button('reverse','Назад на 10 секунд',jump)}${button('forward','Вперёд на 10 секунд',jump)}
    ${button('sound','Звук')}<input name="volume" type="range" min="0" max="100" aria-label="Громкость">
    <div class="spacer"></div>
    ${button('next','Следующая серия')}${button('list','Эпизоды')}${button('speed','Скорость','1×')}${button('audio','Аудио и субтитры · A',icon('subs')+'<span>Аудио и субтитры</span>')}${button('more','Настройки плеера')}${button('full','На весь экран')}
   </div>
   <div class="playerPopup" hidden></div>
  </div>`
  const find=s=>ui.querySelector(s),control=k=>find('[data-act="'+k+'"]')
  find('b').textContent=data.title||data.card?.title||data.card?.name||'Просмотр'
  const seek=find('[name=seek]'),volume=find('[name=volume]'),popup=find('.playerPopup'),notice=find('.playerFeedback')
  let hide,msg,click,sound,drag=false,prior=1
  const native=k=>player.querySelector('.player-panel__'+k+':not(.hide)')
  const run=k=>{const el=native(k);if(el)window.jQuery(el).trigger('hover:enter');else notify('Недоступно для этого видео')}
  const notify=text=>{notice.hidden=false;notice.textContent=text;clearTimeout(msg);msg=setTimeout(()=>notice.hidden=true,3700);show()}
  function show(){
   ui.classList.remove('quiet');clearTimeout(hide)
   if(!v.paused&&popup.hidden&&!drag)hide=setTimeout(()=>ui.classList.add('quiet'),1900)
  }
  function clock(){
   const ok=Number.isFinite(v.duration)&&v.duration>0
   seek.disabled=!ok
   if(!drag)seek.value=ok?Math.round(v.currentTime/v.duration*10000):0
   const pos=drag?seek.value*v.duration/10000:v.currentTime
   seek.previousElementSibling.textContent=time(pos)
   seek.nextElementSibling.textContent=ok?'−'+time(v.duration-pos):'--:--'
   seek.style.setProperty('--fill',seek.value/100+'%')
   const visible=data.playlist?.length>1||L.Player.playdata()?.playlist?.length>1||!!native('playlist-buttons')?.querySelector('.player-panel__next:not(.hide)')
   control('list').hidden=!visible
   control('next').hidden=!visible
  }
  function paintVolume(){
   const off=!v.volume||v.muted&&!sound?.audio
   volume.value=off?0:Math.round(v.volume*100)
   volume.style.setProperty('--fill',volume.value+'%')
   control('sound').innerHTML=icon(off?'mute':'sound')
  }
  function volumeTo(n){
   if(v.volume)prior=v.volume
   if(!sound?.audio)v.muted=false
   L.PlayerVideo.volume(Math.min(1,Math.max(0,n)));paintVolume()
  }
  function paint(){
   control('play').innerHTML=icon(v.paused?'play':'pause')
   control('play').title=v.paused?'Смотреть':'Пауза'
   control('speed').textContent=v.playbackRate+'×'
   paintVolume();clock();show()
  }
  function menu(items){
   popup.replaceChildren()
   for(const [label,selected,fn] of items){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.className=selected?'chosen':''
    b.onclick=e=>{e.stopPropagation();popup.hidden=true;fn();show()}
    popup.append(b)
   }
   popup.hidden=false;show()
  }
  function audioMenu(){
   if(events.signal.aborted||popup.dataset.key!=='audio')return
   popup.replaceChildren();popup.hidden=false;show()
   const title=document.createElement('div');title.className='langHead';title.textContent='Аудио и субтитры'
   const close=document.createElement('button');close.textContent='×';close.title='Закрыть';close.onclick=()=>{popup.hidden=true;show()}
   title.append(close);popup.append(title)
   const columns=document.createElement('div');columns.className='langColumns';popup.append(columns)
   const group=name=>{
    const section=document.createElement('section'),head=document.createElement('h3')
    head.textContent=name;section.append(head);columns.append(section)
    return (text,active,fn,small='',disabled=false)=>{
     const b=document.createElement('button')
     b.type='button';b.disabled=disabled;b.className=active?'chosen':''
     b.setAttribute('aria-pressed',String(!!active))
     const check=document.createElement('span');check.textContent=active?'✓':''
     const body=document.createElement('span');body.textContent=text
     if(small){const meta=document.createElement('em');meta.textContent=small;body.append(meta)}
     b.append(check);b.append(body)
     b.onclick=async e=>{
      e.stopPropagation()
      const pos=section.scrollTop
      try{await fn()}catch{notify('Не удалось переключить дорожку')}
      if(!popup.hidden&&popup.dataset.key==='audio'&&section.isConnected){
       const i=Array.from(columns.children).indexOf(section)
       audioMenu();const next=popup.querySelectorAll('section')[i];if(next)next.scrollTop=pos
      }
     }
     section.append(b)
    }
   }
   const audio=group('Аудио'),sub=group('Субтитры')
   const silent=+volume.value===0
   audio('Без звука',silent,()=>volumeTo(silent?prior:0))
   const normalVolume=()=>{if(!Number(volume.value))volumeTo(prior||1)}
   const nativeAudio=Array.from(v.audioTracks||[])
   if(info?.audio?.length&&sound){
    const idx=sound.audio?sound.index:nativeAudio.findIndex(x=>x.enabled)
    info.audio.forEach((t,i)=>{
     const label=M.label(t,i)
     audio(label.main,!silent&&i===(idx>=0?idx:0),async()=>{
      normalVolume()
      await selectAudio(i)
     },label.detail)
    })
   }else if(nativeAudio.length){
    nativeAudio.forEach((t,i)=>audio(M.label(M.normalize(t),i).main,!silent&&t.enabled,()=>{
     sound?.clear();nativeAudio.forEach((x,j)=>x.enabled=i===j);M.patch(mediaKey,{audio:i});normalVolume()
    }))
   }else if(native('tracks'))audio('Озвучка источника',false,()=>{popup.hidden=true;run('tracks')})
   else if(!pending)audio('Системный звук',!silent,()=>{sound?.clear();normalVolume()})
   const nativeSubs=Array.from(v.textTracks||[]).filter(t=>['subtitles','captions'].includes(t.kind))
   sub('Отключены',caption.index<0&&!caption.external&&!nativeSubs.some(t=>t.mode==='showing'),()=>{
    caption.clear();M.patch(mediaKey,{sub:-1})
   })
   if(info?.sub.length){
    info.sub.forEach((t,i)=>{
     const label=M.label(t,i)
     sub(label.main,caption.index===i,()=>{caption.select(i);M.patch(mediaKey,{sub:i})},M.graphic(t)?'Графические · доступны в VLC':label.detail,M.graphic(t))
    })
   }else if(nativeSubs.length){
    nativeSubs.forEach((t,i)=>sub(M.label(M.normalize(t),i).main,t.mode==='showing',()=>{caption.clear();t.mode='showing'}))
   }else if(native('subs'))sub('Субтитры источника',false,()=>{popup.hidden=true;run('subs')})
   sub(caption.external||'Открыть SRT или VTT',!!caption.external,()=>{
    const f=document.createElement('input');f.type='file';f.accept='.srt,.vtt'
    f.onchange=async()=>{await caption.file(f.files[0]);if(!popup.hidden)audioMenu()};f.click()
   })
   if(pending||probeError){
    const status=document.createElement('button')
    status.className='langStatus';status.disabled=!!pending;status.textContent=pending?'Проверяем файл…':probeError+' Проверить ещё раз'
    status.onclick=()=>{prepareSound(true);audioMenu()};popup.append(status)
   }
  }
  function skip(delta){
   if(Number.isFinite(v.duration))v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+delta))
   show()
  }
  function action(k){
   const open=popup.dataset.key===k&&!popup.hidden
   popup.hidden=true;popup.dataset.key=k;show()
   if(open)return
   switch(k){
    case 'back':L.Player.close();break
    case 'play':L.PlayerVideo.playpause();break
    case 'forward':skip(10);break
    case 'reverse':skip(-10);break
    case 'sound':volumeTo(+volume.value?0:prior);break
    case 'audio':audioMenu();break
    case 'list':run('playlist');break
    case 'more':{
     const rows=[['Настройки плеера',false,()=>run('settings')]]
     for(const [key,label] of [['quality','Качество'],['pip','Картинка в картинке'],['playlist','Эпизоды'],['playinfo','О видео']])
      if(native(key))rows.push([label,false,()=>run(key)])
     menu(rows);break
    }
    case 'next':case 'subs':run(k);break
    case 'speed':menu([.5,.75,1,1.25,1.5,1.75,2].map(r=>[r+'×',v.playbackRate===r,()=>L.PlayerVideo.speed(r)]));break
    case 'full':(document.fullscreenElement?document.exitFullscreen():player.requestFullscreen()).catch(()=>notify('Для полного экрана нажмите F11'));break
   }
  }
  player.classList.add('iskraPlaying');player.append(ui)
  on(ui,'pointermove',show)
  on(ui,'pointerleave',()=>{if(!v.paused&&popup.hidden&&!drag&&notice.hidden)ui.classList.add('quiet')})
  for(const name of ['mousedown','mouseup','touchstart','touchend','mousemove'])on(ui,name,e=>e.stopPropagation())
  on(ui,'click',e=>{
   e.stopPropagation();show()
   const b=e.target.closest('[data-act]')
   if(b)return action(b.dataset.act)
   if(popup.contains(e.target))return
   if(!popup.hidden){popup.hidden=true;return}
   if(e.target!==ui)return
   clearTimeout(click);click=setTimeout(()=>action('play'),215)
  })
  on(ui,'dblclick',e=>{e.stopPropagation();if(e.target===ui){clearTimeout(click);action('full')}})
  on(window,'keydown',e=>{
   if(!player.isConnected||document.querySelector('dialog[open],.selectbox__body.show,.modal')||e.ctrlKey||e.altKey)return
   const ctrl=L.Controller.enabled()?.name||''
   if(!/^player($|_panel|-panel|-loading)/.test(ctrl))return
   const k=({Space:'play',KeyK:'play',ArrowRight:'forward',ArrowLeft:'reverse',KeyJ:'reverse',KeyL:'forward',KeyF:'full',KeyA:'audio',KeyM:'sound',Escape:'back'})[e.code]
   if(!k)return
   if(e.code==='Space'&&e.target.closest?.('button:focus-visible'))return
   e.preventDefault();e.stopImmediatePropagation()
   if(k==='back'&&!popup.hidden){popup.hidden=true;show();return}
   if(!e.repeat||k==='forward'||k==='reverse')action(k)
  },true)
  on(volume,'input',()=>volumeTo(+volume.value/100))
  on(seek,'input',()=>{drag=true;clock();show()})
  on(seek,'change',()=>{if(Number.isFinite(v.duration))v.currentTime=v.duration*seek.value/10000;drag=false;show()})
  on(seek,'pointercancel',()=>{drag=false;clock();show()})
  on(v,'timeupdate',clock);on(v,'volumechange',paintVolume)
  for(const event of ['play','playing','pause','ratechange','loadedmetadata'])on(v,event,paint)
  const M=window.IskraMedia
  const local=data.iskraLocal&&data.iskraLocal===data.url&&/^http:\/\/127\.0\.0\.1:\d+\//.test(data.url)
  let target=local?data.url:'',mediaKey=data.iskraKey||'',pending,probeError='',info,chosenByUser=false
  if(!local){
   try{
    const src=new URL(data.url)
    const hash=src.searchParams.get('link'),ix=src.searchParams.get('index')
    if(window.iskraEndpoint&&src.origin===window.iskraEndpoint&&/^\/stream(\/|$)/.test(src.pathname)){
     mediaKey=M.torrentKey(hash,ix);target=M.torrentURL(hash,ix,src.pathname)
    }
   }catch{}
  }
  const caption=M.captions(v,player,target,notify,events.signal)
  const repaintMenu=()=>{if(!events.signal.aborted&&popup.dataset.key==='audio'&&!popup.hidden)audioMenu()}
  async function selectAudio(i){
   if(!v.duration||!Number.isFinite(v.duration)){notify('Дождись начала видео');return}
   chosenByUser=true
   const nativeTracks=Array.from(v.audioTracks||[])
   if(nativeTracks.length===info.audio.length&&/^(aac|mp3|opus|vorbis|flac)$/i.test(info.audio[i]?.codec_name)){
    sound.useNative(i)
   }else{
    const start=sound.select(i)
    repaintMenu()
    await start
    if(sound.index!==i)return
   }
   M.patch(mediaKey,{audio:i});paintVolume()
  }
  function prepareSound(force=false){
   if(pending||!target)return pending
   probeError=''
   pending=M.load(mediaKey,target,force).then(async rows=>{
    if(events.signal.aborted)return
    info=rows;sound.tracks=rows.audio
    const pref=M.preference(mediaKey,info)
    if(!caption.external&&pref.sub>=0&&!M.graphic(rows.sub[pref.sub]))caption.select(pref.sub)
    if(!chosenByUser&&info.audio.length){
     const apply=()=>{
      if(events.signal.aborted||chosenByUser)return
      sound.prepare(false,pref.audio>=0?pref.audio:(data.voiceIndex??-1),info.audio).then(()=>{paintVolume();repaintMenu()})
     }
     if(v.readyState)apply();else v.addEventListener('loadedmetadata',apply,{once:true,signal:events.signal})
    }
    updateMarkers()
   }).catch(e=>{probeError=e.message||'Не удалось проверить файл.'})
    .finally(()=>{pending=null;repaintMenu()})
   return pending
  }
  if(target){
   sound=new IskraSound(v,target,notify)
   prepareSound()
  }
  let markers=[]
  function updateMarkers(){
   markers=(info?.chapters||[]).map(x=>({...x,kind:/opening|intro|заставк|опенинг|вступление|начальные титры/i.test(x.title)?'intro':/ending|credits|титры|эндинг/i.test(x.title)?'credits':''})).filter(x=>x.kind&&x.end>x.start&&x.end-x.start<450)
   for(const part of data.iskraMarkers||[])if(!markers.some(m=>m.kind===part.kind))markers.push(part)
   markTime()
  }
  const jumpPart=document.createElement('button');jumpPart.className='skipSection';jumpPart.hidden=true
  player.append(jumpPart)
  function markTime(){
   const part=markers.find(x=>v.currentTime>=x.start&&v.currentTime<x.end-1)
   jumpPart.hidden=!part
   if(part){
    jumpPart.textContent=part.kind==='intro'?'Пропустить заставку':'Пропустить титры'
    jumpPart.onclick=e=>{e.stopPropagation();v.currentTime=Math.min(part.end,v.duration);show()}
   }
  }
  on(v,'timeupdate',markTime)
  updateMarkers()
  window.iskraEpisodeStarted?.(data,v,events.signal,parts=>{if(!events.signal.aborted){data.iskraMarkers=parts;updateMarkers()}})
  paint()
  if(!v.volume)notify('Звук выключен · нажмите M или увеличьте громкость')
  dispose=()=>{events.abort();clearTimeout(hide);clearTimeout(msg);clearTimeout(click);sound?.destroy();jumpPart.remove();ui.remove();player.classList.remove('iskraPlaying');dispose=()=>{}}
 })
}
