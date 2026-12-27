// Browser-only sources and offline shelf. The PC, Android app and LAN-only
// guest site retain their own playback and file services.
window.IskraPocket=(()=>{
 const db=window.IskraShelf
 const $=(root,selector)=>root.querySelector(selector)
 const size=n=>n<1048576?Math.ceil(n/1024)+' КБ':(n<1073741824?(n/1048576).toFixed(1)+' МБ':(n/1073741824).toFixed(2)+' ГБ')
 const stamp=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,Math.floor(seconds)%60]
  .slice(seconds>=3600?0:1).map(n=>String(n).padStart(2,'0')).join(':')
 function direct(value){
  const url=new URL(value.trim())
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.href.length>8192||
     url.protocol==='http:'&&!((url.origin===location.origin||window.iskraCross&&url.origin===window.iskraEndpoint)&&isSecureContext))throw Error('url')
  return url.href
 }
 const hls=url=>/\.m3u8(?:$|[?#])/i.test(url||'')
 const installed=()=>navigator.standalone||matchMedia('(display-mode: standalone)').matches
 function init({L,owner,show,dialog,root,main,esc,ic,id,compact,title,remember,track,linked,server,plugins,go,tell,refresh}){
  let rows=[],available=false,job,worker=false,failed='',blocked=false,playDialog,mediaGeneration=0
  const key=(c,season,episode)=>owner+'/'+(c?id(c)+(c.media_type==='tv'?'/'+season+'/'+episode:''):crypto.randomUUID())
  const titleOf=row=>(row.card?title(row.card):row.name)+(row.episode?' · '+row.season+' сезон, '+row.episode+' серия':'')
  const known=c=>rows.filter(r=>r.card&&id(r.card)===id(c))
  const info=r=>r.file?size(r.size):'Онлайн'
  const onShelf=()=>main.dataset.section==='downloads'&&!!$(main,'.pocketShelf')
  const update=()=>{if(onShelf())render();refresh()}
  async function reload(){
   try{
    rows=(await db.list(owner)).sort((a,b)=>b.modified-a.modified)
    for(const row of rows)if(row.card)remember(row.card)
    available=true;blocked=false
   }catch{available=false;blocked=true}
   update()
  }
  // Wait until the offline shell is really installed before claiming readiness.
  if(window.iskraWorker)window.iskraWorker.then(async reg=>{
   if(!reg)return
   if(!reg.active||reg.active.state!=='activated')await navigator.serviceWorker.ready
   worker=true
   status()
  })
  navigator.serviceWorker?.addEventListener('controllerchange',()=>{worker=true;status()})
  db.cleanup().catch(()=>{})
  reload()
  function source(c,mode='choose',preselected){
   const tv=c?.media_type==='tv',links=c?known(c):[]
   const selected=preselected||links[0]
   const box=show(c?title(c):'Добавить видео','<div class="pocketForm"></div>')
   const wrap=$(box,'.pocketForm')
   const action=(name,icon,label,hint='')=>'<button type="button" data-pick="'+name+'">'+ic(icon)+'<span><b>'+esc(label)+'</b>'+(hint?'<small>'+esc(hint)+'</small>':'')+'</span>'+ic('right')+'</button>'
   const back=()=>source(c,'choose',selected)
   if(mode==='choose'||mode==='save'){
    wrap.innerHTML='<div class="pocketChoices">'+links.map((r,i)=>action('open'+i,'play',tv?'Сезон '+r.season+' · Серия '+r.episode:r.file?'Смотреть на устройстве':'Смотреть онлайн',info(r))).join('')+
     (c&&mode!=='save'&&linked()?action('server','play','Смотреть через '+linked(),'Оставьте ISKRA открытой на обоих устройствах'):'')+
     (c&&mode!=='save'&&linked()&&window.IskraAddress.hasManual()?action('manual','gear','Мой Server'):'')+
     action('url','plus','По ссылке','Видео или поток HLS')+
     action('file','download','Из файлов','Сохранить копию в ISKRA')+
     (c&&mode!=='save'?action('plugins','menu','Источники плагинов')+(linked()?'':action('server','gear',window.iskraServer?'Смотреть через Server':'Подключить Server')):'')+'</div>'
    wrap.onclick=e=>{
     const which=e.target.closest('[data-pick]')?.dataset.pick
     if(!which)return
     if(which==='plugins'){dialog.close();plugins(c)}
     else if(which==='server'||which==='manual'){dialog.close();server(c,which==='server'&&!!linked())}
     else if(which.startsWith('open'))play(links[Number(which.slice(4))])
     else source(c,which,selected)
    }
    return
   }
   const fileMode=mode==='file'
   wrap.innerHTML='<button class="pocketBack" type="button">'+ic('left')+'Все источники</button>'+
    (tv?'<div class="pocketSeries"><label>Сезон<input type="number" min="0" max="999" value="'+(selected?.season??1)+'" name="season"></label><label>Серия<input type="number" min="1" max="9999" value="'+(selected?.episode||1)+'" name="episode"></label></div>':'')+
    (!c?'<label>Название<input type="text" name="label" maxlength="100" autocomplete="off" placeholder="Моё видео"></label>':'')+
    (fileMode?'<label class="pocketFile">'+ic('plus')+'<span>Выбрать видео</span><input type="file" accept="video/*,.m4v,.mkv,.mov"></label>':
    '<label>Прямая ссылка<input type="url" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="https://…/film.mp4"></label><label class="pocketOption"><input type="checkbox" name="keep">Запомнить ссылку на этом устройстве</label>')+
    '<small class="pocketHint"></small><p role="status"></p><div class="pocketButtons">'+
    (fileMode?'':'<button class="primary" data-play>'+ic('play')+'Смотреть</button>')+
    '<button class="'+(fileMode?'primary':'secondary')+'" data-save>'+ic('download')+'Сохранить офлайн</button></div>'
   $(wrap,'.pocketBack').onclick=back
   const input=$(wrap,fileMode?'[type=file]':'[type=url]'),hint=$(wrap,'.pocketHint'),feedback=$(wrap,'[role=status]'),save=$(wrap,'[data-save]')
   const numbers=()=>tv?[Number($(wrap,'[name=season]').value),Number($(wrap,'[name=episode]').value)]:[]
   const current=()=>c&&links.find(r=>r.key===key(c,...numbers()))
   function details(){
    const exists=current()?.file
    const live=!fileMode&&hls(input.value)
    save.hidden=live
    save.disabled=!!job||!available||!window.iskraWorker||fileMode&&!input.files[0]
    hint.textContent=live?'HLS доступен только онлайн.':!available||!window.iskraWorker?'Для офлайн-просмотра откройте приложение по HTTPS и разрешите хранение данных.':
     job?'Дождитесь окончания текущей загрузки.':exists?'При сохранении прежняя копия заменится после полной загрузки.':
     fileMode?'Лучше всего подходит MP4 с видео H.264 и звуком AAC.':'Ссылка должна вести на само видео. Для скачивания источник должен разрешать доступ из браузера.'
   }
   if(fileMode)input.onchange=()=>{
    const f=input.files[0]
    $(wrap,'.pocketFile span').textContent=f?f.name+' · '+size(f.size):'Выбрать видео'
    if(!c&&f&&!$(wrap,'[name=label]').value)$(wrap,'[name=label]').value=f.name.replace(/\.[^.]+$/,'').slice(0,100)
    details()
   }
   else{
    if(!c&&selected)$(wrap,'[name=label]').value=selected.name
    input.value=selected?.url||''
    $(wrap,'[name=keep]').checked=!!selected?.url
    input.oninput=details
   }
   if(tv)for(const field of wrap.querySelectorAll('[type=number]'))field.onchange=()=>{
    if(!fileMode){input.value=current()?.url||'';$(wrap,'[name=keep]').checked=!!current()?.url}
    details()
   }
   details()
   async function submit(offline){
    feedback.textContent=''
    const [season,episode]=numbers()
    if(tv&&[...wrap.querySelectorAll('[type=number]')].some(e=>!e.value||!e.checkValidity())){feedback.textContent='Проверьте номер сезона и серии.';return}
    const row={owner,key:!c&&selected?selected.key:key(c,season,episode),card:c?compact(c):null,season,episode,name:$(wrap,'[name=label]')?.value.trim()||'Моё видео'}
    const f=fileMode?input.files[0]:null
    let url=''
    if(fileMode&&!f)return
    if(!fileMode){
     try{url=direct(input.value)}catch{feedback.textContent='Укажите прямую HTTPS-ссылку на видео.';return}
     if($(wrap,'[name=keep]').checked)row.url=url
     else if(current()?.url)row.url=''
    }
    if(!offline){
     if(row.url!==undefined)db.commit(row).then(reload).catch(()=>tell('Ссылка не сохранилась'))
     play({...row,url,modified:row.url?Date.now():0})
     return
    }
    if(job)return
    if(current()?.file&&!save.dataset.confirm){
     save.dataset.confirm='true';save.textContent='Заменить копию';return
    }
    if(hls(url)){details();return}
    start(row,f,url)
   }
   if(!fileMode)$(wrap,'[data-play]').onclick=()=>submit(false)
   save.onclick=()=>submit(true)
  }
  function fromServer(c,url,meta,filename,bytes){
   if(job){dialog.close();go('downloads');return}
   if(!available||!window.iskraWorker){tell('Для сохранения требуется HTTPS и доступ к хранилищу');return}
   const tv=c.media_type==='tv'
   const box=show(title(c),'<div class="pocketForm"><small class="pocketHint">'+esc(filename)+(bytes?' · '+size(bytes):'')+'</small>'+
    (tv?'<div class="pocketSeries"><label>Сезон<input type="number" min="0" max="999" required value="'+(meta?.season??1)+'" name="season"></label><label>Серия<input type="number" min="1" max="9999" required value="'+(meta?.episode||1)+'" name="episode"></label></div>':'')+
    '<p role="status"></p><button class="primary" data-save>'+ic('download')+'Сохранить офлайн</button></div>')
   const button=$(box,'[data-save]'),status=$(box,'[role=status]')
   const selected=()=>{
    const season=tv?Number($(box,'[name=season]').value):undefined
    const episode=tv?Number($(box,'[name=episode]').value):undefined
    return {owner,key:key(c,season,episode),card:compact(c),season,episode,name:filename}
   }
   const check=()=>{
    const exists=rows.some(r=>r.key===selected().key&&r.file)
    status.textContent=exists?'Сохранённая серия или фильм будет заменён после загрузки.':''
    button.textContent=exists?'Заменить копию':'Сохранить офлайн'
   }
   box.oninput=check;check()
   button.onclick=()=>{
    for(const field of box.querySelectorAll('input'))if(!field.reportValidity())return
    try{start(selected(),null,direct(url))}catch{status.textContent='Для сохранения видео нужен Server по HTTPS.'}
   }
  }

  function status(){
   const el=$(main,'.pocketStatus')
   if(!el)return
   el.textContent=blocked?'Не удалось открыть хранилище':!navigator.onLine?'Нет сети · доступны сохранённые видео':
    worker?'Доступно без интернета':window.iskraWorker?'Подготовка офлайн-режима…':'Офлайн-режим недоступен'
   el.classList.toggle('ready',worker)
  }
  function transfer(){
   const el=$(main,'.pocketTransfer')
   if(!el)return
   el.hidden=!job&&!failed
   if(!job){el.textContent=failed;return}
   if(!$(el,'progress')){
    el.innerHTML='<div><b></b><progress></progress><small></small></div><button class="secondary">Отменить</button>'
    $(el,'button').onclick=()=>job?.controller.abort()
   }
   $(el,'b').textContent=titleOf(job.row)
   $(el,'small').textContent=job.loaded?size(job.loaded)+(job.total?' из '+size(job.total):'')+' · Не закрывайте ISKRA':'Подключение…'
   const p=$(el,'progress')
   if(job.total){p.max=job.total;p.value=job.loaded}
   else p.removeAttribute('value')
  }
  async function start(row,file,url){
   if(job)return
   failed=''
   const controller=new AbortController(),signal=controller.signal
   job={row,controller,loaded:0,total:0}
   navigator.storage?.persist?.().catch(()=>{})
   dialog.close();go('downloads')
   try{
    let stream,total,header
    if(file){stream=file.stream();total=file.size;header=file.type}
    else{
     const response=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal})
     if(response.status!==200||!response.url.startsWith('https:')&&new URL(response.url).origin!==location.origin)throw Error('network')
     stream=response.body
     total=response.headers.get('content-encoding')?0:Number(response.headers.get('content-length'))||0
     header=response.headers.get('content-type')||''
     if(/text\/html|mpegurl|dash\+xml/i.test(header))throw Error('format')
    }
    await db.download(row,stream,total,header,signal,(loaded,total)=>{
     job.loaded=loaded;job.total=total;transfer()
    })
    tell('Сохранено на устройстве')
   }catch(e){
    if(e.name!=='AbortError'){
     failed=e.name==='QuotaExceededError'?'Не хватает места. Удалите ненужные видео и повторите.':
      e.message==='format'?'Формат не подходит. Выберите видео MP4, MOV или WebM.':
      e.message==='incomplete'?'Загрузка прервалась. Повторите попытку.':
      file?'Не удалось прочитать файл. Проверьте доступ и свободное место.':'Источник не разрешил скачивание или недоступен. Попробуйте просмотр онлайн или выберите файл.'
     if(!onShelf())tell(failed)
    }
   }finally{controller.abort();job=null;await reload()}
  }
  function render(){
   const total=rows.reduce((n,r)=>n+(r.size||0),0)
   const item=(r,i)=>{
    const art=r.card?.poster_path
    return '<article data-at="'+i+'"><button type="button" class="pocketWatch"><span class="pocketArt">'+(navigator.onLine&&art?'<img alt="" loading="lazy" src="'+esc(L.Api.img(art,'w185'))+'">':'')+ic('play')+'</span><span><b>'+esc(titleOf(r))+'</b><small>'+esc(r.file?'На устройстве · '+info(r):'По ссылке')+'</small></span></button><button class="pocketMore" aria-label="Управление видео">'+ic('more')+'</button></article>'
   }
   main.innerHTML='<div class="content pocketShelf"><div class="heading"><h1>На устройстве</h1><button class="primary pocketAdd">'+ic('plus')+'Добавить</button></div>'+
    '<div class="pocketSummary"><span class="pocketStatus"></span>'+(total?'<span>Занято '+size(total)+'</span>':'')+'</div><div class="pocketTransfer" role="status"></div>'+
    (rows.length?'<div class="pocketItems">'+rows.map(item).join('')+'</div>':'<div class="pocketEmpty">'+ic('download')+'<h2>Видео с собой</h2><p>Выберите файл или сохраните видео по прямой ссылке. Скачанное можно смотреть без ПК и интернета.</p></div>')+
    (installed()?'':'<details class="pocketInstall"><summary>Как установить на телефон</summary><p>На iPhone откройте этот сайт в Safari. В меню «Поделиться» выберите «На экран Домой». Откройте ISKRA с новой иконки и привяжите профиль там.</p><p>На Android выберите «Установить приложение» в меню браузера.</p></details>')+
    '<p class="pocketFoot">Сохранённые копии хранятся только в этом приложении. При очистке данных сайта они удалятся.</p></div>'
   status();transfer()
   $(main,'.pocketAdd').onclick=()=>source(null)
   for(const el of main.querySelectorAll('.pocketItems article')){
    const row=rows[+el.dataset.at]
    $(el,'.pocketWatch').onclick=()=>play(row)
    $(el,'.pocketMore').onclick=()=>{
     const box=show(titleOf(row),'<p class="pocketMessage">'+esc(row.file?'Занято '+size(row.size)+' на этом устройстве.':'Адрес сохранён только в этом приложении.')+'</p><div class="pocketButtons">'+
      (row.url&&!row.file?'<button class="secondary" data-download>Сохранить офлайн</button>':'')+
      '<button class="danger" data-delete>'+(row.file?'Удалить копию':'Удалить ссылку')+'</button></div>')
     if($(box,'[data-download]'))$(box,'[data-download]').onclick=()=>source(row.card,'url',row)
     $(box,'[data-delete]').onclick=async e=>{
      const b=e.currentTarget
      if(!b.dataset.confirm){b.textContent='Подтвердить удаление';b.dataset.confirm='yes';return}
      b.disabled=true
      try{await db.forget(row.key,true);dialog.close();await reload()}
      catch{tell('Не удалось удалить');b.disabled=false}
     }
    }
   }
   for(const el of main.querySelectorAll('.pocketArt img'))el.onerror=()=>el.remove()
  }
  function road(row){
   const c=row.card
   if(!c)return {time:row.position||0,percent:0,handler:(percent,time)=>{if(row.file||row.url&&row.modified)db.commit({key:row.key,owner,position:percent<97?time:0}).catch(()=>{})}}
   const meta=L.Timeline.link(c,row.season,row.episode)
   return L.Timeline.view(L.Utils.hash('iskra-pocket-'+[id(c),row.season,row.episode].join('-')),meta)
  }
  async function play(row){
   playDialog?.close()
   const token=++mediaGeneration
   if(dialog.open)dialog.close()
   const layer=document.createElement('dialog')
   playDialog=layer;layer.id='pocketVideo'
   layer.innerHTML='<video playsinline controls preload="metadata"></video><header><button type="button" aria-label="Закрыть видео">'+ic('left')+'</button><span></span></header><div class="pocketError" role="status" hidden></div><button class="pocketStart" hidden>'+ic('play')+'Смотреть</button>'
   document.body.append(layer)
   const video=$(layer,'video'),bar=$(layer,'header'),error=$(layer,'.pocketError'),start=$(layer,'.pocketStart')
   $(bar,'span').textContent=titleOf(row)
   const timeline=road(row)
   let started=false,seeked=false,closed=false,lastWrite=0,hideTimer,player,localObject
   function save(force=false){
    const pos=video.currentTime,dur=video.duration
    if(!started||!seeked||!Number.isFinite(dur)||!dur||pos<0||!force&&Date.now()-lastWrite<5000)return
    lastWrite=Date.now()
    timeline.handler(Math.min(100,pos/dur*100),pos,dur)
    if(!row.card)row.position=pos/dur<.97?pos:0
   }
   function visibility(){if(document.hidden)save(true)}
   function controls(){
    clearTimeout(hideTimer);bar.classList.remove('quiet')
    if(!video.paused&&!closed&&error.hidden)hideTimer=setTimeout(()=>bar.classList.add('quiet'),2800)
   }
   const cleanup=()=>{
    if(closed)return
    closed=true;clearTimeout(hideTimer);save(true)
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pagehide',visibility)
    video.onpause=video.onplaying=video.onerror=video.ontimeupdate=null
    video.pause();player?.destroy();video.removeAttribute('src');video.load()
    if(localObject)URL.revokeObjectURL(localObject)
    layer.remove()
    if(playDialog===layer)playDialog=null
   }
   layer.addEventListener('close',cleanup,{once:true})
   $(bar,'button').onclick=()=>layer.close()
   document.addEventListener('visibilitychange',visibility)
   window.addEventListener('pagehide',visibility)
   layer.addEventListener('pointermove',controls);layer.addEventListener('pointerdown',controls)
   layer.showModal()
   function fail(msg){
    if(closed)return
    error.textContent=msg;error.hidden=false;start.hidden=true;controls()
   }
   function requestPlay(){
    video.play().catch(e=>{
     if(closed||e.name==='AbortError')return
     if(e.name==='NotAllowedError'){start.hidden=false;return}
     video.onerror()
    })
   }
   start.onclick=requestPlay
   video.onerror=()=>fail(row.file?'Не удалось открыть копию. Проверьте формат видео. Для iPhone подойдёт MP4 с H.264 и AAC.':'Видео недоступно. Проверьте ссылку, подключение и поддержку формата.')
   video.onloadedmetadata=()=>{
    if(!seeked&&Number.isFinite(video.duration)&&timeline.time>0&&timeline.percent<97&&timeline.time<video.duration-1)video.currentTime=timeline.time
    seeked=true
   }
   video.onplaying=()=>{
    if(!started&&row.card)track(row.card)
    started=true;start.hidden=true;error.hidden=true;controls()
   }
   video.onpause=()=>{save(true);controls()}
   video.onended=()=>{save(true);controls()}
   video.ontimeupdate=()=>save()
   try{
    let src=row.url
    if(row.file){
     const saved=await db.nativeFile(row.file)
     if(closed||token!==mediaGeneration)return
     if(saved)src=localObject=URL.createObjectURL(saved)
     else if(navigator.serviceWorker?.controller&&row.size>32*1024*1024){
      src=new URL('./__video/'+row.file,location.href).href
     }else{
      if(row.size>64*1024*1024){fail('Офлайн-режим ещё не готов. Дождитесь подготовки и откройте ISKRA снова.');return}
      const response=await db.response(row.file,new Request(location.href))
      if(!response.ok)throw Error('missing')
      const blob=await response.blob()
      if(closed||token!==mediaGeneration)return
      src=localObject=URL.createObjectURL(blob)
     }
    }else src=direct(src)
    if(hls(src)&&!video.canPlayType('application/vnd.apple.mpegurl')){
     if(!window.Hls)await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='./vender/hls/hls.js';script.onload=resolve;script.onerror=reject
      document.head.append(script)
     })
     if(closed||token!==mediaGeneration)return
     if(!window.Hls?.isSupported())throw Error('hls')
     player=new Hls()
     player.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)video.onerror()})
     player.loadSource(src);player.attachMedia(video)
    }else video.src=src
    requestPlay()
   }catch{if(!closed)video.onerror()}
  }
  function watch(c){
   const entries=known(c)
   if(!entries.length){source(c);return}
   const best=entries.map(row=>({row,updated:road(row).updated||0})).sort((a,b)=>b.updated-a.updated)[0]
   play(best.row)
  }
  function actions(c){
   const entries=known(c)
   return '<button class="secondary" data-go="pocketSources">'+ic(entries.length?'menu':'download')+
    (entries.length?(c.media_type==='tv'?'Серии и источники':'Источники'):'Сохранить офлайн')+'</button>'
  }
  window.addEventListener('online',status)
  window.addEventListener('offline',status)
  return {watch,source,actions,render,fromServer,has:c=>known(c).length>0,local:c=>known(c).some(r=>r.file),cards:()=>rows.filter(r=>r.file&&r.card).map(r=>r.card),
   async clear(){job?.controller.abort();await db.clear(owner)}}
 }
 return {init}
})()
