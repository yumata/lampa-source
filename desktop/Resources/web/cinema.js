(function(){

'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let keyboard=false;
window.addEventListener('keydown',()=>{keyboard=true;document.documentElement.classList.add('keysOnly')},true);
window.addEventListener('pointerdown',()=>{keyboard=false;document.documentElement.classList.remove('keysOnly')},true);
function appear(el){
 if(!el||keyboard||motion.matches)return;
 el.enterEffect?.cancel();
 el.enterEffect=el.animate([{opacity:.45,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.19,.78,.24,1)'})
}
const native=m=>window.chrome?.webview?.postMessage(m);
const dismiss=()=>native('dismiss-menu');
window.addEventListener('pointerdown',e=>{if(!e.target.closest('.lampa-desktop-menu,[data-go="desktop"]'))dismiss()},true);
window.addEventListener('wheel',dismiss,{passive:true,capture:true});
window.addEventListener('keydown',e=>{if(e.key==='Escape')dismiss()},true);
const icons={
 phone:'<rect x="5.5" y="2" width="13" height="20" rx="3"/><path d="M11 18.5h2"/>',
 bell:'<path d="M5 10a7 7 0 0 1 14 0c0 6 2 6 2 7H3c0-1 2-1 2-7M9 20a4 4 0 0 0 6 0"/>',
 download:'<path d="M12 2v13m-5-5 5 5 5-5M3 16v5h18v-5"/>',
 upgrade:'<path d="M12 17V4m-5 5 5-5 5 5M6 20h12"/>',
 profile:'<circle cx="12" cy="8" r="4"/><path d="M3 21c0-9 18-9 18 0"/>',
 people:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2c0-5 14-5 14 0v2m0-15a3.5 3.5 0 0 1 0 6.5M18 14q4 1 4 4v2"/>',
 play:'<path fill="currentColor" stroke="none" d="M5 3.8q0-2 2-1l14 8.2q1.6 1 0 2L7 21.2q-2 1-2-1Z"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m4 12 5 5L20 6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',
 search:'<circle cx="10.6" cy="10.6" r="7.5"/><path d="m16 16 5 5"/>',
 gear:'<path d="m9.5 3 .5-1h4l.8 2.5 2.1 1.3 2.6-.5 2 3.4-1.8 2v2.6l1.8 2-2 3.4-2.6-.5-2.1 1.3L14 22h-4l-.8-2.5-2.1-1.3-2.6.5-2-3.4 1.8-2v-2.6l-1.8-2 2-3.4 2.6.5 2.1-1.3Z"/><circle cx="12" cy="12" r="3.3"/>',
 more:'<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>',
 right:'<path d="m9 5 7 7-7 7"/>',left:'<path d="m15 5-7 7 7 7"/>',
 close:'<path d="m5 5 14 14m0-14L5 19"/>',star:'<path fill="currentColor" stroke="none" d="M12 1 15.3 8 23 9 17.5 14.6 19 22 12 18.5 5 22l1.5-7.4L1 9l7.7-1Z"/>',
 eye:'<path d="M2 12Q12-3 22 12 12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
 rank:'<path d="M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z"/>',
 shuffle:'<path d="M3 6h2c6 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 4-2 5-4m4-6q2-2 4-2h3m-3-3 3 3-3 3"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>'
};
const ic=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(action,icon,txt,props='')=>`<button type="button" data-go="${action}" title="${esc(txt)}" aria-label="${esc(txt)}" ${props}>${ic(icon)}</button>`;
const genre={28:'Боевик',12:'Приключения',16:'Мультфильм',35:'Комедия',80:'Криминал',99:'Документальный',18:'Драма',10751:'Семейный',14:'Фэнтези',36:'История',27:'Ужасы',10402:'Музыка',9648:'Детектив',10749:'Мелодрама',878:'Фантастика',53:'Триллер',10752:'Военный',37:'Вестерн',10765:'Фантастика',10759:'Боевик и приключения',10762:'Детский',10768:'Война и политика'};
const defaultLevels=['S','A','B','C','D'],labels=['Лучшие','Отличные','Хорошие','На один раз','Не понравились'];
const pages={media:'Медиатека',releases:'Новинки',home:'Главная',browse:'Рекомендации',later:'На потом',downloads:'Загрузки',queue:'Очередь',seen:'Просмотрено',tiers:'Тир-лист',history:'История',playlists:'Плейлисты',sections:'Разделы',catalog:'Каталог'};
const timer=setInterval(()=>{
 if(!window.appready||!window.Lampa)return;
 clearInterval(timer);
 if(!Lampa.Account?.Permit?.child){start(Lampa);window.iskraPlayer?.(Lampa)}
},160);

function start(L){

const prefix='cinema-v2-local';
const previousProfile=L.Account.Permit?.profile?.id;
if(previousProfile&&/^\d+$/.test(previousProfile)&&!localStorage.getItem(prefix+'-profiles')&&!localStorage.getItem(prefix)){
 const previous='cinema-v2-'+previousProfile;
 for(const k of Object.keys(localStorage))if(k===previous||k.startsWith(previous+'-')){
  try{localStorage.setItem(prefix+k.slice(previous.length),localStorage.getItem(k))}catch{}
 }
}
const profiles=load(prefix+'-profiles');if(!Object.keys(profiles).length)profiles.main={name:'Зритель',avatar:'🍿'};
const current=Object.keys(profiles).find(p=>p===localStorage.getItem(prefix+'-current'))||Object.keys(profiles)[0];
const key=current==='main'?prefix:prefix+'-'+current;
const me=profiles[current];
window.IskraMedia.init(key)
function saveProfiles(){localStorage.setItem(prefix+'-profiles',JSON.stringify(profiles))}
if(!me.uid){me.uid=crypto.randomUUID().slice(0,8);saveProfiles()}
function load(k){try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
const state=Object.assign({seen:{},later:{},skip:{},lists:{},filters:[],friends:[],playlists:[],actors:{},following:{},shows:{}},load(key));
const catalog=new Map(),memo=new Map(),expiry=new Map();
const defaults=defaultLevels.map((id,i)=>({id,name:id,desc:labels[i],color:['#ff998b','#f9b5a0','#dcc0d6','#99ceae','#8ab2c7'][i]}));
function grades(){return validGrades(state.grades)}
function validGrades(rows){
 return Array.isArray(rows)&&rows.length&&rows.every(t=>/^[a-zA-Z0-9_-]{1,40}$/.test(t?.id)&&/^#[a-fA-F0-9]{6}$/.test(t.color)&&typeof t.name==='string')?rows:defaults
}
const grade=id=>grades().find(g=>g.id===id),rankCode=id=>grades().findIndex(g=>g.id===id);
function taste(id){const p=rankCode(id);return p<0?1:grades().length===1?4:Math.round(6-10*p/(grades().length-1))}
function avatar(u){
 const src=IskraPortrait.src(u.photo,'photo')
 return src?'<img alt="" src="'+esc(src)+'">':esc(u.chosen?u.avatar:Array.from(u.name)[0]?.toUpperCase())
}

const root=document.createElement('div');root.id='cinema';root.hidden=true;
root.innerHTML=`<header><button class="brand" data-go="home" aria-label="ISKRA · Главная"><img src="icons/iskra.svg" alt="ISKRA" draggable="false"></button>
<nav aria-label="Основные разделы">
 <button data-go="home">Главная</button>
 <button data-go="catalog">Каталог</button>
 <button data-go="browse">Рекомендации</button><button data-go="media">Медиатека</button>
 <button data-go="playlists">Плейлисты</button><button data-go="tiers">Тир-листы</button></nav>
<div class="tools">${btn('devices','phone','Мои устройства')}${btn('upgrade','upgrade','Обновить ISKRA','class="updateIcon" hidden')}${btn('downloads','download','Загрузки и очередь','class="jobsIcon"')}${btn('search','search','Поиск')}<button class="avatar32" data-go="profile" aria-label="Профиль и друзья" title="Профиль и друзья">${avatar(me)}</button>${btn('options','menu','Меню','aria-expanded="false"')}</div></header><main></main>`;
document.body.append(root);
document.dispatchEvent(new Event('iskra-ready'));
const desk=document.createElement('div');
desk.id='deskMenu';desk.hidden=true;
desk.innerHTML=[['news','bell','Уведомления и подписки'],['settings','gear','Настройки'],['plugins','plus','Плагины'],['desktop','more','Приложение · F10']].map(([k,i,n])=>`<button data-go="${k}">${ic(i)}${n}</button>`).join('');
$('header',root).append(desk);
const hideOptions=()=>{desk.hidden=true;$('[data-go=options]',root).setAttribute('aria-expanded','false')};
window.addEventListener('pointerdown',e=>{if(!e.target.closest('#deskMenu,[data-go=options]'))hideOptions()},true);
window.addEventListener('keydown',e=>{if(!desk.hidden&&e.key==='Escape'){hideOptions();e.preventDefault();e.stopImmediatePropagation()}},true);
for(const type of ['wheel','mousewheel'])window.addEventListener(type,e=>{
 if(!desk.hidden)hideOptions();
 if(type==='wheel'&&e.target.closest?.('#cinemaDialog .cropField canvas,.previewFloat'))return
 if(e.target.closest?.('#cinema,#cinemaDialog,.scroll,.activity--active,.head,.wrap__left,.settings,.selectbox'))e.stopImmediatePropagation()
},{capture:true,passive:true});
const main=$('main',root);
root.addEventListener('error',e=>{
 const image=e.target;
 if(!image.matches?.('.tile img,.pick img'))return;
 const tile=image.closest('.tile,.pick'),c=catalog.get(tile.dataset.key);
 if(c?.poster_path&&c.backdrop_path&&!image.dataset.fallback){
  image.dataset.fallback='true';
  image.src=L.Api.img(tile.classList.contains('poster')?c.backdrop_path:c.poster_path,'w500');
 }else image.remove();
},true);
const dialog=document.createElement('dialog');dialog.id='cinemaDialog';document.body.append(dialog);
dialog.addEventListener('cancel',()=>{joinAfter=''});
const toast=document.createElement('div');toast.id='cinemaToast';toast.setAttribute('role','status');document.body.append(toast);
let toastTimer,devices,pocket;
function tell(msg){toast.textContent=msg;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2200)}
window.IskraUpdates?.attach($('.updateIcon',root),tell)
function save(){try{$$('.linkedLists').forEach(el=>el.refreshLists?.());localStorage.setItem(key,JSON.stringify(state));devices?.edited()}catch{tell('Недостаточно места для сохранения изменений')}}
const id=c=>(c.media_type==='tv'||c.original_name||c.first_air_date?'tv':'movie')+'_'+Number(c.id);
const title=c=>c.title||c.name||c.original_title||c.original_name||'Без названия';
const year=c=>(c.release_date||c.first_air_date||'').slice(0,4);
const genres=c=>(c.genre_ids||c.genres?.map(g=>g.id)||[]).map(Number);
const unique=cards=>[...new Map(cards.filter(Boolean).map(c=>[id(c),c])).values()];
const valid=c=>c&&+c.id>0&&!c.adult&&c.media_type!=='person'&&(c.title||c.name||c.original_title||c.original_name);
function remember(c){
 if(!valid(c))return;
 const k=id(c),old=catalog.get(k);
 const obj={id:+c.id,source:c.source||'tmdb',media_type:k.startsWith('tv_')?'tv':'movie',genre_ids:genres(c)};
 for(const p of ['title','name','original_title','original_name','poster_path','backdrop_path','release_date','first_air_date','vote_average','vote_count','popularity','imdb_rating','kp_rating','imdb_id','original_language','runtime','overview'])if(c[p])obj[p]=c[p];
 if(!obj.genre_ids.length&&old)obj.genre_ids=old.genre_ids;
 const target=Object.assign({},old,obj);catalog.set(k,target);return target;
}
function compact(c){const {overview,...data}=c;return data}
const many=rows=>(rows||[]).filter(valid).map(remember).filter(Boolean);
const img=(p,w)=>p?esc(L.Api.img(p,w)):'';
// Profile covers. Only catalog image identifiers and metadata are stored.
const chosenArt=new Map()
const artPath=c=>state.covers?.[id(c)]?.path||chosenArt.get(id(c))||c.backdrop_path||c.poster_path
async function filmArt(c){
 const base=c.media_type+'/'+c.id
 const language=/^[a-z]{2}$/.test(c.original_language)?c.original_language:'en'
 const data=await get(base+'/images?include_image_language='+[...new Set(['null','ru','en',language])].join(',')).catch(()=>null)
 const rows=(data?.backdrops||[]).filter(x=>/^\/[\w.-]+\.(?:jpe?g|png|webp)$/i.test(x.file_path))
 return rows.slice(0,60).map(x=>({path:x.file_path,lang:x.iso_639_1||'',quality:Math.log1p(+x.vote_count||0)+(+x.vote_average||0)/4}))
}
function coverRank(c,rows){
 const prefs=new Map()
 for(const choice of Object.values(state.covers||{})){
  const shared=choice.genres?.some(g=>genres(c).includes(g))
  prefs.set(choice.lang,(prefs.get(choice.lang)||0)+(shared?3:1))
 }
 if(!prefs.size)return rows
 const score=x=>(prefs.get(x.lang)||0)*6+x.quality
 return [...rows].sort((a,b)=>score(b)-score(a))
}
function paintArt(c){
 const k=id(c),path=artPath(c)
 if(!path)return
 for(const tile of $$('[data-key="'+k+'"]',root)){
  const img=$('.scene,.tileOpen>img:not(.teaser),.pickFrame>img:not(.teaser)',tile)
  if(!img||tile.matches('.poster'))continue
  const src=L.Api.img(path,img.classList.contains('scene')?'w1280':'w780')
  if(src&&src!==img.getAttribute('src'))img.src=src
 }
}
function assignArt(c,rows){
 if(!state.covers?.[id(c)]&&Object.keys(state.covers||{}).length&&rows.length)chosenArt.set(id(c),coverRank(c,rows)[0].path)
 paintArt(c)
}
async function chooseArt(c){
 const box=showDownloadDialog('Обложка · '+title(c),'<p>Загружаем кадры…</p>')
 const rows=await filmArt(c)
 if(!dialog.open||!box.isConnected)return
 const path=artPath(c)
 const options=coverRank(c,rows)
 $('p',box).textContent=options.length?'Выбери кадр для этого профиля. Для похожих фильмов ISKRA учтёт, нравятся ли тебе обложки с надписями и на каком языке.':'Других кадров в каталоге пока нет.'
 const area=document.createElement('div');area.className='coverGrid';box.append(area)
 function useCover(x){
  state.covers??={}
  if(x)state.covers[id(c)]={path:x.path,lang:x.lang,genres:genres(c)}
  else delete state.covers[id(c)]
  chosenArt.clear();save();assignArt(c,rows);dialog.close()
 }
 for(const x of options.slice(0,24)){
  const btn=document.createElement('button')
  btn.type='button';btn.title=x.lang?'Язык надписи · '+x.lang.toUpperCase():'Без надписей'
  btn.setAttribute('aria-pressed',String(x.path===path))
  const cover=document.createElement('img');cover.alt=btn.title;cover.src=L.Api.img(x.path,'w500');cover.loading='lazy'
  btn.append(cover);btn.onclick=()=>useCover(x);area.append(btn)
 }
 const reset=document.createElement('button')
 reset.className='secondary';reset.textContent='Выбирать автоматически';reset.onclick=()=>useCover(null);box.append(reset)
}
function preferenceRow(action,icon,label,value,cls='',val=''){
 return '<button type="button" class="prefRow '+cls+'" data-go="'+action+'" data-val="'+val+'" aria-haspopup="dialog">'+ic(icon)+'<b>'+label+'</b><span>'+esc(value)+'</span>'+ic('right')+'</button>'
}
const previews=[
 ['all','Все карточки','Видео без звука, а если фильм не скачан — кадры.'],
 ['local','Только скачанные','Показывать отрывки без звука.'],
 ['off','Выключен','']
]
function previewSettings(){
 const label=(previews.find(([value])=>value===state.preview)||previews[0])[1]
 return preferenceRow('previewOptions','eye','Предпросмотр при наведении',label,'previewPanel')
}
function preferencePicker(title,action,options,current,extra=''){
 const choices=options.map(([value,label,hint])=>{
  const selected=current===value
  return '<button type="button" data-go="'+action+'" data-val="'+value+'" aria-pressed="'+selected+'"><span><b>'+label+'</b>'+(hint?'<small>'+hint+'</small>':'')+'</span>'+ic('check')+'</button>'
 }).join('')
 const box=showDownloadDialog(title,'<div class="prefPicker">'+choices+'</div>'+extra)
 $('button[aria-pressed=true]',box)?.focus({preventScroll:true})
}
function setPreference(name,value){
 state[name]=value;save()
 const row=$(name==='player'?'.choosePlayer':'.previewPanel',main)
 if(row){
  row.outerHTML=name==='player'?playerSetting():previewSettings()
  $(name==='player'?'.choosePlayer':'.previewPanel',main).focus({preventScroll:true})
 }
}
let stopPreview=()=>{}
root.addEventListener('pointerover',e=>{
 const tile=e.target.closest('.tile:not(.poster),.pick')
 if(window.iskraPlatform==='tv'||!tile||tile.contains(e.relatedTarget)||e.pointerType!=='mouse'||state.preview==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 stopPreview()
 const c=catalog.get(tile.dataset.key),frame=$('.tileOpen,.pickFrame',tile)
 if(!c||!frame)return
 const inline=tile.matches('.suggestions .pick:nth-child(7n+1)')
 const controller=new AbortController(),signal=controller.signal
 let clip,interval,watchdog,card
 const alive=()=>!signal.aborted&&tile.isConnected&&!root.hidden&&!dialog.open&&!document.hidden
 const done=stopPreview=()=>{
  if(signal.aborted)return
  controller.abort();clearTimeout(timer);clearInterval(interval);clearTimeout(watchdog)
  if(clip instanceof HTMLVideoElement){
   clip.onerror=clip.onseeked=clip.onloadedmetadata=clip.onplaying=clip.ontimeupdate=null
   clip.pause();clip.removeAttribute('src');clip.load()
  }
  if(inline)frame.querySelector('.teaser')?.remove()
  card?.remove()
  if(stopPreview===done)stopPreview=()=>{}
 }
 // The preview stays outside the scrolling rail. Its footer forwards actions
 // to the real card, including playlist and recommendation-specific buttons.
 function show(media){
  if(!alive())return done()
  if(inline){
   clearTimeout(watchdog)
   const old=$('.teaser',frame)
   if(old===media)return
   if(old)old.replaceWith(media)
   else frame.append(media)
   requestAnimationFrame(()=>{if(!signal.aborted)media.classList.add('ready')})
   return
  }
  if(!card){
   if($('.quick button:hover,.pickTools button:hover,.toTarget:hover',tile))return done()
   const r=frame.getBoundingClientRect()
   card=document.createElement('article');card.className='previewFloat'
   card.innerHTML='<button class="previewImage" aria-label="'+esc(title(c))+'"></button><div class="previewFoot"><div><b>'+esc(title(c))+'</b><small>'+esc([year(c),genres(c).map(g=>genre[g]).find(Boolean)].filter(Boolean).join(' · '))+'</small></div><div class="previewButtons"></div></div>'
   const trigger=$('.tileOpen,.pickCover',tile)
   const forward=target=>ev=>{ev.stopPropagation();done();target.click()}
   $('.previewImage',card).onclick=forward(trigger)
   for(const source of $$('.quick button,.pickTools button,.toTarget',tile)){
    const button=source.cloneNode(true)
    button.removeAttribute('data-go');button.dataset.forward=source.dataset.go
    button.onclick=forward(source);$('.previewButtons',card).append(button)
   }
   const width=Math.min(innerWidth-28,(innerHeight-165)*16/9,Math.max(340,Math.min(520,r.width*1.36)))
   if(width<240)return done()
   card.style.width=width+'px'
   card.style.left=Math.max(12,Math.min(innerWidth-width-18,r.left+(r.width-width)/2))+'px'
   // Anchor in the scrolling catalogue so Chromium can scroll natively over the media and controls.
   const top=Math.max(12,Math.min(innerHeight-width*9/16-89,r.top+(r.height-width*9/16)/2))
   card.style.top=root.scrollTop+top-root.getBoundingClientRect().top+'px'
   const rail=tile.closest('.track')
   card.addEventListener('wheel',event=>{
    event.stopPropagation()
    if(!rail||event.ctrlKey||!event.cancelable)return
    const dx=event.shiftKey&&!event.deltaX?event.deltaY:event.deltaX
    if(!dx||!event.shiftKey&&Math.abs(dx)<Math.abs(event.deltaY))return
    // The overlay is outside the rail. Route only sideways gestures back to that row.
    event.preventDefault()
    const scale=event.deltaMode===1?16:event.deltaMode===2?rail.clientWidth:1
    rail.scrollBy({left:dx*scale,behavior:'instant'})
   },{signal,passive:false})
   root.append(card)
   card.addEventListener('pointerleave',done,{signal})
   card.onpointerdown=e=>e.stopPropagation()
   clearTimeout(watchdog)
  }
  $('.previewImage',card).replaceChildren(media)
  media.classList.add('ready')
 }
 const timer=setTimeout(async()=>{
  if(!alive())return done()
  watchdog=setTimeout(done,16500)
  const local=library.Items.find(x=>x.Key===id(c)&&M.localURL(x))
  if(local){
   const video=clip=document.createElement('video')
   video.defaultMuted=true;video.muted=true;video.playsInline=true;video.disablePictureInPicture=true
   video.className='teaser';video.setAttribute('aria-hidden','true')
   video.onloadedmetadata=()=>{if(alive()&&Number.isFinite(video.duration))video.currentTime=Math.min(240,video.duration*.12)}
   video.onseeked=()=>{if(alive())video.play().catch(done)}
   video.onplaying=()=>show(video)
   video.ontimeupdate=()=>{if(video.currentTime>=Math.min(240,video.duration*.12)+11)video.pause()}
   video.onerror=done
   video.src=M.localURL(local)
  }else if(state.preview!=='local'){
   const rows=await filmArt(c)
   if(!alive())return done()
   assignArt(c,rows)
   const pics=rows.filter(x=>x.path!==artPath(c)).slice(0,5)
   if(!pics.length)return done()
   let i=0
   const next=()=>{
    if(!alive())return done()
    if(i>=pics.length)return clearInterval(interval)
    const image=new Image();image.alt='';image.className='teaser'
    image.onload=()=>show(image)
    image.src=L.Api.img(pics[i++].path,'w780')
   }
   next();interval=setInterval(next,2400)
  }else done()
 },620)
 tile.addEventListener('pointerleave',e=>{if(!card?.contains(e.relatedTarget))done()},{signal})
 document.addEventListener('scroll',event=>{
  // Scrolling moves the preview with its tile. Pointerleave handles crossing its edge.
  if(!card||event.target!==root||!alive())done()
 },{capture:true,signal,passive:true})
 document.addEventListener('keydown',event=>{if(event.key!=='Shift')done()},{capture:true,signal})
 document.addEventListener('visibilitychange',done,{signal})
 document.addEventListener('pointerdown',e=>{if(!card?.contains(e.target))done()},{signal,capture:true})
 for(const type of ['blur','resize'])window.addEventListener(type,done,{signal})
})
const picture=(c,poster=false)=>{
 const p=poster?c.poster_path||c.backdrop_path:artPath(c);
 return p?`<img loading="lazy" draggable="false" src="${img(p,poster?'w342':'w780')}" alt="">`:'';
};
function get(path){
 if((expiry.get(path)||0)<=Date.now())memo.delete(path);
 if(!memo.has(path)){
  expiry.set(path,Date.now()+(/^(list\/|(?:movie|tv)\/\d+\/lists)/.test(path)?1800000:3600000));
  const request=new Promise((resolve,reject)=>{
   const t=setTimeout(()=>reject(Error('timeout')),15500);
   L.Api.sources.tmdb.get(path,{},data=>{clearTimeout(t);resolve(data)},()=>{clearTimeout(t);reject(Error('network'))});
  });
  memo.set(path,request);request.catch(()=>{if(memo.get(path)===request)memo.delete(path)});
  if(memo.size>300){const oldest=memo.keys().next().value;memo.delete(oldest);expiry.delete(oldest)}
 }
 return memo.get(path);
}
const movies=async path=>many((await get(path)).results);
const safe=async path=>{try{return await movies(path)}catch{return []}};
function favorite(type){try{return many(L.Favorite.get({type})||[])}catch{return []}}
let history=[],dirty=false,classic=false,autoPlay='',fromCinema=false;
function sync(){
 if(current!=='main'){history=many(state.history);return}
 history=unique(favorite('history').concat(many(state.history)));
 if(!state.history&&history.length){state.history=history.slice(0,100).map(compact);save()}
 const viewed=favorite('viewed'),marked=new Set(viewed.map(id));
 let changed=false;
 for(const c of [...viewed,...history]){
  const k=id(c);
  if(state.seen[k]||state.skip[k])continue;
  if(marked.has(k)||(c.media_type==='movie' && L.Timeline.watched(c)>=90)){
   state.seen[k]={card:compact(c),time:marked.has(k)?0:(L.Timeline.watched(c,true)?.updated||0),tier:''};
   delete state.later[k];changed=true;
  }
 }
 if(changed){save();dirty=true}
}
if(current==='main'&&!state.importedV4){
 for(const [keyName,name] of [['book','Закладки'],['like','Избранное'],['wath','К просмотру']]){
  const rows=favorite(keyName);if(!rows.length)continue;
  let list=state.playlists.find(l=>l.name===name);
  if(!list)state.playlists.push(list={name,items:[]});
  list.items=unique(list.items.concat(rows)).map(compact)
 }
 state.importedV4=true;save()
}
many(Object.values(state.roleCards||{}));
for(const r of Object.values(state.seen))remember(r.card);
for(const c of Object.values(state.later))remember(c);
sync();
L.Timeline.listener.follow('update',e=>{
 const road=e.data?.road;
 if(road?.card){
  devices?.edited();dirty=true;
  const film=catalog.get(road.card);
  if(film&&state.dismissed?.[road.card]){delete state.dismissed[road.card];save()}
  if(film&&id(history[0]||{})!==road.card){history=unique([film,...history]).slice(0,100);state.history=history.map(compact);save()}
 }
 if(!road||road.percent<90)return;
 const item=road.card&&catalog.get(road.card);
 if(item?.media_type==='movie'&&!state.seen[id(item)]&&!state.skip[id(item)])mark(item);
});
const tracked=()=>Object.values(state.seen).sort((a,b)=>b.time-a.time).map(x=>catalog.get(id(x.card))||x.card);
function mark(c,tier=''){
 const k=id(c);
 const board=activeBoard()
 if(board){
  if(tier)board.scores[k]=tier
  else delete board.scores[k]
  tier=state.seen[k]?.tier||''
 }
 state.seen[k]={card:compact(c),tier,time:state.seen[k]?.time??Date.now()};
 delete state.skip[k];delete state.later[k];save();dirty=true;
}
function unmark(c){const k=id(c);for(const b of Object.values(state.boards))delete b.scores[k];delete state.seen[k];state.skip[k]=1;save();dirty=true}
function later(c){
 const k=id(c);
 if(state.later[k]){delete state.later[k];tell('Удалено из списка')}
 else {state.later[k]=compact(c);tell('Добавлено в «На потом»')}
 save();dirty=true;
}
let page='home',round=0,version=0,heroIndex=0,heroes=[],activeList=null;
let filter={actor:null,genre:'',year:'',sort:'popularity.desc'},browseTab='quick',query='',findTimer,filterRequest=0;
function progress(c){
 if(c.media_type!=='movie'||state.seen[id(c)])return '';
 const percent=Number(L.Timeline.watched(c));
 return percent>0&&percent<100?`<span class="watchLine" aria-label="Просмотрено ${Math.round(percent)}%"><i style="width:${percent}%"></i></span>`:'';
}
function tierButton(c){
 const rank=boardRank(id(c))
 const label=rank?'Изменить оценку · '+rank.name:'В тир-лист'
 const icon=rank&&Array.from(rank.name).length===1?esc(rank.name):ic('rank')
 return `<button type="button" class="tierAction${rank?' rated':''}" data-go="rate" aria-haspopup="dialog" title="${esc(label)}" aria-label="${esc(label+' · '+title(c))}">${icon}</button>`
}
function card(c,poster=false,continuing=false){
 const k=id(c),r=state.seen[k],add=!!state.later[k],rating=+c.vote_average;
 const info=[year(c),c.media_type==='tv'?'Сериал':'',...genres(c).map(g=>genre[g])].filter(Boolean).slice(0,3);
 return `<article data-key="${k}" class="tile ${poster?'poster':''}" ${page==='tiers'?'draggable="false"':''}>
 <button class="tileOpen" data-go="${poster?'rate':'open'}" aria-label="${esc(title(c))}">${picture(c,poster)}
 ${!poster&&rating?`<span class="score">${ic('star')}${rating.toFixed(1)}${scoreCache.get(k)?.IMDb?'<i class="tileImdb">IMDb '+Number(scoreCache.get(k).IMDb).toFixed(1)+'</i>':''}</span>`:''}
 ${!poster&&(r||add)?`<span class="badge">${rankBadge(k)}</span>`:''}
 <span class="tileText"><b>${esc(title(c))}</b>${poster?'':`<small>${info.map(esc).join('  ·  ')}</small>`}</span>${poster?'':progress(c)}</button>
 ${poster?'':destination()?targetButton(c,true):`<div class="quick">${btn('play','play','Смотреть')}${btn('laterToggle',add?'check':'plus',add?'Убрать из списка':'На потом')}${btn('addTo','more','Добавить в плейлист')}${continuing?btn('dismissResume','close','Убрать из «Продолжить просмотр»'):page==='browse'||page==='catalog'?tierButton(c):btn('rate',r?'rank':'eye',r?'Изменить тир':'Уже смотрел · Оценить')}</div>`}</article>`;
}
function grid(rows){return `<div class="tiles">${rows.map(c=>card(c)).join('')}</div>`}
function rail(name,rows,extra='',continuing=false){
 if(!rows.length)return '';
 return `<section class="rail"><div class="railTitle"><h2>${esc(name)}</h2>${extra}<div class="arrows">${btn('prev','left','Назад')}${btn('next','right','Вперёд')}</div></div>
 <div class="track">${rows.map(c=>card(c,false,continuing)).join('')}</div></section>`;
}
function empty(h,sub,go='browse',action='Открыть рекомендации'){return `<div class="empty"><h2>${esc(h)}</h2><p>${esc(sub)}</p><button class="primary" data-go="${go}">${action}</button></div>`}
const loading='<div class="busy" role="status">Загрузка…</div>';
const failure=()=>empty('Каталог не ответил','Проверьте подключение и повторите запрос.','retry','Повторить');
const unseen=c=>!state.seen[id(c)];
function ranked(rows){
 const scores={};
 for(const {tier,card} of Object.values(state.seen))genres(card).forEach(g=>scores[g]=(scores[g]||0)+taste(tier));
 for(const c of Object.values(state.later))genres(c).forEach(g=>scores[g]=(scores[g]||0)+1);
 const score=c=>genres(c).reduce((a,g)=>a+(scores[g]||0),0)/Math.max(1,genres(c).length)+(+c.vote_average||0)*.5;
 return unique(rows).filter(unseen).sort((a,b)=>score(b)-score(a));
}
function hero(){
 const c=heroes[heroIndex];if(!c)return '';
 const k=id(c),added=state.later[k],rating=+c.vote_average;
 return `<section class="hero" data-key="${k}">
 <img class="art" fetchpriority="high" src="${img(c.backdrop_path||c.poster_path,'w1280')}" alt="">
 <div class="heroCopy">
 <div class="kicker"><i></i>${c.media_type==='tv'?'Сериал':'Фильм'} дня</div>
 <h1 style="--title:${title(c).length>28?'3.45vw':title(c).length>16?'4.3vw':'5.5vw'}">${esc(title(c))}</h1>
 <div class="meta">${rating?`<strong>${ic('star')}${rating.toFixed(1)}</strong>`:''}<span>${esc(year(c))}</span>${c.runtime?`<span>${Math.floor(c.runtime/60)} ч ${c.runtime%60} мин</span>`:''}<span>${genres(c).map(g=>genre[g]).filter(Boolean).slice(0,2).join(' · ')}</span></div>
 <p>${esc(c.overview)}</p><div class="heroActions">
 <button class="primary" data-go="play">${ic('play')}Смотреть</button>
 <button class="joinBtn movieTogether" data-go="movieTogether">${togetherButton(c)}</button>
 <button class="secondary" data-go="laterToggle">${ic(added?'check':'plus')}${added?'Отложено':'На потом'}</button>
 ${btn('open','info','Подробнее','class="circle"')}</div></div>
 <div class="dots">${heroes.map((item,i)=>`<button data-go="slide" data-i="${i}" aria-label="${esc(title(item))}" class="${i===heroIndex?'chosen':''}"></button>`).join('')}</div></section>`;
}
function listRail(l){return rail(l.name,many(l.items).slice(0,16),`<button data-go="list" data-id="${+l.id}" class="inline">${esc(l.created_by||'TMDB')} ${ic('right')}</button>`)}
let weekType='movie'
function weeklyRail(trending,series){
 const chosen=weekType==='movie'?trending:series
 const rows=chosen.length?chosen:trending.concat(series)
 const top=rows.slice(0,10)
 if(!top.length)return ''
 const selector=trending.length&&series.length?chips({movie:'Фильмы',tv:'Сериалы'},weekType,'weekType'):''
 const bar=rail('Топ недели',top,selector)
 return '<div class="weekRank">'+bar+'</div>'
}
function continueRail(){
 const rows=history.filter(c=>unseen(c)&&!state.dismissed?.[id(c)]&&(c.media_type==='tv'||(L.Timeline.watched(c)>0&&L.Timeline.watched(c)<100)))
 return rows.length?'<div class="inProgress">'+rail('Продолжить просмотр',rows,'',true)+'</div>':''
}
function hideResume(c){
 (state.dismissed??={})[id(c)]=true;save()
 const bar=$('.inProgress',main)
 if(bar)bar.outerHTML=continueRail()
 tell('Убрано из «Продолжить просмотр». Позиция сохранена.')
 const undo=document.createElement('button')
 undo.textContent='Отменить'
 undo.onclick=()=>{delete state.dismissed[id(c)];save();go('home',true);tell('Возвращено в «Продолжить просмотр»')}
 toast.append(undo);clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>{undo.remove();toast.classList.remove('show')},5000)
}
function homeFeed({trending,top,personal,seed,series,collections,spotlights}){
 heroes=unique(spotlights.concat(trending,top)).filter(c=>c.backdrop_path&&c.overview&&unseen(c)).slice(0,5);
 heroIndex=Math.min(heroIndex,Math.max(0,heroes.length-1));
 const taken=new Set(heroes.slice(0,1).map(id));
 function pick(rows,n=14){const result=unique(rows).filter(c=>unseen(c)&&!taken.has(id(c))&&c.backdrop_path).slice(0,n);result.forEach(c=>taken.add(id(c)));return result}
 let rec=seed?ranked(personal):ranked(personal.concat(top.slice(0,8),trending.slice(0,10)));
 if(!rec.length){seed=null;rec=ranked(top.concat(trending))}
 if(round&&rec.length)rec=rec.slice(round*5%rec.length).concat(rec.slice(0,round*5%rec.length));
 const choices=pick(rec,10),good=pick(top);
 return hero()+`<div class="shelves">`+
 rail(seed?'Похожие на «'+title(seed)+'»':'Рекомендуем вам',choices,btn('shuffle','shuffle','Другие рекомендации','class="mix"'))+
 continueRail()+weeklyRail(trending,series)+collections.map(listRail).join('')+
 rail('Высокие оценки',good)+'</div>';
}
let homeData
function savedHome(){
 const old=load('iskra-front-catalog')
 if(!Array.isArray(old.top)||!Array.isArray(old.trending)||!Array.isArray(old.series)||!Array.isArray(old.spotlights))return
 return {trending:many(old.trending),top:many(old.top),series:many(old.series),spotlights:many(old.spotlights),personal:[],seed:null,collections:[]}
}
async function home(v){
 if(pocket&&!navigator.onLine){go('downloads');return}
 if(!homeData)homeData=savedHome()
 const previous=homeData
 if(homeData)main.innerHTML=homeFeed(homeData);
 else main.innerHTML='<div class="homeLoad">'+loading+'</div>';
 const liked=tracked().filter(c=>taste(state.seen[id(c)].tier)>=3);
 const based=liked.length?liked:tracked().filter(c=>taste(state.seen[id(c)].tier)>0);
 const seed=based[round%based.length];
 const picks=[157336,693134,335984,27205,313369,155,346698];
 const offset=((Math.floor((Date.now()-Date.UTC(2026,11,25))/86400000)%picks.length)+picks.length)%picks.length;
 const chosen=picks.slice(offset).concat(picks.slice(0,offset)).filter(n=>!state.seen['movie_'+n]);
 const spots=chosen.slice(0,2).map(n=>get('movie/'+n).then(remember).catch(()=>null));
 const [trending,top,series,personal,spotlights]=await Promise.all([safe('trending/movie/week'),safe('movie/top_rated'),safe('trending/tv/week'),seed?safe(seed.media_type+'/'+seed.id+'/recommendations'):safe('discover/movie?vote_count.gte=1000&vote_average.gte=7&sort_by=popularity.desc'),Promise.all(spots)]);
 if(v!==version)return;
 const collections=[];
 homeData={trending,top,series,personal,seed:seed&&personal.length?seed:null,collections,spotlights:spotlights.filter(Boolean)};
 if(!trending.length&&!top.length&&!personal.length&&!series.length){
  homeData=previous
  if(previous)tell('Каталог недоступен · показываем сохранённую ленту')
  else main.innerHTML=pocket?body(continueRail()+empty('Каталог недоступен','Проверьте интернет или откройте сохранённые видео.','downloads','На устройстве')+'<button class="secondary" data-go="retry">Обновить каталог</button>'):failure()
  return
 }
 if(trending.length&&top.length)try{
  localStorage.setItem('iskra-front-catalog',JSON.stringify({trending,top,series,spotlights:spotlights.filter(Boolean)}))
 }catch{}
 main.innerHTML=homeFeed(homeData);
 for(const n of Object.keys(state.lists).slice(-4).reverse()){
  try{const list=await get('list/'+n);if(v!==version)return;
   collections.push(list); $('.shelves',main)?.insertAdjacentHTML('beforeend',listRail(list));
  }catch{}
 }
}


const heading=(name,s='')=>`<div class="heading"><h1>${esc(name)}</h1>${s}</div>`;
const body=html=>`<div class="content">${html}</div>`;
const chips=(data,selected,action)=>`<div class="chips">${Object.entries(data).map(([k,v])=>`<button data-go="${action}" data-val="${k}" class="${k===selected?'on':''}">${esc(v)}</button>`).join('')}</div>`;
const input=(placeholder,name,value='')=>`<label class="field">${ic('search')}<input type="search" name="${name}" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" value="${esc(value)}" autocomplete="off" maxlength="200"></label>`;
const options=(opts,selected)=>Object.entries(opts).map(([k,v])=>`<option value="${k}" ${selected==k?'selected':''}>${esc(v)}</option>`).join('');
function filterName(f){return [f.actor?.name,genre[f.genre],f.year].filter(Boolean).join(' · ')}
function filterUI(){
 const to=new Date().getFullYear();
 const years=Array.from({length:to-1899},(_,i)=>String(to-i));
 return `<div class="filters"><div class="actors">${input('Актёр или актриса','actor',filter.actor?.name)}<div class="suggest"></div></div>
 <select name="genre" aria-label="Жанр"><option value="">Все жанры</option>${options(Object.fromEntries(Object.entries(genre).filter(([k])=>!['10765','10759'].includes(k))),filter.genre)}</select>
 <select name="year" aria-label="Год"><option value="">Все годы</option>${years.map(y=>`<option ${filter.year===y?'selected':''}>${y}</option>`).join('')}</select>
 <select name="sort" aria-label="Сортировка">${options({'popularity.desc':'По популярности','vote_average.desc':'По рейтингу','primary_release_date.desc':'Сначала новые'},filter.sort)}</select>
 ${btn('reset','close','Сбросить фильтры')}</div>
 <div class="presets">${state.filters.map((f,i)=>`<span><button data-go="preset" data-i="${i}">${esc(filterName(f))}</button>${btn('forget','close','Удалить подборку',`data-i="${i}"`)}</span>`).join('')}</div>
 <div class="matches"></div>`;
}
async function discover(n=1){
 const target=$('.matches',main);if(!target)return;
 const token=++filterRequest;
 if(n===1)target.innerHTML=loading;
 const u=new URLSearchParams({sort_by:filter.sort,page:n,include_adult:false,'primary_release_date.lte':new Date().toISOString().slice(0,10)});
 if(filter.actor)u.set('with_cast',filter.actor.id);
 if(filter.genre)u.set('with_genres',filter.genre);
 if(filter.year)u.set('primary_release_year',filter.year);
 if(filter.sort==='vote_average.desc')u.set('vote_count.gte',100);
 try{
  const data=await get('discover/movie?'+u);
  if(token!==filterRequest||!target.isConnected)return;
  const rows=many(data.results);
  if(n===1){
 const name=filterName(filter);
   target.innerHTML=`<div class="railTitle"><h2>${esc(name||'Популярные фильмы')}</h2>${rows.length?batchBtn(name||'Популярные фильмы'):''}${name?`<button data-go="saveFilter" class="inline">${ic('plus')}Сохранить подборку</button>`:''}</div>`+(rows.length?grid(rows):empty('Нет совпадений','Попробуйте другой год или жанр.','reset','Сбросить фильтры'));
  }else $('.tiles',target)?.insertAdjacentHTML('beforeend',rows.map(c=>card(c)).join(''));
  $('[data-go="moreResults"]',target)?.remove();
  if(rows.length&&n<Math.min(data.total_pages,500))target.insertAdjacentHTML('beforeend',`<button class="secondary more" data-go="moreResults" data-i="${n+1}">Показать ещё</button>`);
 }catch{if(token===filterRequest)target.innerHTML=failure()}
}
async function actorSearch(el){
 const text=el.value.trim(),target=$('.suggest',main);filter.actor=null;
 if(!text){target.innerHTML='';return discover()}
 target.innerHTML='<span>Ищем…</span>';
 try{
  const data=await get('search/person?query='+encodeURIComponent(text));
  if(el.value.trim()!==text||!el.isConnected)return;
  const actors=(data.results||[]).filter(a=>!a.adult).slice(0,7);
  target.innerHTML=actors.map(a=>`<button data-go="cast" data-id="${+a.id}" data-name="${esc(a.name)}">${a.profile_path?`<img src="${img(a.profile_path,'w185')}" alt="">`:ic('search')}<span>${esc(a.name)}<small>${esc((a.known_for||[]).filter(valid).slice(0,2).map(title).join(', '))}</small></span></button>`).join('')||'<span>Никого не нашли</span>';
 }catch{target.innerHTML='<span>Не удалось получить список</span>'}
}
function publicListCard(l){
 const rows=many(l.items).filter(c=>c.poster_path);
 return `<button class="publicList" data-go="list" data-id="${+l.id}"><div>${rows.slice(0,3).map(c=>picture(c,true)).join('')}</div>
 <b>${esc(l.name)}</b><span>${esc(l.created_by||'TMDB')} · ${+l.item_count||rows.length} в списке</span></button>`;
}
let communityPage=1,exampleMovie=null,listRequest=0;
function filterLists(){
 const input=$('[name=author]',main);if(!input)return;
 const filter=input.value.trim().toLocaleLowerCase();
 const nodes=$$('.community .publicList',main);
 for(const node of nodes)node.hidden=!node.textContent.toLocaleLowerCase().includes(filter);
 const msg=$('.noAuthor',main);if(msg)msg.hidden=!filter||nodes.some(x=>!x.hidden)
}
async function findListFilm(val){
 const movies=await safe('search/movie?include_adult=false&query='+encodeURIComponent(val));
 if(!$('.listImport',main)||$('[name=list]',main).value.trim()!==val)return;
 if(!movies.length)return tell('Фильм не найден');
 showDownloadDialog('Выберите фильм',`<div class="sourceRows filmStrip">${movies.slice(0,12).map(c=>`<button data-go="example" data-key="${id(c)}">${picture(c,true)}<span>${esc(title(c))}<small>${esc(year(c))}</small></span></button>`).join('')}</div>`)
}
async function community(){
 const dest=$('.community',main);if(!dest)return;
 const request=++listRequest;
 dest.innerHTML=loading;
 const seeds=unique(tracked().filter(c=>taste(state.seen[id(c)].tier)>=3).concat(Object.values(state.later).reverse(),tracked())).filter(c=>c.media_type==='movie').slice(0,3).map(c=>c.id);
 const batch=await Promise.all((exampleMovie?[exampleMovie.id]:[...new Set(seeds.concat([157336,27205,155]))].slice(0,3)).map(n=>get('movie/'+n+'/lists?page='+communityPage).catch(()=>null)));
 if(!dest.isConnected||request!==listRequest)return;
 const ids=[...new Set(batch.flatMap(x=>x?.results||[]).filter(x=>x.public!==false&&x.item_count>0&&!x.adult&&+x.id>0)
  .sort((a,b)=>listPriority(b)-listPriority(a)).map(x=>+x.id))];
 const followed=Object.values(state.lists).reverse();
 function listPriority(x){return (x.item_count>=4&&x.item_count<=350?4:0)+(/просмотрено|посмотреть|список к просмотру|watchlist|watched/i.test(x.name)?0:2)}
 for(const l of followed.slice(0,12))get('list/'+Number(l.id)).then(data=>{
  if(data.public===false||!data.items||state.lists[l.id]!==l)return;
  Object.assign(l,{name:data.name,item_count:data.item_count,items:many(data.items).map(compact),created_by:data.created_by});
  save();
  const b=$('.publicList[data-id="'+Number(l.id)+'"]',dest);if(b)b.outerHTML=publicListCard(l);filterLists()
 }).catch(()=>{});
 dest.innerHTML=(followed.length?`<h2>Сохранённые списки</h2><div class="listGrid">${followed.map(publicListCard).join('')}</div>`:'')+
 `<div class="railTitle"><h2>${exampleMovie?'С фильмом «'+esc(title(exampleMovie))+'»':'Плейлисты зрителей'}</h2>${exampleMovie?'<button class="inline" data-go="noExample">Сбросить</button>':''}<button class="inline" data-go="others">${ic('shuffle')}Другие списки</button></div>
 <div class="listGrid suggestions">${loading}</div>`;
 const block=$('.suggestions',dest);
 const numbers=ids.filter(n=>!state.lists[n]).slice(0,9);
 const lists=await Promise.all(numbers.map(n=>get('list/'+n).catch(()=>null)));
 if(!block.isConnected)return;
 const available=lists.filter(l=>l?.public!==false&&l?.items?.some(valid));
 const affinity=l=>many(l.items).reduce((sum,c)=>sum+(state.later[id(c)]?2:0)+(state.seen[id(c)]?taste(state.seen[id(c)].tier):0),0);
 const scored=available.map(l=>({l,points:affinity(l)})).sort((a,b)=>b.points-a.points);
 block.innerHTML=scored.map(x=>publicListCard(x.l)).join('')||(batch.every(x=>!x)?failure():'<p>На этой странице нет новых плейлистов. Попробуйте другой фильм или следующую страницу.</p>');
 filterLists();
}
async function openList(n,p=1){
 if(!Number.isSafeInteger(n)||n<1)return;
 const v=++version;
 if(p===1){
  activeList=n;main.innerHTML=body(`<button class="inline" data-go="backLists">${ic('left')}Списки зрителей</button><div class="listBody">${loading}</div>`);root.scrollTop=0;
 }
 try{
  const data=await get('list/'+n+(p===1?'':'?page='+p));
  if(version!==v)return;
  if(!data?.items||data.public===false)throw Error('list');
  const target=$('.listBody',main),rows=many(data.items);
  if(p===1)target.innerHTML=heading(data.name,batchBtn(data.name,n)+`<button class="secondary" data-go="pin" data-id="${n}">${ic(state.lists[n]?'check':'plus')}${state.lists[n]?'Сохранено':'Сохранить список'}</button>`)+`<p>${esc(data.created_by||'TMDB')} · ${+data.item_count||rows.length} в списке</p>${data.description?`<p>${esc(data.description.slice(0,520))}</p>`:''}`+(rows.length?grid(rows):'<p>Список пока пуст.</p>');
  else $('.tiles',target)?.insertAdjacentHTML('beforeend',rows.map(c=>card(c)).join(''));
  $('[data-go="moreList"]',target)?.remove();
  if(rows.length&&$$('.tile',target).length<data.item_count)target.insertAdjacentHTML('beforeend',`<button class="secondary more" data-go="moreList" data-i="${p+1}">Показать ещё</button>`);
 }catch{if(version===v)main.innerHTML=body(empty('Список недоступен','Проверьте номер, доступность TMDB и публичный статус списка.','backLists','К спискам'))}
}
const tabs={quick:'Для вас',people:'Плейлисты людей',types:'По типу',characters:'Персонажи',genres:'Жанры',castPage:'Актёры',years:'Годы',week:'Новые серии',discover:'Фильтры'};
const curations={
 types:[['Полнометражные фильмы','trending/movie/week'],['Сериалы','trending/tv/week'],['Мультфильмы · Анимация','discover/movie?with_genres=16'],['Аниме','discover/tv?with_genres=16&with_original_language=ja'],['Документальное кино','discover/movie?with_genres=99'],['Мини-сериалы','discover/tv?with_type=2'],['Семейное кино','discover/movie?with_genres=10751']],
 characters:[['Гарри Поттер',1241],['Джон Уик',404609],['Бэтмен · Тёмный рыцарь',263],['Джеймс Бонд',645],['Шрек',2150],['Человек-паук',556],['Шерлок Холмс',102322],['Мстители',86311],['Фродо и Братство кольца',119],['Джек Воробей',295],['Индиана Джонс',84],['Рокки Бальбоа',1570]],
 castPage:[['Киану Ривз',6384],['Марго Робби',234352],['Леонардо ДиКаприо',6193],['Скарлетт Йоханссон',1245],['Том Хэнкс',31],['Райан Гослинг',30614],['Эмма Стоун',54693],['Брэд Питт',287],['Джеки Чан',18897],['Энн Хэтэуэй',1813],['Хоакин Феникс',73421],['Натали Портман',524]].map(([n,x])=>[n,'discover/movie?with_cast='+x]),
 genres:[878,35,53,18,28,12,80,14,27,9648,10749,36,16,99,37,10752,10402,10751].map(g=>[genre[g],'discover/movie?with_genres='+g]),
 years:Array.from({length:Math.max(1,new Date().getFullYear()-1969)},(_,i)=>{const y=new Date().getFullYear()-i;return [String(y),'discover/movie?primary_release_year='+y]}),
 week:Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()+i);const t=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);return [(i===0?'Сегодня':i===1?'Завтра':d.toLocaleDateString('ru',{weekday:'long'}))+' · '+d.toLocaleDateString('ru',{month:'long',day:'numeric'}),'discover/tv?air_date.gte='+t+'&air_date.lte='+t+'&without_genres=10763,10767']})
};

// Releases use local calendar days. A date here means the catalogue premiere, not availability on a tracker.
let calendarTab='recent',calendarKind='movie'
state.reminders??={}
const isoDay=(delta=0)=>{const d=new Date();d.setDate(d.getDate()+delta);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const premiereDay=c=>c.release_date||c.first_air_date||''
const humanDay=s=>/^\d{4}-\d\d-\d\d$/.test(s)?new Date(s+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'Дата уточняется'
function remindButton(c){
 const k=id(c),marked=!!state.reminders[k]
 return '<button data-key="'+k+'" class="remind'+(marked?' on':'')+'" data-go="remind" aria-pressed="'+marked+'">'+ic(marked?'check':'bell')+' '+(marked?'Напомню':'Напомнить')+'</button>'
}
function badgeReleases(){
 const count=Object.values(state.reminders).filter(x=>x.unread).length
 const b=$('nav [data-go=catalog]',root)
 if(count)b.dataset.unread=String(count);else delete b.dataset.unread
}
async function checkReleases(){
 if(checkReleases.busy)return
 checkReleases.busy=true
 try{
 let fresh=[]
 for(const [k,r] of Object.entries(state.reminders)){
  if(!r.card||r.sent)continue
  let day=premiereDay(r.card)
  if(!day||day<=isoDay(1)||Date.now()-(r.checked||0)>86400000){
   try{
    const full=await get(k.replace('_','/'))
    if(!valid(full)||!state.reminders[k])continue
    const film=remember({...full,media_type:r.card.media_type})
    day=premiereDay(full);r.card=compact(film)
    if(!day){delete r.card.first_air_date;delete r.card.release_date}
    r.checked=Date.now();save()
   }catch{continue}
  }
  if(day&&day<=isoDay()&&state.reminders[k]===r){r.unread=true;r.sent=true;fresh.push(title(r.card));save()}
 }
 badgeReleases()
 if(fresh.length)tell(fresh.length===1?'Премьера сегодня или уже состоялась · '+fresh[0]:'Вышло по напоминаниям · '+fresh.length)
 }finally{checkReleases.busy=false}
}
setTimeout(checkReleases,3500)
setInterval(checkReleases,1800000)
function togglePremiere(c){
 if(!c)return
 const k=id(c)
 if(state.reminders[k])delete state.reminders[k]
 else state.reminders[k]={card:compact(c)}
 save();badgeReleases()
 const counter=$('[data-go=calendarTab][data-val=saved]',main)
 if(counter){const total=Object.keys(state.reminders).length;counter.textContent='Напоминания'+(total?' · '+total:'')}
 for(const b of $$('.remind[data-key="'+k+'"]',root))b.outerHTML=remindButton(c)
 if(calendarTab==='saved'&&page==='releases')releaseResults()
 tell(state.reminders[k]?'Напомним в ISKRA в день премьеры':'Напоминание удалено')
}
function releasePage(){
 const count=Object.keys(state.reminders).length
 main.innerHTML=body(categoryBar('releases')+'<div class="releaseNav">'+chips({recent:'Недавно вышли',future:'Скоро',saved:'Напоминания'+(count?' · '+count:'')},calendarTab,'calendarTab')+
 (calendarTab==='saved'?'':chips({movie:'Фильмы',tv:'Сериалы',cartoon:'Мультфильмы',anime:'Аниме'},calendarKind,'calendarKind'))+'</div><div class="releaseResults"></div>')
 releaseResults()
}
async function releaseResults(n=1){
 const out=$('.releaseResults',main);if(!out)return
 const saved=calendarTab==='saved',future=calendarTab==='future'
 if(n===1)out.innerHTML='<p class="dateLegend">'+(saved?'Напомним здесь при открытии ISKRA или во время работы приложения.':'Даты премьер по каталогу TMDB. Выход в твоём регионе может отличаться.')+'</p><div class="tiles calendarGrid"></div>'
 $('.loadDates',out)?.remove()
 out.insertAdjacentHTML('beforeend','<div class="waitingDates">'+loading+'</div>')
 const grid=$('.calendarGrid',out)
 let rows=[],more=false
 if(saved){
  rows=Object.values(state.reminders).map(x=>remember(x.card)).filter(Boolean).sort((a,b)=>premiereDay(a).localeCompare(premiereDay(b)))
  for(const x of Object.values(state.reminders))x.unread=false
  save();badgeReleases()
 }else{
  const tv=['tv','anime'].includes(calendarKind),field=tv?'first_air_date':'primary_release_date'
  const params=new URLSearchParams({page:n,sort_by:'popularity.desc',include_adult:false,[field+'.gte']:isoDay(future?1:-60),[field+'.lte']:isoDay(future?120:0)})
  if(['cartoon','anime'].includes(calendarKind))params.set('with_genres',16)
  if(calendarKind==='anime')params.set('with_original_language','ja')
  if(tv)params.set('without_genres','10763,10764,10767')
  try{
   const data=await get('discover/'+(tv?'tv':'movie')+'?'+params)
   rows=many(data.results).filter(c=>premiereDay(c)&&!grid.querySelector('[data-key="'+id(c)+'"]'))
   more=data.page<Math.min(500,data.total_pages)
  }catch{
   $('.waitingDates',out).innerHTML='<button class="secondary loadDates" data-go="moreDates" data-i="'+n+'">Нет связи · Повторить</button>';return
  }
 }
 if(!out.isConnected)return
 $('.waitingDates',out)?.remove()
 for(const c of rows){
  const day=premiereDay(c),el=document.createElement('div')
  el.className='calendarItem';el.dataset.day=day
  const isFuture=day>isoDay()
  el.innerHTML=card(c)+'<div class="premiereMeta"><time>'+humanDay(day)+'</time>'+((isFuture||saved)?remindButton(c):'')+'</div>'
  if(isFuture) $('.quick',el)?.remove()
  grid.append(el)
 }
 const ordered=[...grid.children].sort((a,b)=>a.dataset.day.localeCompare(b.dataset.day)*(future||saved?1:-1))
 for(const el of ordered)grid.append(el)
 if(!grid.children.length&&!more)out.insertAdjacentHTML('beforeend',saved?empty('Пока нет напоминаний','Открой «Скоро» и нажми на колокольчик.','showSoon','Смотреть анонсы'):'<p>На эти даты премьер пока нет.</p>')
 if(more)out.insertAdjacentHTML('beforeend','<button data-go="moreDates" class="secondary more loadDates" data-i="'+(n+1)+'">Больше премьер</button>')
}
function mediaOverview(){
 const files=pocket?unique(pocket.cards()):unique(library.Items.filter(m=>m.State==='ready').map(m=>catalog.get(m.Key)))
 const later=Object.values(state.later).reverse(),seen=tracked()
 const listed=unique(state.playlists.flatMap(l=>many(l.items)))
 const used=new Set([...files,...later,...seen,...history].map(id))
 const rows=rail('Скачано',files,'<button class="inline" data-go="subpage" data-val="downloads">Управление файлами '+ic('right')+'</button>')+rail('На потом',later)+rail('Недавно смотрели',history)+rail('Просмотрено',seen)+rail('В твоих подборках',listed.filter(c=>!used.has(id(c))))
 main.innerHTML=body(mediaTabs()+(rows||empty('Здесь будет твоё кино','Отложенные и просмотренные фильмы появятся в этом разделе.')))
}
function mediaTabs(){
 return chips({media:'Обзор',downloads:pocket?'На устройстве':'Скачано',queue:'Очередь',later:'На потом',seen:'Просмотрено',history:'История'},page,'subpage')
}
function deleteProfile(){
 const box=showDownloadDialog('Удалить профиль «'+me.name+'»?', '<p>Безвозвратно удалятся локальные оценки, история ISKRA, напоминания, плейлисты и фото этого профиля. '+(pocket?'Удалятся также сохранённые в ISKRA на этом устройстве видео и ссылки. Оригиналы файлов и другие профили останутся.':'Скачанные файлы, другие профили, данные исходной Lampa и копии на других устройствах останутся.')+'</p><label>Для подтверждения введи имя профиля <b>'+esc(me.name)+'</b><input class="clubField" autocomplete="off" maxlength="32"></label><div class="dlBtns"><button class="secondary" data-go="cancel">Отмена</button><button class="danger confirmDeletion" disabled>Удалить навсегда</button></div>')
 const field=$('input',box),confirm=$('.confirmDeletion',box)
 field.oninput=()=>confirm.disabled=field.value!==me.name
 confirm.onclick=async e=>{
  if(!e.isTrusted||!dialog.open||field.value!==me.name||confirm.disabled)return
  confirm.disabled=true
  if(load(key+'-network').Host)lib('clubStop')
  if(pocket)try{await pocket.clear()}catch{confirm.disabled=false;tell('Не удалось очистить видео. Попробуйте ещё раз.');return}
  await IskraPortrait.clear(me.uid)
  delete profiles[current]
  for(const suffix of ['','-initial','-network','-network-base','-tracks','-devices','-devices-base'])localStorage.removeItem(key+suffix)
  if(!Object.keys(profiles).length)profiles[crypto.randomUUID()]={name:'Зритель',avatar:'🍿',uid:crypto.randomUUID().slice(0,8)}
  saveProfiles();localStorage.setItem(prefix+'-current',Object.keys(profiles)[0]);location.reload()
 }
}
function bindPlaylistSearch(){
 const field=$('[name=playlistSearch]',main)
 if(!field)return
 const norm=t=>String(t||'').toLowerCase().replaceAll('ё','е').trim()
 field.oninput=()=>{
  const term=norm(field.value),flat=term.split(/\s+/)
  let hits=0
  for(const el of $$('.rail,.publicList,.emptyList',main)){
   const hay=norm(el.querySelector('.listTools')?[...el.querySelectorAll('h2,.tile')].map(x=>x.textContent).join(' '):el.textContent)
   el.hidden=!flat.every(w=>hay.includes(w))
   if(!el.hidden)hits++
  }
  $('.matchHint',main).hidden=hits>0||!term
 }
}
function categorySearch(area){
 const field=document.createElement('input')
 field.className='clubField themeSearch';field.type='search';field.placeholder='Найти подборку по названию, типу, жанру или актёру'
 area.before(field)
 let timer
 field.oninput=()=>{
  clearTimeout(timer)
  timer=setTimeout(()=>{
   if(!area.isConnected)return
   const q=field.value.toLowerCase().replaceAll('ё','е').trim()
   area.replaceChildren()
   if(!q){area.filtered=null;showRows(0);return}
   const rows=Object.entries(curations).flatMap(([k,items])=>items.filter(([name])=>(name+' '+tabs[k]).toLowerCase().replaceAll('ё','е').includes(q)))
   area.filtered=rows
   if(rows.length)showRows(0);else area.innerHTML='<p>Подборок с таким названием не найдено.</p>'
  },180)
 }
}

function browse(){
 feed=null;
 main.innerHTML=body(browseNav()+'<div class="curated"></div>');
 const area=$('.curated',main);
 if(browseTab==='quick')return quickPicks(area);
 if(browseTab==='people'){
  area.innerHTML=`<div class="publicBar"><span>Публичные списки TMDB · обновление при открытии через 30 минут</span><button class="inline" data-go="refreshPublic">Обновить</button><button class="inline" data-go="importCSV">Импорт CSV</button></div><form class="listImport">${input('Фильм, ссылка или номер списка TMDB','list',exampleMovie?title(exampleMovie):'')}<button class="primary">Найти</button>${input('Фильтр по автору или списку','author')}</form><p class="noAuthor" hidden>На странице нет совпадений.</p><div class="community"></div>`;
  community()
 }else if(browseTab==='discover'){area.innerHTML=filterUI();discover()}
 else {categorySearch(area);showRows(0)}
}
function showRows(start){
 const area=$('.curated',main),tab=browseTab,rows=area.filtered||curations[tab];
 $('.loadRows',area)?.remove();
 rows.slice(start,start+5).forEach(async ([name,path])=>{
  const block=document.createElement('div');
  block.innerHTML=`<h2>${esc(name)}</h2>${loading}`;area.append(block);
  try{
   let films=typeof path==='number'?many((await get('collection/'+path)).parts).sort((a,b)=>(a.release_date||'9999').localeCompare(b.release_date||'9999')):await movies(path);
   if(!block.isConnected)return;
   if(state.hideSeen)films=films.filter(unseen);
   const expand='<button class="inline exploreTheme">Смотреть все '+ic('right')+'</button>'
   block.innerHTML=rail(name,films,expand+batchBtn(name))||'<div class="railTitle"><h2>'+esc(name)+'</h2>'+expand+'</div>'
   $('.exploreTheme',block).onclick=()=>openTheme(name,path)
  }catch{block.innerHTML=`<p>${esc(name)} · нет связи с каталогом</p><button class="inline" data-go="retry">Обновить</button>`}
 });
 if(rows.length>start+5)area.insertAdjacentHTML('beforeend',`<button class="secondary loadRows" data-go="loadRows" data-i="${start+5}">Больше подборок</button>`)
}
// The primary list retains legacy ratings and powers suggestions. Extra
// boards store only category IDs, never duplicate the film or viewing history.
function validBoards(raw){
 const out={}
 for(const [k,b] of Object.entries(raw||{})){
  if(!/^[a-f0-9-]{36}$/.test(k)||typeof b?.name!=='string'||!b.name.trim())continue
  const scores={}
  for(const [movie,rank] of Object.entries(b.scores||{})){
   if(/^(movie|tv)_\d+$/.test(movie)&&typeof rank==='string'&&state.seen[movie])scores[movie]=rank
  }
  out[k]={name:b.name.slice(0,42),grades:validGrades(b.grades),scores}
 }
 return out
}
state.boards=validBoards(state.boards)
const boardID=()=>Object.hasOwn(state.boards,state.boardID)?state.boardID:'main'
const activeBoard=()=>state.boards[boardID()]
const boardList=()=>[['main',state.primaryName||'Основной'],...Object.entries(state.boards).map(([k,b])=>[k,b.name])]
const levels=()=>activeBoard()?.grades||grades()
const boardScore=(k,list=boardID())=>list==='main'?state.seen[k]?.tier:state.boards[list]?.scores[k]
const boardRank=k=>levels().find(g=>g.id===boardScore(k))
const rankBadge=k=>esc(boardRank(k)?.name)||ic(state.seen[k]?'eye':'check')
function rankLabel(k){
 const row=boardRank(k)
 return row?'Тир '+row.name:state.seen[k]?'Просмотрено':'Оценить'
}
function boardPicker(c){
 const menu=c?'ratingBoards':'pageBoards', current=boardID()
 const name=esc(activeBoard()?.name||state.primaryName||'Основной')
 const options=boardList().map(([k,n])=>{
  const rank=c&&(state.boards[k]?.grades||grades()).find(g=>g.id===boardScore(id(c),k))
  return '<button type="button" role="option" tabindex="-1" aria-selected="'+(k===current)+'" data-board="'+k+'">'+
   '<span>'+esc(n)+'</span>'+(rank?'<small style="background:'+rank.color+'">'+esc(rank.name)+'</small>':'')+
   (k===current?ic('check'):'')+'</button>'
 }).join('')
 return '<div class="boardPicker">'+
  '<button type="button" class="boardToggle" data-value="'+current+'" aria-label="Тир-лист · '+name+'" aria-haspopup="listbox" aria-controls="'+menu+'" aria-expanded="false" title="'+name+'"><span>'+name+'</span>'+ic('right')+'</button>'+
  '<button type="button" class="boardAdd" data-go="newBoard">'+ic('plus')+'Новый список</button>'+
  '<div class="boardMenu" id="'+menu+'" role="listbox" aria-label="Тир-листы" hidden>'+options+'</div></div>'
}
function bindBoardPicker(scope,c){
 const picker=$('.boardPicker',scope),toggle=$('.boardToggle',picker),menu=$('.boardMenu',picker)
 const focusOption=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
 function expand(open){
  // Keep the selector under the pointer as the dialog grows, unless it needs more space.
  const top=c&&dialog.offsetTop
  menu.hidden=!open
  toggle.setAttribute('aria-expanded',String(open))
  if(open){
   if(c)dialog.style.setProperty('--board-top',Math.min(top,innerHeight*.96-dialog.offsetHeight)+'px')
   focusOption($('[aria-selected=true]',menu))
  }
 }
 toggle.onclick=()=>expand(menu.hidden)
 menu.onclick=e=>{
  const option=e.target.closest('[data-board]')
  if(!option)return
  expand(false)
  if(option.dataset.board!==boardID())switchBoard(option.dataset.board,c)
  $('.boardToggle',scope)?.focus({preventScroll:true})
 }
 picker.onfocusout=e=>{
  if(keyboard&&!menu.hidden&&e.relatedTarget&&!picker.contains(e.relatedTarget))expand(false)
 }
 menu.closePicker=()=>expand(false)
 picker.boardKey=e=>{
  if(menu.hidden){
   if(e.target!==toggle||!['ArrowUp','ArrowDown'].includes(e.key))return false
   expand(true)
  }else if(e.key==='Escape'||e.key==='Backspace'){
   expand(false);toggle.focus({preventScroll:true})
  }else if(e.key==='Tab'){
   expand(false);toggle.focus({preventScroll:true});return false
  }else{
   const items=$$('[data-board]',menu),i=items.indexOf(e.target)
   const dest={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:items.length-1}[e.key]
   if(dest===undefined)return false
   focusOption(items[Math.max(0,Math.min(dest,items.length-1))])
  }
  return true
 }
}
window.addEventListener('click',e=>{
 const menu=document.getElementById(dialog.open?'ratingBoards':'pageBoards')
 if(menu&&!menu.hidden&&!menu.parentNode.contains(e.target))menu.closePicker()
},true)
function switchBoard(k,c){
 if(k!=='main'&&!Object.hasOwn(state.boards,k))return
 state.boardID=k;save()
 for(const tile of $$('.pick',main))if(state.seen[tile.dataset.key])syncPick(tile)
 for(const el of $$('.tile .badge',root)){
  const tile=el.closest('.tile'),k=tile.dataset.key
  el.innerHTML=rankBadge(k)
  const action=$('.tierAction',tile)
  if(action&&state.seen[k])action.outerHTML=tierButton(catalog.get(k))
 }
 for(const el of $$('.filmHero .viewMinor [data-go=rate]',root)){
  el.innerHTML=ic('rank')+esc(rankLabel(el.closest('.filmHero').dataset.key))
  el.title='Оценить · '+(activeBoard()?.name||state.primaryName||'Основной')
 }
 if(page==='tiers'&&!views.length)go('tiers',true)
 if(c)rate(c)
}
function boardEditor(c,edit=false){
 const currentName=activeBoard()?.name||state.primaryName||'Основной'
 const box=showDownloadDialog(edit?'Изменить тир-лист':'Новый тир-лист',
  '<form class="boardForm"><label>Название<input name="boardName" class="clubField" required maxlength="42" placeholder="Например, аниме, сериалы и т. д." value="'+(edit?esc(currentName):'')+'"></label>'+
  (edit?'':'<label class="boardCheck"><input name="copy" type="checkbox"> Скопировать категории текущего списка</label>')+
  '<small role="alert"></small><div class="formFoot"><button type="button" class="secondary">Отмена</button><button class="primary" type="submit">'+(edit?'Сохранить':'Создать')+'</button></div></form>')
 const input=$('[name=boardName]',box)
 input.focus();input.select()
 $('form .secondary',box).onclick=()=>{dialog.close();if(c)rate(c)}
 $('form',box).onsubmit=e=>{
  e.preventDefault()
  const name=input.value.trim()
  if(!name||boardList().some(([k,n])=>(!edit||k!==boardID())&&n.toLowerCase()===name.toLowerCase())){
   $('small',box).textContent=name?'Такое название уже есть':'Введи название';input.focus();return
  }
  let k=boardID()
  if(edit){
   if(activeBoard())activeBoard().name=name
   else state.primaryName=name
  }else{
   k=crypto.randomUUID()
   state.boards[k]={name,grades:($('[name=copy]',box).checked?levels():defaults).map(x=>({...x})),scores:{}}
  }
  dialog.close();switchBoard(k,c)
 }
}
function deleteBoard(){
 const b=activeBoard(),k=boardID()
 if(!b)return
 const box=showDownloadDialog('Удалить «'+b.name+'»?','<p>Оценки в этом списке будут удалены. Просмотренные фильмы и другие тир-листы сохранятся.</p><div class="formFoot"><button class="secondary" data-go="cancel">Отмена</button><button class="negative">Удалить список</button></div>')
 $('.negative',box).onclick=()=>{delete state.boards[k];dialog.close();switchBoard('main')}
}
function tiers(){
 const all=tracked()
 main.innerHTML=body(heading('Тир-листы','<button data-go="editGrade" class="primary">'+ic('plus')+'Категория</button>')+
 '<div class="boardHeader">'+boardPicker()+'<button class="inline" data-go="renameBoard">Переименовать</button>'+(activeBoard()?'<button class="inline" data-go="deleteBoard">Удалить список</button>':'')+'</div>'+
 '<p>Перетаскивай постеры между рядами. Нажми на название категории, чтобы изменить её. '+(activeBoard()?'Оценки в этом списке независимы.':'Оценки в основном списке влияют на рекомендации.')+'</p>'+
 `<div class="board">${levels().concat({name:'—',desc:'Без оценки',id:'',color:'#8c8279'}).map((g,i)=>{
 const rows=all.filter(c=>(boardRank(id(c))?.id||'')===g.id);
 return `<div class="tierRow" data-tier="${g.id}"><button class="grade" style="background:${g.color}" ${g.id?'data-go="editGrade" data-i="'+i+'"':'disabled'} title="${esc(g.desc)}">${esc(g.name)}${g.id?'<small>Изменить</small>':''}</button><div class="drop">${rows.map(c=>card(c,true)).join('')||`<span>${esc(g.desc||g.name)}</span>`}</div></div>`}).join('')}</div>`)
 bindBoardPicker(main)
}
function shelf(){
 if(page==='playlists'){
  main.innerHTML=body(heading('Мои плейлисты','<button data-go="newList" class="primary">＋ Создать плейлист</button>')+input('Название плейлиста, автор или фильм','playlistSearch')+'<p class="matchHint" hidden>В твоих плейлистах нет совпадений.</p>'+ownLists()+
  '<div class="members"><button class="secondary" data-go="importCSV">Импорт CSV</button><button class="secondary" data-go="tab" data-val="types">Подборки по типу</button><button class="secondary" data-go="tab" data-val="people">Плейлисты зрителей</button></div>'+
  (Object.keys(state.lists).length?'<h2 class="pinnedHeading">Сохранённые подборки</h2><div class="listGrid">'+Object.values(state.lists).map(publicListCard).join('')+'</div>':''));return
 }
 const seen=page==='seen',past=page==='history',rows=past?history:seen?tracked():Object.values(state.later).reverse();
 main.innerHTML=body(heading(seen||past?pages[page]:'На потом',(!past&&!seen&&rows.length?batchBtn('На потом'):''))+
 (rows.length?grid(rows):empty(past?'Здесь появится история':seen?'Здесь будут просмотренные фильмы':'Здесь будут фильмы на потом',seen?'Отметьте фильм значком глаза или досмотрите не менее 90%.':'Выберите фильм в рекомендациях.')));
}
async function search(text){
 query=text;
 const out=$('.searchResults',root);if(!out)return;
 if(!text){out.innerHTML=rail('Популярное',homeData?.trending||[]);return}
 out.innerHTML=loading;
 const norm=t=>String(t||'').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}0-9]+/gu,' ').trim();
 const q=norm(text),suffix='?include_adult=false&query='+encodeURIComponent(text);
 const data=await get('search/multi'+suffix).catch(()=>null);
 const results=many(data?.results);
 if(query!==text||!out.isConnected)return;
 const people=(data?.results||[]).filter(x=>x.media_type==='person'&&!x.adult&&+x.id>0);
 out.innerHTML='<div class="foundPeople"></div><div class="charactersFound"></div>'+grid(results);
 const current=()=>query===text&&out.isConnected&&$('.charactersFound',out);
 const actors=await get('search/person'+suffix).catch(()=>null);
 if(!current())return;
 const names=Array.from(new Map(people.concat(actors?.results||[]).filter(x=>+x.id&&!x.adult).map(x=>[x.id,x])).values()).slice(0,6);
 if(names.length)$('.foundPeople',out).innerHTML='<h2>Актёры и создатели</h2><div class="foundRow">'+names.map(x=>`<button data-go="actorOpen" data-id="${+x.id}" data-name="${esc(x.name)}"><img alt="" src="${x.profile_path?img(x.profile_path,'w185'):'./img/actor.svg'}">${esc(x.name)}</button>`).join('')+'</div>';
 if(q.length>=3){
  const collections=await get('search/collection'+suffix).catch(()=>null);
  if(!current())return;
  const roles=curations.characters.filter(([name])=>norm(name).includes(q));
  const aliases={'вито корлеоне':230,'майкл корлеоне':230,'корлеоне':230,'том риддл':1241,'гермиона':1241,'рон уизли':1241,'джокер':263,'брюс уэйн':263,'гандиальф':119,'гэндальф':119,'арагорн':119,'тор':131296,'тони старк':131292,'железный человек':131292,'питер паркер':556,'индиана джонс':84,'гарри поттер':1241,'harry potter':1241,'john wick':404609,'batman':263,'джек воробей':295};
  const ids=[...new Set([aliases[q],...roles.map(x=>x[1]),...(collections?.results||[]).filter(x=>!x.adult).map(x=>+x.id)].filter(Number.isSafeInteger))].slice(0,3);
  const cards=[...catalog.values()].filter(c=>state.characters?.[id(c)]?.some(n=>norm(n).includes(q)));
  const parts=await Promise.all(ids.map(n=>get('collection/'+n).then(l=>many(l.parts)).catch(()=>[])));
  if(!current())return;
  const direct=new Set(results.map(id))
  const chars=unique(cards.concat(parts.flat())).filter(x=>!direct.has(id(x))).slice(0,16);
  if(chars.length)current().innerHTML=rail('Персонажи и киносерии',chars)
 }
 if(current()&&!results.length&&!names.length&&!current().children.length)out.innerHTML=data?'<p>Совпадений нет. Попробуйте имя актёра или название киносерии.</p>':failure()
}
function rate(c){
 const k=id(c),cur=state.seen[k],rank=boardRank(k)
 dialog.innerHTML=`<div class="rateBox" data-key="${k}">${btn('cancel','close','Закрыть','class="cancel"')}
 <h2>${esc(title(c))}</h2>
 ${boardPicker(c)}
 <div class="scores">${levels().map(g=>`<button data-go="setTier" data-val="${g.id}" style="background:${g.color}" title="${esc(g.desc)}" aria-pressed="${rank?.id===g.id}" class="${rank?.id===g.id?'picked':''}">${esc(g.name)}</button>`).join('')}</div>
 <button data-go="setTier" data-val="" class="secondary">${ic('eye')}${rank?'Снять оценку в этом списке':'Просмотрено без оценки'}</button>
 ${cur?'<button data-go="unmark" class="negative">Убрать из просмотренных</button>':''}</div>`
 if(!dialog.open)dialog.showModal()
 bindBoardPicker(dialog,c)
}

function go(next,keep=false){
 if(next!=='search'&&searchList){query=returnSearch?.query||'';searchList=returnSearch=null}
 if(views.length&&keep&&page===next)return;
 clearViews();

 if(keep&&next==='browse'&&browseTab==='quick'&&feed&&$('.picks',main)){dirty=false;feed.refresh();return}
 feed=null;
 const pos=keep?root.scrollTop:0;
 main.dataset.section=next;
 clearTimeout(findTimer);
 const v=++version;page=next;activeList=null;dirty=false;
 $$('header button',root).forEach(el=>el.classList.toggle('active',el.dataset.go===page||page==='catalog'&&el.dataset.val===category));
 if(next==='media')mediaOverview();
 if(next==='releases')releasePage();
 if(next==='home')home(v);
 if(next==='browse')browse();
 if(next==='sections')sections();
 if(next==='catalog')catalogPage();
 if(['seen','later','playlists','history'].includes(next))shelf();
 if(next==='tiers')tiers();
 if(next==='profile')profilePage();
 if(next==='news')newsPage();
 if(next==='downloads'&&pocket)pocket.render();else if(next==='queue'||next==='downloads')downloadPage();
 if(next==='search'){
  const dest=destination()
  const titleLine=dest?heading('Добавить в «'+dest.name+'»','<button class="secondary listDone" data-go="finishList">'+ic('check')+'Готово <span class="listTotal">'+dest.items.length+'</span></button>'):heading('Поиск',btn('home','close','Закрыть поиск'))
  main.innerHTML=body(titleLine+input('Фильм, сериал, актёр или персонаж','title',query)+'<div class="searchResults"></div>');
  search(query);if(!keep)$('input',main).focus();
 }
 if(['later','seen','history','queue','downloads'].includes(page)){
  $('nav [data-go=media]',root).classList.add('active');
  if(page!=='queue'&&page!=='downloads')$('.content',main)?.insertAdjacentHTML('afterbegin',mediaTabs())
 }
 if(page==='playlists')bindPlaylistSearch()
 if(page==='sections'||page==='releases')$('nav [data-go=catalog]',root).classList.add('active')
 if(page==='queue')$('.jobsIcon',root).classList.add('active');
 if(!keep)appear(main);
 root.scrollTop=pos;
}
function update(c){
 const k=id(c);
 if(!root.hidden){
  for(const hero of $$('.filmHero[data-key="'+k+'"]',root))$('.actionSpace',hero).innerHTML=showActions(c);
  if(page==='seen'||page==='later'||page==='tiers')go(page,true);
  else{
   for(const tile of $$('.pick[data-key="'+k+'"]',main))syncPick(tile)
   $$(`.tile[data-key="${k}"]`,root).forEach(tile=>tile.outerHTML=card(c,false,!!tile.closest('.inProgress')));
   const a=$(`.hero[data-key="${k}"] [data-go="laterToggle"]`,root);
   if(a)a.innerHTML=ic(state.later[k]?'check':'plus')+(state.later[k]?'Отложено':'На потом');
  }
 }
 $$(`.cinemaAction[data-key="${k}"]`).forEach(el=>{
    const isLater=el.dataset.go==='laterToggle';
    const label=isLater?(state.later[k]?'Отложено':'На потом'):rankLabel(k);
    el.innerHTML=(isLater?ic(state.later[k]?'check':'plus'):ic(state.seen[k]?'rank':'eye'))+'<span>'+esc(label)+'</span>';
    el.title=isLater?(state.later[k]?'Убрать из списка':'На потом'):(state.seen[k]?'Изменить тир':'Просмотрено · Оценить');
 });
}
// Nested views live under the same header. Keep the original feed DOM and scroll positions.
const views=[];
function clearViews(){
 for(const screen of views)screen.remove();
 views.length=0;main.hidden=false;
}
function pushView(label){
 const prev=views.at(-1)||main;
 prev.savedY=root.scrollTop;prev.hidden=true;
 const screen=document.createElement('section');
 screen.className='iskraView';screen.caption=label;
 const previous=views.at(-1)?.caption||({search:'Поиск',profile:'Профиль',news:'Уведомления',catalog:destinations[category]}[page]||pages[page]||'Назад');
 screen.innerHTML=`<button class="trail" data-go="returnView">${ic('left')}${esc(previous)}</button>`;
 views.push(screen);root.append(screen);root.scrollTop=0;appear(screen);
 return screen
}
function popView(){
 if(!views.length)return false;
 views.pop().remove();
 const prev=views.at(-1)||main;
 prev.hidden=false;
 if(prev===main&&dirty&&!activeList){
  dirty=false;
  if(['tiers','later','playlists','history','seen'].includes(page))go(page,true);
  else if(feed)feed.refresh()
 }
 root.scrollTop=prev.savedY||0;
 return true
}
function showActions(c){
 const k=id(c),saved=!!state.later[k]
 return `<div class="viewActions">
 <button class="primary" data-go="play">${ic('play')}${pocket?.local(c)?'Смотреть офлайн':itemFor(k)?.State==='ready'?'Смотреть с диска':'Смотреть'}</button>
 ${c.media_type==='tv'&&library.Items.some(x=>x.Key===k&&x.State==='ready')?'<button class="secondary" data-go="savedEpisodes">Выбрать серию</button>':''}
 <button class="joinBtn movieTogether" data-go="movieTogether">${togetherButton(c)}</button>
 ${pocket?pocket.actions(c):''}
 <button class="secondary movieSave" data-go="movieSave">${togetherButton(c,true)}</button>
 </div><div class="viewMinor">
 <button data-go="laterToggle">${ic(saved?'check':'plus')}${saved?'Отложено':'На потом'}</button>
 ${destination()?targetButton(c):'<button data-go="addTo">'+ic('plus')+'В плейлист</button>'}
 <button data-go="rate" title="Оценить · ${esc(activeBoard()?.name||state.primaryName||'Основной')}">${ic('rank')}${esc(rankLabel(k))}</button>
 ${(premiereDay(c)>isoDay()||state.reminders[k])?remindButton(c):''}<button data-go="viewMore">${ic('more')}Ещё</button></div>`
}
const extCache=new Map()
function publicData(url){
 const entry=extCache.get(url)
 if(entry&&Date.now()-entry.time<3600000)return entry.task
 const task=fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)})
  .then(r=>{if(!r.ok)throw Error();return r.json()})
  .catch(()=>{extCache.delete(url);return null})
 extCache.set(url,{task,time:Date.now()})
 if(extCache.size>120)extCache.delete(extCache.keys().next().value)
 return task
}
const isAnime=c=>c.original_language==='ja'&&genres(c).includes(16)
async function animeMetadata(c){
 if(!isAnime(c)||!year(c))return null
 const base='https://aniliberty.top/api/v1/'
 const norm=t=>String(t||'').toLowerCase().replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,'')
 const names=[title(c),c.original_title,c.original_name].map(norm).filter(Boolean)
 const matches=r=>Number(r.year)===Number(year(c))&&[r.name?.main,r.name?.english,r.name?.alternative].some(n=>names.includes(norm(n)))
 const data=await publicData(base+'app/search/releases?query='+encodeURIComponent(title(c)))
 if(!Array.isArray(data))return null
 const found=data.filter(matches)
 if(found.length!==1||!(+found[0].id>0))return null
 const release=await publicData(base+'anime/releases/'+Number(found[0].id))
 if(!release||!matches(release))return null
 return release
}
function voiceActors(release){
 return [...new Set((release?.members||[]).filter(m=>m.role?.value==='voicing'&&m.nickname).map(m=>m.nickname))].join(', ')
}
const scoreCache=new Map()
function scoreLine(c,ratings={}){
 const data={TMDB:c.vote_average,IMDb:c.imdb_rating,'Кинопоиск':c.kp_rating,...ratings}
 return Object.entries(data).filter(([,n])=>+n>0&&+n<=10).map(([label,n])=>'<span>'+(label==='TVmaze'?'<a href="https://www.tvmaze.com/" target="_blank" rel="noopener noreferrer">TVmaze</a>':label)+' <b>'+Number(n).toFixed(1)+'</b></span>').join('')
}
async function readScores(c,info,apply){
 const k=id(c),tv=c.media_type==='tv'
 let result=scoreCache.get(k)||{}
 function add(values){
  result={...scoreCache.get(k),...values}
  scoreCache.set(k,result)
  apply(result)
  const imdb=+result.IMDb
  if(imdb>0&&imdb<=10)for(const el of $$('.tile[data-key="'+k+'"] .score',root)){
   if(!el.querySelector('.tileImdb'))el.insertAdjacentHTML('beforeend','<i class="tileImdb">IMDb '+imdb.toFixed(1)+'</i>')
  }
 }
 if(isAnime(info))animeMetadata(info).then(r=>{
  if(!r)return
  add({'MyAnimeList':r.mal?.rating,'Shikimori':r.shikimori?.rating})
 })
 const ref=info.imdb_id||info.external_ids?.imdb_id||(await get(c.media_type+'/'+c.id+'/external_ids').catch(()=>null))?.imdb_id
 if(!/^tt\d{5,12}$/.test(ref))return
 publicData('https://v3-cinemeta.strem.io/meta/'+(tv?'series':'movie')+'/'+ref+'.json').then(x=>{
  const meta=x?.meta
  if(meta&&(meta.imdb_id||meta.id)===ref&&+meta.imdbRating>0)add({IMDb:+meta.imdbRating})
 })
 if(tv)publicData('https://api.tvmaze.com/lookup/shows?imdb='+ref).then(x=>{
  if(x?.externals?.imdb===ref&&x.rating?.average)add({TVmaze:x.rating.average})
 })
}
function extraRatings(c,m,box){
 const target=$('.ratingBadges',box)
 if(!target)return
 readScores(c,m,ratings=>{if(target.isConnected)target.innerHTML=scoreLine(m,ratings)})
 if(isAnime(m))animeMetadata(m).then(release=>{
  const names=voiceActors(release)
  if(names&&target.isConnected)$('.animeVoices',box).textContent='Озвучка AniLiberty · '+names
 })
}
function animeSources(r){
 if(!r||r.is_blocked_by_geo||r.is_blocked_by_copyright||!Array.isArray(r.torrents))return []
 return r.torrents.filter(t=>/^[0-9a-f]{40}$/i.test(t.hash)).map(t=>({
  Hash:t.hash,Title:[r.name.main,r.year,t.label||t.filename].filter(Boolean).join(' · '),Tracker:'AniLiberty',
  Voice:voiceActors(r)?'AniLiberty':'',Actors:voiceActors(r),Size:t.size,Seed:t.seeders,Peer:t.leechers,Completed:t.completed_times
 }))
}

function desktopFilm(c){
 const k=id(c),base=c.media_type+'/'+c.id,screen=pushView(title(c));
 const head=document.createElement('div');screen.append(head);head.className='filmHero';head.dataset.key=k;
 const rails=document.createElement('div');rails.className='detailSections';screen.append(rails);
 function paint(movie){
  const gs=genres(movie).map(g=>genre[g]).filter(Boolean);
  const minutes=+movie.runtime||0
  head.innerHTML=`<img alt="" class="scene" src="${img(artPath(movie),'w1280')}">
   <div class="filmCopy"><h1>${esc(title(movie))}</h1>
   <div class="viewMeta">
   ${[year(movie),c.media_type==='movie'?'Фильм':'Сериал',minutes?Math.floor(minutes/60)+' ч '+minutes%60+' мин':movie.number_of_seasons?'Сезонов '+Number(movie.number_of_seasons):'',...gs.slice(0,3)].filter(Boolean).map(esc).join(' · ')}</div>
   <div class="ratingBadges">${scoreLine(movie,scoreCache.get(k))}</div><div class="animeVoices"></div>
   <p>${esc(movie.overview||'')}</p><div class="actionSpace">${showActions(c)}</div></div>`
  const summary=$('p',head)
  if(summary.scrollHeight>summary.clientHeight+2){
   const more=document.createElement('button');more.className='inline';more.textContent='Читать описание';
   more.onclick=()=>showDownloadDialog(title(movie),'<p>'+esc(movie.overview)+'</p>');summary.after(more)
  }
 }
 paint(c)
 if(!state.covers?.[k]&&Object.keys(state.covers||{}).length)filmArt(c).then(rows=>{if(screen.isConnected)assignArt(c,rows)})
 rails.innerHTML='<div class="viewCast"></div><div class="program"></div><div class="memberships"></div><div class="fan"></div>'
 const data=get(base).catch(()=>null);
 data.then(m=>{if(screen.isConnected){if(m?.id){remember(m);paint({...c,...m})}extraRatings(c,{...c,...m},head)}})
 const credits=get(base+'/credits').catch(()=>null)
 credits.then(data=>{
  if(!screen.isConnected)return;
  const cast=(data?.cast||[]).filter(p=>p.name&&+p.id>0).slice(0,24)
  if(!cast.length)return;
  state.actors[k]=cast.map(p=>p.name);
  (state.characters??={})[k]=cast.map(p=>p.character).filter(Boolean);
  (state.roleCards??={})[k]=compact(c);save()
  $('.viewCast',rails).innerHTML='<h2>В ролях</h2><div>'+cast.map(p=>`<button data-go="actorOpen" data-id="${+p.id}" data-name="${esc(p.name)}">${p.profile_path?'<img loading="lazy" alt="" src="'+img(p.profile_path,'w185')+'">':ic('profile')}<span>${esc(p.name)}<small>${esc(p.character)}</small></span></button>`).join('')+'</div>'
 })
 const box=$('.program',rails);
 Promise.all([data,credits]).then(([info,cast])=>{
  if(!screen.isConnected)return;
  const movie=info||c,tv=c.media_type==='tv',actor=cast?.cast?.find(p=>+p.id&&p.name);
  const queries=[],add=(name,fn)=>queries.push({name,fn});
  const set=movie.belongs_to_collection;
  if(+set?.id)add(set.name,()=>get('collection/'+Number(set.id)).then(d=>many(d.parts).sort((a,b)=>year(a).localeCompare(year(b)))));
  add('Похожие '+(tv?'сериалы':'фильмы'),()=>movies(base+'/recommendations'));
  if(actor){
   const credits=()=>get('person/'+Number(actor.id)+'/combined_credits').then(d=>many((d.cast||[]).sort((a,b)=>b.vote_count-a.vote_count)))
   for(const type of ['movie','tv'])add((type==='movie'?'Фильмы':'Сериалы')+' · '+actor.name,async()=> (await credits()).filter(x=>x.media_type===type))
  }
  for(const g of genres(movie).filter(g=>genre[g]).slice(0,2))add(genre[g],()=>movies('discover/'+c.media_type+'?with_genres='+g+'&sort_by=popularity.desc'))
  if(/^\d{4}$/.test(year(movie)))add(year(movie)+' год',()=>movies('discover/'+c.media_type+'?'+(tv?'first_air_date_year':'primary_release_year')+'='+year(movie)))
  showProgram(box,queries,k,set?.id?'Коллекция TMDB и подборки ISKRA':'Подборки ISKRA')
 })
 localMemberships($('.memberships',rails),[c]);
 fanLists($('.fan',rails),[c])
}
function desktopActor(n,name){
 if(!Number.isSafeInteger(n)||n<=0)return;
 const screen=pushView(name);
 const body=document.createElement('div');body.className='personPage';screen.append(body)
 body.innerHTML=`<div class="personName"><h1>${esc(name)}</h1><button class="secondary" data-go="followActor" data-id="${n}" data-name="${esc(name)}">${ic('bell')}${state.following[n]?'Отписаться':'Подписаться'}</button></div><div class="creditsPage">${loading}</div><div class="memberships"></div><div class="fan"></div>`
 get('person/'+n+'/combined_credits').then(d=>{
  if(!screen.isConnected)return
  const films=unique(many((d.cast||[]).sort((a,b)=>b.vote_count-a.vote_count)))
  $('.creditsPage',body).innerHTML=['movie','tv'].map(t=>{
   const rows=films.filter(c=>c.media_type===t);
   return rail(t==='movie'?'Фильмы':'Сериалы',rows)
  }).join('')||'<p>Пока нет фильмов.</p>'
  localMemberships($('.memberships',body),films);
  fanLists($('.fan',body),films.slice(0,3))
 }).catch(()=>{$('.creditsPage',body).textContent='Не удалось получить фильмографию.'})
}
function showProgram(box,queries,key,label){
 box.innerHTML=`<h2>${esc(label)}</h2><div class="programGrid"></div>`
 const grid=$('.programGrid',box),usedArt=new Set()
 for(const {name,fn} of queries){
  const slot=document.createElement('button');slot.className='programCard';slot.hidden=true;grid.append(slot)
  fn().then(items=>{
   if(!box.isConnected)return
   const rows=unique(items).filter(c=>id(c)!==key)
   if(!rows.length)return
   const posters=rows.filter(c=>c.backdrop_path||c.poster_path).sort((a,b)=>Number(usedArt.has(id(a)))-Number(usedArt.has(id(b)))).slice(0,3)
   posters.forEach(c=>usedArt.add(id(c)))
   slot.hidden=false
   slot.innerHTML=`<div>${posters.map(c=>picture(c,true)).join('')}</div><b>${esc(name)}</b><small>${rows.length} в подборке</small>`
   slot.onclick=()=>viewLinked({name,items:rows,owner:label})
  }).catch(()=>{})
 }
}
function localMemberships(box,films){
 const keys=new Set(films.map(id))
 box.classList.add('linkedLists')
 box.refreshLists=()=>{
  const entries=[...state.playlists.map(l=>({...l,owner:'Мой плейлист'})),{name:'На потом',items:Object.values(state.later),owner:'Медиатека'},...state.friends.map(f=>({items:f.items,name:f.list||'От друга',owner:f.name})),...Object.values(state.lists).map(l=>({...l,owner:l.created_by,publicId:+l.id}))]
  const matches=entries.filter(l=>l.items?.some(c=>keys.has(id(c))))
  box.hidden=!matches.length;box.innerHTML='<h2>В моей медиатеке</h2><div class="members"></div>'
  for(const entry of matches){
   const b=document.createElement('button');b.className='secondary';b.textContent=entry.name+' · '+entry.items.length
   b.onclick=()=>viewLinked({...entry,items:many(entry.items)});$('.members',box).append(b)
  }
 }
 box.refreshLists()
}
function fanLists(box,films,related=false){
 const sources=films.filter(c=>c?.id).map(c=>({base:c.media_type+'/'+c.id+'/lists?page=',page:1}))
 if(!sources.length)return
 box.innerHTML=`<div class="fanBar"><h2>${related?'Списки с похожими фильмами и сериалами':'Плейлисты зрителей'}</h2><select aria-label="Порядок плейлистов"><option value="rank">Рекомендуемые</option><option value="pop">Популярные фильмы</option><option value="likes">Сохранения на TMDB</option><option value="count">Больше фильмов</option><option value="alpha">По названию</option></select></div><div class="listGrid"></div><button class="secondary loadFans">Ещё плейлисты</button>`
 const grid=$('.listGrid',box),more=$('.loadFans',box),sort=$('select',box)
 const loaded=new Map(),pending=[],seen=new Set()
 const generic=l=>/просмотр|посмотр|запланир|watched|watchlist|to watch|seen|^movies$|^films$|^test$|^[0-9 –-]+$/i.test(l.name)
 const priority=l=>(l.item_count>=5&&l.item_count<=150?6:0)+(l.description?2:0)+(/[а-яё]/i.test(l.name)?2:0)-(generic(l)?28:0)
 function paint(){
  const mode=sort.value,sorted=[...loaded.values()].sort((a,b)=>mode==='alpha'?a.l.name.localeCompare(b.l.name,'ru'):b[mode]-a[mode]||b.rank-a.rank)
  const focused=sorted.filter(x=>!generic(x.l))
  const selected=mode==='rank'&&focused.length?focused:sorted
  grid.innerHTML=selected.map(({l})=>publicListCard(l)).join('')||'<p>Пока нет открытых плейлистов с несколькими фильмами.</p>'
  for(const b of grid.querySelectorAll('.publicList')){
   const {l,likes}=loaded.get(+b.dataset.id)
   b.removeAttribute('data-go')
   if(mode==='likes')$('span',b).textContent+=' · ♥ '+likes
   b.onclick=()=>viewLinked({name:l.name,publicId:+l.id,owner:l.created_by})
  }
  $('option[value=likes]',box).hidden=!sorted.some(x=>x.likes>0)
 }
 sort.onchange=paint
 more.onclick=async()=>{
  more.disabled=true;more.textContent='Загрузка…'
  let failed=false,added=0
  for(let pass=0;pass<3&&added<6;pass++){
   if(!pending.length){
    const pages=await Promise.all(sources.filter(s=>!s.done).map(async s=>{
     try{
      const d=await get(s.base+s.page);
      s.done=s.page++>=(d.total_pages||1)
      return d.results||[]
     }catch{failed=true;return []}
    }))
    if(!box.isConnected)return
    pending.push(...pages.flat().filter(l=>l.name&&l.item_count>=3&&!l.adult&&l.public!==false&&+l.id>0&&!seen.has(+l.id)&&seen.add(+l.id)).sort((a,b)=>priority(b)-priority(a)))
   }
   if(!pending.length){if(failed||sources.every(s=>s.done))break;continue}
   const batch=pending.splice(0,6-added)
   const details=await Promise.all(batch.map(l=>get('list/'+Number(l.id)).catch(()=>null)))
   if(!box.isConnected)return
   details.forEach((l,i)=>{
    if(!l){failed=true;pending.push(batch[i]);return}
    const items=l.items?.filter(valid)||[]
    if(!l.name||!l.id||l.public===false||l.adult||items.length<2||!items.some(c=>c.poster_path))return
    const pop=items.reduce((n,c)=>n+Math.log1p(+c.vote_count||0),0)/items.length
    const covers=new Set(films.map(id))
    l={...l,items:[...items].sort((a,b)=>Number(covers.has(id(a)))-Number(covers.has(id(b))))}
    const likes=+l.favorite_count||0
    loaded.set(+l.id,{l,pop,likes,count:+l.item_count||items.length,rank:priority(l)+Math.log1p(likes)*2+pop});added++
   })
   if(failed)break
  }
  paint();more.disabled=false;more.hidden=!pending.length&&sources.every(s=>s.done)
  if(more.hidden&&!related&&films.length===1&&!$('.moreThemes',box)){
   const extra=document.createElement('button');extra.className='secondary moreThemes';extra.textContent='Найти списки с похожим кино';box.append(extra)
   extra.onclick=async()=>{
    extra.disabled=true;extra.textContent='Ищем подборки…';
    const seed=films[0],rows=await safe(seed.media_type+'/'+seed.id+'/recommendations')
    if(!rows.length){extra.disabled=false;extra.textContent='Нет похожих фильмов · повторить';return}
    const block=document.createElement('div');block.className='fan';extra.replaceWith(block)
    fanLists(block,rows.slice(0,3),true)
    block.scrollIntoView({block:'center'})
   }
  }
  more.textContent=failed?'Повторить загрузку':'Ещё плейлисты'
 }
 more.click()
}

function openMovie(c,play){
 if(!c)return
 if(!play){
  if(root.hidden&&!L.Account.Permit?.child)showSection('home')
  if(views.at(-1)?.querySelector('.filmHero')?.dataset.key!==id(c))desktopFilm(c)
  return
 }
 if(pocket)return pocket.watch(c)
 if(localPlay(c))return
 if(c.media_type==='tv'&&library.Items.some(x=>x.Key===id(c)&&x.State==='ready')){
  const rows=library.Items.filter(x=>x.Key===id(c)&&x.State==='ready').sort((a,b)=>(a.Label||a.Name).localeCompare(b.Label||b.Name,'ru',{numeric:true}))
  return savedPlayer(rows.find(x=>x.ID===state.lastEpisode?.[id(c)])||rows[0])
 }
 downloadChoice(c,false,true,true)
}
function torrentBrowser(c){
 root.hidden=true;
 L.Activity.push({url:'',title:'Торренты',component:'torrents',movie:{...c,title:title(c),original_title:c.original_title||c.original_name||title(c)},search:title(c),search_one:title(c),search_two:c.original_title||c.original_name||title(c),page:1})
}
function streamFallback(c){
 if(window.iskraPlatform){
  const paired=window.iskraEndpoint&&devices?.remote?.()?'Через '+devices.source():''
  return '<div class="dlBtns" data-key="'+id(c)+'"><button class="secondary" data-go="retryStream">Повторить поиск</button>'+(paired?'<button class="secondary" data-go="linkedStream">'+paired+'</button>':'')+'<button class="secondary" data-go="streamServer">Другой Server</button></div>'
 }
 return `<div class="dlBtns" data-key="${id(c)}"><button class="secondary" data-go="torrentBrowse">Расширенный поиск</button><button class="secondary" data-go="pluginSources">Источники плагинов</button></div>`
}
function applicationAction(e){
 const el=e.target.closest('[data-go]');if(!el||el.disabled)return;
 const {go:a,i,val}=el.dataset;
 if(a==='devices'){hideOptions();devices.show();return}
 if(a==='options'){
  desk.hidden=!desk.hidden;el.setAttribute('aria-expanded',String(!desk.hidden));return
 }
 hideOptions();
 if(a==='copyClub'||a==='copyField'){
  const input=a==='copyClub'?$('textarea',dialog):$('input',el.parentNode);
  input.focus();input.select();
  const ok=()=>{const old=el.innerHTML;el.textContent='Готово';setTimeout(()=>el.innerHTML=old,1400)};
  const fallback=()=>{if(document.execCommand('copy'))ok();else el.textContent='Ctrl + C'};
  if(navigator.clipboard)navigator.clipboard.writeText(input.value).then(ok,fallback);else fallback();
  return
 }
 const k=el.closest('[data-key]')?.dataset.key,c=catalog.get(k);
 if(a==='pocketSources'&&c&&pocket){pocket.source(c,pocket.has(c)?'choose':'save');return}
 if(a==='inspect'||a==='streamSource'){sourceDetails(el,a==='streamSource');return}
 if(dialog.open)dialog.close();
 if(extraAction(a,el,c,i,val))return;
 if(a==='downloads')groupFilter='';
 if(a==='downloads'&&library.Items.some(m=>m.State!=='ready')){go('queue');return}
 if(Object.hasOwn(pages,a)||a==='search'){go(a);return}
 if(a==='cancel'){joinAfter='';return}
 libraryAction(a,el,c,i,val);
 clubAction(a,el,c,val);
 if(a==='desktop')native('desktop-menu');
 if(a==='together')native('watch-together');
 if(a==='settings')return showSettings();
 if(a==='openServer')return openServer();
 if(a==='streamServer'&&c)return portableServer(()=>downloadChoice(c,false,true,true))
 if(a==='linkedStream'&&c&&devices.remote())return playServer(c,true)
 if(a==='retryStream'&&c)return downloadChoice(c,false,true,true)
 if(a==='subpage'){groupFilter='';go(val)}
 if(a==='retry'){memo.clear();go(page)}
 if(a==='shuffle'){round++;go('home',true)}
 if(a==='slide'){heroIndex=+i;$('.hero',main).outerHTML=hero()}
 if(a==='prev'||a==='next'){
  const row=$('.track',el.closest('.rail'));
  const far=row.scrollWidth-row.clientWidth;
  const step=($('.tile',row).offsetWidth+12)*Math.max(1,Math.floor(row.clientWidth/($('.tile',row).offsetWidth+10)));
  row.scrollTo({left:a==='next'?(row.scrollLeft>=far-3?0:row.scrollLeft+step):(row.scrollLeft<3?far:row.scrollLeft-step),behavior:keyboard||motion.matches?'instant':'smooth'});
 }
 if(c){
  if(a==='open'||a==='play')openMovie(c,a==='play');
  if(a==='laterToggle'){later(c);update(c);if(page==='playlists'&&!views.length)go(page,true)}
  if(a==='rate')rate(c);
  if(a==='setTier'){mark(c,val);update(c);if(page==='home'&&!root.hidden&&!views.length)go('home',true);tell(val?(activeBoard()?.name||state.primaryName||'Основной')+' · '+boardRank(id(c))?.name:'Просмотрено без оценки в этом списке')}
  if(a==='unmark'){
   const remove=()=>{dialog.close();unmark(c);update(c);tell('Отметка снята')}
   if(Object.values(state.boards).some(b=>b.scores[id(c)])||activeBoard()&&state.seen[id(c)]?.tier){
    const box=showDownloadDialog('Убрать из просмотренных?','<p>«'+esc(title(c))+'» потеряет оценки во всех тир-листах этого профиля.</p><div class="formFoot"><button class="secondary" data-go="cancel">Отмена</button><button class="negative">Убрать</button></div>')
    $('.negative',box).onclick=remove
   }else remove()
  }
 }
 if(a==='loadRows')showRows(+i);
 if(a==='tab'){browseTab=val;go('browse')}
 if(a==='cast'){filter.actor={id:+el.dataset.id,name:el.dataset.name};browse()}
 if(a==='reset'){filter={genre:'',actor:null,year:'',sort:'popularity.desc'};browse()}
 if(a==='saveFilter'){
  if(!state.filters.some(x=>JSON.stringify(x)===JSON.stringify(filter)))state.filters.push({...filter});
  save();browse();tell('Подборка сохранена');
 }
 if(a==='preset'){filter={...state.filters[+i]};browse()}
 if(a==='forget'){state.filters.splice(+i,1);save();browse()}
 if(a==='moreResults'){el.disabled=true;discover(+i)}
 if(a==='others'){communityPage=communityPage%5+1;community()}
 if(a==='backLists'){browseTab='people';go('browse')}
 if(a==='list'){browseTab='people';go('browse');openList(+el.dataset.id)}
 if(a==='moreList'){el.disabled=true;openList(activeList,+i)}
 if(a==='pin'){
  const n=+el.dataset.id;
  if(state.lists[n]){
   delete state.lists[n];el.innerHTML=ic('plus')+'Сохранить список';save();tell('Список удалён из сохранённых');
  }else get('list/'+n).then(l=>{
   state.lists[n]={id:n,name:l.name,created_by:l.created_by,item_count:l.item_count,items:many(l.items).map(compact)};
   save();el.innerHTML=ic('check')+'Сохранено';tell('Список добавлен на главную');
  }).catch(()=>tell('Не удалось сохранить список'));
 }
}
root.addEventListener('click',applicationAction);
function refreshPublic(){
 for(const path of [...memo.keys()])if(/^(list\/|(?:movie|tv)\/\d+\/lists)/.test(path)){memo.delete(path);expiry.delete(path)}
 communityPage=1;browse()
}
for(const type of ['mousedown','click'])window.addEventListener(type,e=>{
 const entry=e.target.closest?.('.head__menu-icon,.head .open--search,.head .profileShortcut,.head .cinemaHome');
 if(!entry||dialog.open)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(type==='click')showSection(entry.matches('.head__menu-icon')?'sections':entry.matches('.profileShortcut')?'profile':entry.matches('.cinemaHome')?'home':'search')
},true);
dialog.addEventListener('click',e=>{if(e.target===dialog){joinAfter='';dialog.close()}else applicationAction(e)});
root.addEventListener('input',e=>{
 const el=e.target;if(el.tagName!=='INPUT')return;
 clearTimeout(findTimer);
 if(el.name==='author')filterLists();
 if(el.name==='title'){query=el.value.trim();findTimer=setTimeout(()=>search(query),350)}
 if(el.name==='actor')findTimer=setTimeout(()=>actorSearch(el),320);
});
root.addEventListener('change',e=>{
 if(e.target.name==='group'){groupFilter=e.target.value;downloadPage();return}
 if(e.target.tagName==='SELECT'&&e.target.closest('.filters')){filter[e.target.name]=e.target.value;discover()}
});
root.addEventListener('submit',e=>{
 e.preventDefault();
 const input=$('input',e.target);
 const match=input.value.trim().match(/^(?:https?:\/\/(?:www\.)?themoviedb\.org\/list\/)?(\d{1,10})(?:[-/?#].*)?$/i);
 if(e.submitter==null&&document.activeElement?.name==='author')return filterLists();
 if(match&&+match[1])openList(+match[1]);else if(input.value.trim())findListFilm(input.value.trim());else{exampleMovie=null;communityPage=1;browse()}
});
root.addEventListener('scroll',()=>$('header',root).classList.toggle('solid',root.scrollTop>40),{passive:true});
root.addEventListener('pointerdown',e=>{if(!e.target.closest('.actors')&&$('.suggest',main))$('.suggest',main).innerHTML=''});
let drag=null;
function endDrag(event,cancel){
 if(!drag)return;
 const {copy,original,key}=drag;
 drag=null;
 const row=copy&&!cancel&&document.elementFromPoint(event.clientX,event.clientY)?.closest('.tierRow');
 copy?.remove();original.classList.remove('lifting');
 $$('.tierRow.over',root).forEach(el=>el.classList.remove('over'));
 if(row&&catalog.has(key)){
  const c=catalog.get(key);mark(c,row.dataset.tier);update(c);
 }
}
root.addEventListener('pointerdown',e=>{
 const item=e.target.closest('.tierRow .tileOpen');
 if(e.button!==0||!item)return;
 const original=item.closest('.tile');
 drag={original,key:original.dataset.key,x:e.clientX,y:e.clientY};
 item.setPointerCapture(e.pointerId);
});
root.addEventListener('pointermove',e=>{
 if(!drag)return;
 if(!drag.copy){
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  drag.copy=drag.original.cloneNode(true);
  drag.copy.classList.add('floatingPoster');root.append(drag.copy);
  drag.original.classList.add('lifting');
 }
 drag.copy.style.left=e.clientX+'px';drag.copy.style.top=e.clientY+'px';
 const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tierRow');
 $$('.tierRow',main).forEach(el=>el.classList.toggle('over',el===row));
 if(e.clientY>innerHeight-50)root.scrollTop+=14;
 if(e.clientY<110)root.scrollTop-=14;
});
root.addEventListener('pointerup',e=>endDrag(e,false));
root.addEventListener('pointercancel',e=>endDrag(e,true));
window.addEventListener('blur',()=>endDrag(null,true));
function homeVisible(){
 return !root.hidden&&!document.body.classList.contains('settings--open')&&!$('.settings.animate,.selectbox__layer:has(+ .selectbox__body.show),.modal,.player,.extensions,.search--open,.screensaver:not(.hide)') && !/^settings|^select|^modal|^extension|^player/.test(L.Controller.enabled()?.name||'');
}
// At the root of the original Lampa stack, Activity.backward() has nowhere to go.
function closeSidebar(e){
 e.preventDefault();e.stopImmediatePropagation();
 L.Controller.toggle('content');
 if(fromCinema){
  fromCinema=classic=false;
  showHome();
 }
}
window.addEventListener('pointerdown',e=>{
 if(!document.body.classList.contains('menu--open'))return;
 if(e.target.closest('.wrap__left,.menu')){fromCinema=false;return}
 closeSidebar(e);
},true);
window.addEventListener('keydown',e=>{
 if(document.body.classList.contains('menu--open')&&(e.key==='Escape'||e.key==='Backspace')){
  closeSidebar(e);return;
 }
 if(e.key==='Enter'&&document.body.classList.contains('menu--open'))fromCinema=false;
 if(!dialog.open&&!homeVisible())return;
 if(e.key==='F10'||e.key==='F11'||e.key==='F5'||e.ctrlKey&&e.key==='r')return;
 e.stopImmediatePropagation();
 if(dialog.open&&e.target.matches?.('.ipEntry input,[data-mobile-code],.serverSetup input[type=url]')){
  // This capture listener isolates Lampa shortcuts. Forward input actions
  // before they can be swallowed by keyboard navigation.
  e.target.onkeydown?.(e)
  if(e.defaultPrevented)return
 }
 if(e.target.closest?.('.boardPicker')?.boardKey?.(e)){e.preventDefault();return}
 const inField=e.target.matches('input,select,textarea');
 if(dialog.open&&$('.identityStudio',dialog)?.onCropKey?.(e)){e.preventDefault();return}
 if(e.key==='Escape'||(e.key==='Backspace'&&!inField)){
   e.preventDefault();
   if(dialog.open){joinAfter='';dialog.close()}
   else if($('.suggest:not(:empty)',main))$('.suggest',main).innerHTML='';
   else if(popView())return;
   else if(destination())finishList();
   else if(activeList){browseTab='people';go('browse')}
   else if(page!=='home')go('home');
   else root.scrollTop=0;
 }else if(e.key==='Enter'&&e.target.name==='actor'){
   e.preventDefault();$('.suggest button',main)?.click();
 }else if(!inField&&!dialog.open&&e.key==='/'){e.preventDefault();go('search')}
 else if(!inField&&['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)){
   const scope=dialog.open?dialog:root;
   const options=$$('button:not(:disabled),input,select',scope).filter(a=>a.offsetWidth>0&&!a.closest('.quick'));
   const focus=document.activeElement;
   if(!options.includes(focus)){options[0]?.focus();return}
   const a=focus.getBoundingClientRect(),dx=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,dy=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
   let winner=null,min=Infinity;
   for(const option of options){
    const b=option.getBoundingClientRect(),x=b.left+b.width/2-a.left-a.width/2,y=b.top+b.height/2-a.top-a.height/2;
    const forward=dx*x+dy*y,offset=Math.abs(dx*y+dy*x);
    if(forward<6)continue;
    const score=forward+offset*2.2;
    if(score<min){winner=option;min=score}
   }
   e.preventDefault();winner?.focus();
 }
},true);
window.addEventListener('mouseup',e=>{if(e.button===3&&!dialog.open&&homeVisible()&&views.length){e.preventDefault();e.stopImmediatePropagation();popView()}},true);
for(const evt of ['keyup','keypress'])window.addEventListener(evt,e=>{if(dialog.open||homeVisible())e.stopImmediatePropagation()},true);
function styleDetail(e,c,box){
 const panel=box.closest('.full-start-new'),movie=e.data.movie;
 if(!panel.length||panel.hasClass('cinemaDetail'))return;
 panel.addClass('cinemaDetail');
 e.body.addClass('cinemaPage');
 const tv=c.media_type==='tv',original=tv?c.original_name:c.original_title;
 const headline=panel.find('.full-start-new__title');
 headline.css('--size',title(c).length>35?'3.3vw':title(c).length>17?'4.35vw':'5.6vw');
 headline.before(`<div class="detailKind">${tv?'Сериал':'Фильм'}${original&&original!==title(c)?`<span>${esc(original)}</span>`:''}</div>`);
 const time=Number(c.runtime),seasons=+movie.number_of_seasons;
 const ending=new Intl.PluralRules('ru').select(seasons);
 const seasonText=seasons?seasons+' '+({one:'сезон',few:'сезона'}[ending]||'сезонов'):'';
 const duration=tv?seasonText:(time>0?[time>=60?Math.floor(time/60)+' ч':'',time%60?time%60+' мин':''].filter(Boolean).join(' '):'');
 const names=movie.genres?.map(g=>genre[g.id]||g.name).filter(Boolean).slice(0,3).join('  ·  ');
 const line=panel.find('.full-start-new__rate-line');
 line.find('.rate--tmdb').prepend(ic('star'));
 line.append([year(c),duration,names].filter(Boolean).map(s=>`<span class="detailFact">${esc(s)}</span>`).join(''));
 const text=movie.tagline||c.overview?.split(/(?<=[.!?])\s/)[0];
 if(text)line.after(`<div class="detailLead">${esc(text)}</div>`);
 const bar=progress(c);
 if(bar)box.before(`<div class="detailProgress">${bar}</div>`);
 box.find('.button--play>svg').first().replaceWith(ic('play'));
 box.children().each(function(){
  if(!this.title)this.title=this.textContent.trim()||'Другие действия';
 });
 const cast=e.data.persons?.cast?.filter(p=>p.id&&p.name).slice(0,5);
 if(cast?.length){
  const row=window.jQuery('<div class="detailCast"><div class="castLabel">В главных ролях</div><div class="castList"></div></div>');
  for(const person of cast){
   const src=person.profile_path?img(person.profile_path,'w185'):'./img/actor.svg';
   const item=window.jQuery(`<div class="castItem selector" title="${esc(person.name)}"><img alt="" src="${src}"><div><b>${esc(person.name)}</b><small>${esc(person.character)}</small></div></div>`);
   item.find('img').one('error',function(){this.src='./img/actor.svg'});
   item.on('hover:enter',()=>L.Activity.push({url:person.url||'',component:'actor',title:person.name,id:person.id,source:person.source||c.source}));
   row.find('.castList').append(item);
  }
  panel.append(row);
 }
 const art=e.body.find('.full-start__background');
 if(!art.length&&c.backdrop_path&&!L.Storage.field('light_version')){
  e.body.prepend(`<img class="full-start__background loaded" alt="" src="${img(c.backdrop_path,'w1280')}">`);
 }
 if(!e.body.find('.full-start__background').length)panel.addClass('posterFallback');
 e.body.find('.full-start__background').one('error',()=>panel.addClass('posterFallback'));
}
L.Listener.follow('full',e=>{
 if(e.type!=='complite')return;
 const c=remember(e.data.movie);if(!c)return;
 const k=id(c),box=e.body.find('.full-start-new__buttons');
 for(const a of ['laterToggle','rate']){
  const b=window.jQuery(`<div class="full-start__button selector cinemaAction" data-key="${k}" data-go="${a}"></div>`);
  b.on('hover:enter',()=>{if(a==='rate')rate(c);else {later(c);update(c)}});
  const anchor=box.find('.button--book').first();
  if(anchor.length)anchor.before(b);else box.append(b);
 }
 let anchor=box.find('.button--play').first();
 for(const save of [false,true]){
  const b=window.jQuery(`<div data-key="${k}" class="full-start__button selector ${save?'movieSave':'movieTogether'}">${togetherButton(c,save)}</div>`);
  b.on('hover:enter',()=>downloadChoice(c,!save));
  if(anchor.length)anchor.after(b);else box.append(b);
  anchor=b
 }
 const disk=window.jQuery(`<div class="full-start__button selector movieDisk" data-key="${k}">${ic('play')}<span>С диска</span></div>`);
 disk.on('hover:enter',()=>{if(!localPlay(c))downloadChoice(c,false)});
 disk.toggleClass('hide',itemFor(k)?.State!=='ready'||c.media_type==='tv');anchor.after(disk);
 const follow=window.jQuery(`<div class="full-start__button selector movieBell" title="Подписки и премьеры">${ic('bell')}</div>`);
 follow.on('hover:enter',()=>{
  const cast=e.data.persons?.cast?.filter(p=>p.id&&p.name).slice(0,16)||[];
  showDownloadDialog('Подписки',`<p>Выберите актёра, чтобы видеть фильмы с ним в меню «Уведомления и подписки».</p><div class="sourceRows"><button data-go="followShow" data-key="${k}">${state.shows[k]?'Отписаться от':'Следить за'} «${esc(title(c))}»</button>${cast.map(p=>`<button data-go="followActor" data-id="${+p.id}" data-name="${esc(p.name)}">${state.following[p.id]?'✓ Отписаться · ':'＋ '}${esc(p.name)}</button>`).join('')}</div>`)
 });
 box.append(follow);
 const more=window.jQuery(`<div class="full-start__button selector movieList" title="В плейлист">${ic('plus')}<span>В плейлист</span></div>`);
 more.on('hover:enter',()=>addTo(c));box.append(more);
 const tools=window.jQuery('<div class="full-start__button selector deskExtra"><span>Ещё</span>'+ic('more')+'</div>');
 tools.on('hover:enter',()=>moreActions(c));box.append(tools);
 box.find('.button--book,.button--reaction,.button--subscribe,.button--options,.movieBell').removeClass('selector').addClass('desktopHidden');
 const second=window.jQuery('<div class="minorActions"></div>');
 second.append(box.find('.cinemaAction[data-go=laterToggle]')).append(more).append(box.find('.cinemaAction[data-go=rate]')).append(tools);box.append(second);

 const cast=(e.data.persons?.cast||e.data.credits?.cast||e.data.movie.credits?.cast||[]).slice(0,8);
 const roles=(e.data.persons?.cast||e.data.credits?.cast||[]).map(p=>p.character).filter(Boolean).slice(0,30);
 if(roles.length){(state.characters??={})[k]=roles;(state.roleCards??={})[k]=compact(c)}
 if(cast.length){state.actors[k]=cast.map(p=>p.name).filter(Boolean);save()}
 styleDetail(e,c,box);
 mountLists(box.closest('.full-start-new')[0],e.data.movie);
 update(c);
 setTimeout(()=>{
  update(c);
  if(autoPlay===k&&L.Activity.active()?.component==='full'){
    autoPlay='';
    const button=box.find('.button--play:not(.hide)');
    if(button.length)button.trigger('hover:enter');else tell('Источники для просмотра не найдены');
  }
 },260);
});
// The native queue owns paths and files. The browser only sends movie selections.
window.lampaIsSaving=h=>library.Items.some(m=>m.Hash===h&&!['ready','error','paused'].includes(m.State));
let library={Folder:'',Items:[]},folderNext=null,groupFilter='',sourceGeneration=0;
const lib=(Cmd,extra={})=>native('lib:'+JSON.stringify({Cmd,...extra}));
const steps={choose:'Выбор серий',queued:'В очереди',search:'Ищем раздачу',metadata:'Получаем список файлов',buffer:'Ждём данные',active:'Скачивание',paused:'На паузе',error:'Нужно действие',ready:'Скачано'};
const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' ГБ':n>=1048576?(n/1048576).toFixed(1)+' МБ':Math.ceil(n/1024)+' КБ';
const pct=m=>m.Total?Math.min(100,Math.floor(m.Done*100/m.Total)):0;
const wheel=m=>`<i class="dlRing" style="--part:${pct(m)}%"><b>${pct(m)}%</b></i>`;
const itemFor=k=>library.Items.find(x=>x.Key===k&&!['ready','error','paused'].includes(x.State))||library.Items.find(x=>x.Key===k&&x.State==='ready')||library.Items.find(x=>x.Key===k);
let joinAfter='',pendingGroup='';
function localPlay(c){
 const m=itemFor(id(c));
 if(m?.State==='ready'&&c.media_type!=='tv'){savedPlayer(m);return true}
 return false
}
function choice(c){
 return {Key:id(c),Title:title(c),Kind:c.media_type,Year:year(c),Original:c.original_title||c.original_name||'',Poster:c.poster_path||''};
}
function folderThen(fn){
 if(library.Folder)return fn();
 folderNext=fn;lib('folder')
}
const queueTickets=new Map();
window.takeQueueSelection=t=>{const data=queueTickets.get(t);queueTickets.delete(t);return data};
function schedule(rows,group='',jobID=''){
 if(!rows.length)return tell('Нет доступных фильмов');
 if(rows.length>1500)return tell('В одном задании можно добавить до 1500 фильмов');
 const request={Cmd:jobID?'episodes':'add',Choose:!library.Folder,ID:jobID,Rows:rows,Group:group};
 if(!window.chrome?.webview)return tell('Откройте настольную версию ISKRA');
 if(window.iskraCross)return native('selection:'+JSON.stringify(request))
 const ticket=crypto.randomUUID();
 queueTickets.set(ticket,'lib:'+JSON.stringify(request));
 window.open(location.origin+'/queue/'+ticket,'_blank');
 setTimeout(()=>{if(queueTickets.delete(ticket))tell('Не удалось передать выбор. Повторите нажатие.')},8000)
}
function showSettings(){
 const palette=window.IskraPalette
 let [key,hex]=palette.selection()
 const box=showDownloadDialog('Настройки',`
  <section class="appearance">
   <h3>Цветовая схема</h3>
   <div class="swatches">${Object.entries(palette.themes).map(([k,[name,bg,panel,card,accent]])=>
    `<button type="button" data-scheme-key="${k}" style="--swBg:${bg};--swPanel:${panel};--swCard:${card};--swAccent:${accent}">
     <span class="scene" aria-hidden="true"><i></i><i></i><i></i></span><span class="label">${name}${ic('check')}</span></button>`).join('')}</div>
   <div class="accentEdit"><label><input type="color" name="accent">Свой акцент</label><button class="inline" type="button" data-reset>Вернуть цвет темы</button></div>
   <div class="settingLinks">
    <button type="button" data-server>${ic('download')}Server<small></small>${ic('right')}</button>
    <button type="button" data-advanced>${ic('gear')}Все настройки Lampa${ic('right')}</button>
   </div>
   <div class="formFoot"><button data-go="cancel" class="secondary">Отмена</button><button class="primary" type="button" data-save>Сохранить</button></div>
  </section>`)
 const picker=$('[name=accent]',box)
 const update=()=>{
  palette.paint(key,hex)
  for(const el of $$('[data-scheme-key]',box))el.setAttribute('aria-pressed',String(el.dataset.schemeKey===key))
  picker.value=hex||palette.themes[key][4]
  $('[data-reset]',box).disabled=!hex
 }
 for(const el of $$('[data-scheme-key]',box))el.onclick=()=>{key=el.dataset.schemeKey;hex='';update()}
 picker.oninput=()=>{hex=picker.value;update()}
 $('[data-reset]',box).onclick=()=>{hex='';update()}
 $('[data-save]',box).onclick=()=>{palette.save(key,hex);dialog.close()}
 $('[data-advanced]',box).onclick=()=>{dialog.close();L.Controller.toggle('settings')}
 $('[data-server]',box).onclick=()=>openServer()
 dialog.addEventListener('close',palette.restore,{once:true})
 update();renderServerState()
}
const remoteServer=()=>!window.iskraEndpoint&&devices?.remote?.()
const serverOff=()=>window.iskraServer===false&&!remoteServer()
function renderServerState(){
 const label=$('[data-server] small',dialog)
 if(label)label.textContent=remoteServer()?'Через устройство':serverOff()?'Не подключён':'Подключён'
}
function playServer(c,viaLinked){
 window.IskraAddress.choose(viaLinked&&!!devices.remote())
 const play=()=>downloadChoice(c,false,true,true)
 return serverOff()?connectForFilm(play):play()
}
function connectForFilm(after,local){
 if(window.iskraCross||!(window.iskraHome||window.iskraPWA||window.iskraPlatform==='phone'))return portableServer(after)
 devices.show(after?()=>{window.IskraAddress.choose(true);after()}:null,()=>portableServer(after),local)
}
function portableServer(after){
 const address=window.IskraAddress,linked=devices?.linked?.()
 const canPair=!!(window.iskraHome||window.iskraPWA||window.iskraPlatform==='phone')&&!window.iskraCross
 const box=showDownloadDialog('Server','<form class="serverSetup" novalidate>'+
  (canPair?'<button type="button" class="secondary" data-code>'+ic('phone')+'<span>'+(linked?'Мои устройства':'По коду')+'</span>'+ic('right')+'</button>':'')+
  '<div role="group" class="methodTabs" aria-label="Ввести адрес"><button type="button" data-method="url">Адрес</button><button type="button" data-method="ip">IP по цифрам</button></div>'+
  '<input type="url" class="clubField" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="'+(address.locked?'https://server.example':'192.168.1.20:8090')+'" aria-label="Адрес Server">'+
  '<div data-numbers></div>'+
  '<label class="pairAuto"><input type="checkbox" data-remember>Подключаться при запуске</label>'+
  '<p role="status" aria-live="polite"></p><div class="formFoot"><button type="button" class="secondary" data-reset>Забыть</button><button class="primary" type="submit" data-connect>Подключиться</button></div></form>')
 const form=$('form',box),field=$('[type=url]',box),status=$('[role=status]',box),submit=$('[data-connect]',box)
 const reuse=$('[data-remember]',box),numbers=$('[data-numbers]',box),forget=$('[data-reset]',box)
 const saved=localStorage.getItem('iskra-server-url')||''
 field.value=saved
 reuse.checked=localStorage.getItem('iskra-server-remember')!=='no'
 forget.hidden=!saved
 let controller
 const reset=msg=>{
  controller?.abort();controller=null
  status.textContent=msg||'';submit.disabled=false;submit.textContent='Подключиться'
 }
 const current=()=>box.isConnected&&dialog.open
 const ip=address.segments(numbers,{value:saved,name:'IP Server',port:true,edit:reset,submit:()=>submit.click()})
 function mode(numeric){
  if(numeric)ip.fill(field.value)
  else if(!numbers.hidden){try{field.value=ip.read()}catch{}}
  reset();field.hidden=numeric;numbers.hidden=!numeric
  for(const b of $$('[data-method]',box))b.setAttribute('aria-pressed',String((b.dataset.method==='ip')===numeric))
 }
 numbers.hidden=true
 for(const b of $$('[data-method]',box))b.onclick=()=>mode(b.dataset.method==='ip')
 mode(!saved&&!address.locked&&!window.iskraPWA&&!window.iskraCross)
 if(window.iskraCross&&!saved)field.value='http://127.0.0.1:8090'
 field.oninput=()=>reset()
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit.click()}}
 if(canPair)$('[data-code]',box).onclick=()=>{
  reset();connectForFilm(after)
 }
 forget.onclick=()=>{reset();address.save('',false);dialog.close();tell('Адрес удалён')}
 dialog.addEventListener('close',()=>controller?.abort(),{once:true})
 form.onsubmit=async e=>{
  e.preventDefault()
  if(submit.disabled)return
  const request=controller=new AbortController()
  try{
   const raw=numbers.hidden?field.value:ip.read()
   const local=canPair&&address.home(raw)
   if(local){
    reset()
    return connectForFilm(after,local)
   }
   const origin=address.normalize(raw)
   submit.disabled=true;submit.textContent='Проверяем…';status.textContent='Проверяем связь с Server'
   await address.probe(origin,request)
   if(!current()||request!==controller)return
   address.save(origin,reuse.checked)
  }catch(err){
   if(current()&&request===controller)reset(address.message(err))
   return
  }
  controller=null;dialog.close();tell('Server подключён')
  if(typeof after==='function')after()
 }
}


function openServer(){
 if(window.iskraPlatform)return portableServer()
 if(!window.chrome?.webview)return tell('Управление сервером доступно в настольной версии ISKRA')
 if(window.iskraCross)return native('server')
 window.open(location.origin+'/server','_blank')
}
function requireServer(){
 if(window.iskraPlatform)return portableServer()
 showDownloadDialog('Server не подключён','<p>Чтобы смотреть раздачи и загружать фильмы, подключите сервер. Вы можете указать адрес работающего Server.</p><div class="formFoot"><button class="secondary" data-go="cancel">Отмена</button><button class="primary" data-go="openServer">Подключить сервер</button></div>')
}
function showDownloadDialog(top,html){
 dialog.innerHTML=`<div class="dlDialog">${btn('cancel','close','Закрыть','class="cancel"')}<h2>${esc(top)}</h2>${html}</div>`;
 if(!dialog.open)dialog.showModal();
 return $('.dlDialog',dialog);
}
function togetherButton(c,forSave=false){
 const m=itemFor(id(c));
 const live=m&&!['error','ready'].includes(m.State);
 if(forSave)return (m?.State==='ready'?ic('check'):ic('download'))+'<span>'+(m?.State==='ready'?'На диске':live?'Очередь':'Скачать')+'</span>';
 return (live?wheel(m):ic('people'))+`<span>${live?steps[m.State]:'Смотреть вместе'}</span>`;
}
function refreshQueue(m){
 for(const el of $$('.movieDisk')){const k=el.dataset.key;el.classList.toggle('hide',itemFor(k)?.State!=='ready'||k.startsWith('tv_'))}
 const count=library.Items.filter(m=>m.State!=='ready').length;
 const shortcut=$('.jobsIcon',root);
 shortcut.dataset.count=count>99?'99+':count?String(count):'';
 shortcut.title=count?'В очереди · '+count:'Загрузки и очередь';
 $('.downloadShortcut')?.classList.toggle('hasJobs',count>0);
 for(const el of $$('.movieTogether,.movieSave')){
  const k=el.closest('[data-key]')?.dataset.key,c=catalog.get(k);
  if(!c||m&&m.Key!==k)continue;
  el.innerHTML=togetherButton(c,el.classList.contains('movieSave'));
 }
 if(dialog.open&&$('.dlLive',dialog)){
  const x=library.Items.find(x=>x.ID===$('.dlLive',dialog).dataset.id);
  if(x?.State==='choose')return episodePicker(x);
  if(x&&m){if(m.ID===x.ID){$('.dlLive .dlMeter',dialog).innerHTML=meter(x);const ring=$('.dlLive .dlRing',dialog);if(ring)ring.outerHTML=wheel(x)}}else if(x)liveDialog(x);else dialog.close()
 }
 if(!root.hidden&&(page==='queue'||page==='downloads')){
  if(!m)downloadPage();else{
   const row=$(`[data-job="${m.ID}"]`,main);
   if(row)$('.dlMeter',row).innerHTML=meter(m)
  }
 }
}
let localCheck=null,measureTimer,serverLimit=0
const netHistory=new Map()
function rememberRate(item,d){
 const time=Date.now(),speed=+d.download_speed
 if(!(speed>=0))return
 const rows=(netHistory.get(item.ID)||[]).filter(x=>time-x.time<22000)
 rows.push({speed,time})
 netHistory.clear()
 netHistory.set(item.ID,rows)
}
function measurement(){
 if(!localCheck)return ''
 if(localCheck.Message)return localCheck.Message
 if(localCheck.waiting)return 'Проверяем путь от Server до диска…'
 const m=library.Items.find(x=>x.State==='active')
 const info=['Server → диск · '+bytes(localCheck.Speed)+'/с.']
 if(serverLimit>0)info.push('В Server задан предел '+serverLimit+' КБ/с.')
 else if(!m||localCheck.id!==m.ID)info.push('Локальный тест. Скорость интернета здесь не учитывается.')
 else{
  const rows=(netHistory.get(m.ID)||[]).filter(x=>Date.now()-x.time<22000)
  if(rows.length<3)info.push('Собираем данные о раздаче…')
  else{
   const rate=rows.reduce((v,x)=>v+x.speed,0)/rows.length
   info.push('Из сети в среднем '+bytes(rate)+'/с ('+(rate*8/1e6).toFixed(1)+' Мбит/с).')
   if(localCheck.Speed>rate*3&&rate<2*1048576)info.push('От участников поступает мало данных. Можно попробовать другую раздачу.')
   else if(m.Speed>0&&rate>m.Speed*2)info.push('Сервер получает данные быстрее записи. Часть данных может быть в кэше.')
  }
 }
 return info.join(' ')
}
function showMeasurement(){
 const area=$('.localResult',main),btn=$('[data-go="measure"]',main)
 if(area)area.textContent=measurement()
 if(btn)btn.disabled=!!localCheck?.waiting
}
function measureSpeed(){
 if(!window.chrome?.webview)return tell('Тест доступен в настольной версии ISKRA')
 if(localCheck?.waiting)return
 localCheck={waiting:true,id:library.Items.find(x=>x.State==='active')?.ID}
 showMeasurement();refreshStats()
 openExternal({Cmd:'measure'})
 measureTimer=setTimeout(()=>{localCheck={Message:'Проверка не завершена. Повтори позже.'};showMeasurement()},26000)
}
const liveStats=new Map();
let checking=false;
async function refreshStats(){
 if(checking||document.hidden||serverOff())return;
 const item=library.Items.find(x=>['active','metadata','buffer'].includes(x.State)&&/^[0-9a-f]{40}$/i.test(x.Hash));
 if(!item){liveStats.clear();netHistory.clear();return}
 if(root.hidden&&!dialog.open||!dialog.open&&page!=='queue')return;
 checking=true;
 try{
  const d=await tsAPI('/torrents',{action:'get',hash:item.Hash});
  if(d?.active_peers==null&&d?.connected_seeders==null)return;
  rememberRate(item,d);showMeasurement()
  liveStats.set(item.ID,(+d.active_peers===0?'Нет активных пиров · ':'')+'Участники '+peerStat(d.active_peers)+' из '+peerStat(d.total_peers)+' · раздающих подключено '+peerStat(d.connected_seeders)+(d.download_speed!=null?' · сеть '+bytes(+d.download_speed||0)+'/с':''));
  if(library.Items.includes(item))refreshQueue(item)
 }catch{liveStats.set(item.ID,'Server не отвечает · проверяем подключение');refreshQueue(item)}finally{checking=false}
}
setInterval(refreshStats,3200);
function meter(m){
 const duration=m.Speed?Math.ceil((m.Total-m.Done)/m.Speed):0;
 const note=[m.Note||(m.State==='ready'?m.Name:''), ['metadata','buffer','active'].includes(m.State)?liveStats.get(m.ID):''].filter(Boolean).join(' · ');
 return `<div class="dlMeta"><b>${steps[m.State]}</b><span>${m.Total?(m.State==='ready'?'':bytes(m.Done)+' из ')+bytes(m.Total):''}</span>${m.Speed?`<span>${bytes(m.Speed)}/с · осталось ${duration>=60?Math.ceil(duration/60)+' мин':duration+' с'}</span>`:''}</div>
 ${m.State!=='ready'?`<div class="dlTrack"><i style="width:${pct(m)}%"></i></div>`:''}${note?`<small>${esc(note)}</small>`:''}`;
}
function buttons(m){
 const act=(cmd,txt,cls='secondary')=>`<button class="${cls}" data-go="job" data-val="${cmd}" data-id="${m.ID}">${txt}</button>`;
 return `<div class="dlBtns">${m.State==='ready'?(/\.(avi|ts|m2ts)$/i.test(m.Name)?act('vlc','Открыть в VLC','primary'):act('internal',ic('play')+'ISKRA','primary')+act('vlc','VLC')+act('room',ic('people')+'Смотреть вместе','joinBtn')):
 m.State==='choose'?act('episodes','Выбрать серии','primary'):
 ['paused','error'].includes(m.State)?act('resume',m.State==='paused'?'Продолжить':'Повторить','primary')+(m.State==='error'&&!m.Done?act('pick','Выбрать источник'):''):act('pause','Пауза')+(m.State==='queued'?act('first','В начало'):'')}
 ${m.Kind!=='tv'&&m.Hash&&['active','buffer','metadata','paused','error'].includes(m.State)&&itemFor(m.Key)?.ID===m.ID&&(m.State!=='error'||m.Done)?act('switch','Сменить раздачу'):''}
 ${['ready','paused','error','queued','choose'].includes(m.State)?act('remove',m.State==='ready'?'Удалить':'Убрать','danger'):''}</div>`;
}
function liveDialog(m){
 if(m.State==='choose')return episodePicker(m);
 showDownloadDialog(m.Title,`<div data-id="${m.ID}" class="dlLive">${m.State==='ready'?ic('check'):wheel(m)}<div class="dlMeter">${meter(m)}</div></div>${buttons(m)}${M.locationOf(m)?'<button class="trackButton" data-go="trackOptions" data-id="'+m.ID+'">Аудио и субтитры</button>':''}<p>${m.State==='ready'?'Сохранено на компьютере. Можно пригласить друга по ссылке.':joinAfter===m.Key?'Когда загрузка завершится, откроется экран приглашения. Если закрыть это окно, фильм останется в очереди.':'Можно закрыть окно. Загрузка продолжится, пока приложение открыто.'}</p><button class="inline" data-go="${m.State==='ready'?'jumpDownloads':'jumpQueue'}">${m.State==='ready'?'Все скачанные фильмы':'Открыть очередь'}${ic('right')}</button>`);
}
let lastNetworkCheck=0,networkText=''
async function networkHealth(force=false){
 const el=$('.networkLine',main)
 if(!el||page!=='queue'||root.hidden||serverOff())return
 const now=Date.now()
 if(!force&&now-lastNetworkCheck<8000){if(networkText)el.textContent=networkText;return}
 lastNetworkCheck=now
 try{
  const cfg=await tsAPI('/settings',{action:'get'})
  serverLimit=+cfg.DownloadRateLimit||0
  networkText=['Server на связи',+cfg.DownloadRateLimit>0?'лимит '+cfg.DownloadRateLimit+' КБ/с':'без лимита скорости',cfg.ConnectionsLimit?'до '+cfg.ConnectionsLimit+' соединений':'',cfg.DisableUPNP?'UPnP выключен':'UPnP включён'].filter(Boolean).join(' · ')
 }catch{networkText='Server не отвечает. Проверьте подключение через F10.'}
 const line=$('.networkLine',main);if(line)line.textContent=networkText
}
setInterval(()=>networkHealth(),8500)
const M=window.IskraMedia
const mediaFilter={audio:'',sub:''}
function trackText(info,kind){
 return (info?.[kind]||[]).map((t,i)=>M.label(t,i).full+' '+t.Tags.Language+' '+(t.forced?'forced':'')).join(' ').toLowerCase()
}
function mediaMatches(text,term){
 return term.trim().toLowerCase().split(/\s+/).every(w=>text.includes(w))
}
function trackSummary(m){
 const k=M.fileKey(m),{info}=M.read(k)
 if(!info)return 'Аудио и субтитры'
 const pref=M.preference(k,info)
 const current=(kind,base)=>pref[kind]>=0?M.label(info[kind][pref[kind]],pref[kind]).main:base+' · '+info[kind].length
 return current('audio','Аудио')+'   /   '+current('sub','Субтитры')
}
function updateMediaRows(){
 if(!['downloads','queue'].includes(page))return
 let hits=0,checked=0,total=0
 for(const el of $$('.dlRows [data-job]',main)){
  const m=library.Items.find(x=>x.ID===el.dataset.job)
  if(!m)continue
  const info=M.read(M.fileKey(m)).info
  const button=$('.trackButton',el)
  if(button)button.textContent=trackSummary(m)
  total++;if(info)checked++
  el.hidden=page==='downloads'&&!['audio','sub'].every(k=>mediaMatches(trackText(info,k),mediaFilter[k]))
  if(!el.hidden)hits++
 }
 const hint=$('.indexHint',main)
 if(hint)hint.textContent=(hits?'Найдено · '+hits:'Совпадений нет')+'   /   Проверено файлов · '+checked+' из '+total
}
const indexed=new Set()
let scanActive=false
async function scanLibrary(){
 if(scanActive||!window.iskraAudioBase)return
 scanActive=true
 try{
  for(const m of library.Items.filter(x=>x.State==='ready')){
   const url=M.localURL(m),k=M.fileKey(m)
   if(!url||M.read(k).info?.local||indexed.has(m.ID))continue
   indexed.add(m.ID)
   try{await M.load(k,url)}catch{}
   updateMediaRows()
   await new Promise(r=>setTimeout(r,280))
  }
 }finally{scanActive=false}
}
async function languageDialog(m){
 const src=M.locationOf(m),key=M.fileKey(m)
 const box=showDownloadDialog(m.Title,'<p>Аудио и субтитры</p><div class="fileLanguages">Проверяем файл…</div>')
 const area=$('.fileLanguages',box)
 if(m.State==='ready'&&m.NextIndex>0){
  box.insertAdjacentHTML('beforeend','<label class="smartNext"><input class="smartEpisode" type="checkbox"> При просмотре скачать '+esc(m.NextLabel)+'</label>')
  const toggle=$('.smartEpisode',box)
  toggle.checked=!!m.Smart
  toggle.onchange=()=>openExternal({Cmd:'smart',ID:m.ID})
 }
 async function read(force){
  area.textContent='Проверяем файл…'
  try{
   const info=await M.load(key,src,force)
   if(!box.isConnected)return
   M.chooser(area,key,info,{save:m.State!=='ready',onchange:updateMediaRows})
   updateMediaRows()
  }catch(e){
   area.textContent=e.message
   const retry=document.createElement('button');retry.className='secondary';retry.textContent='Проверить снова'
   retry.onclick=()=>read(true);area.append(retry)
  }
 }
 await read(false)
}
function mediaOptions(){
 return '<div class="indexFilter"><label>Аудио<input type="search" name="audio" placeholder="Язык, студия или кодек" value="'+esc(mediaFilter.audio)+'"></label><label>Субтитры<input type="search" name="sub" placeholder="Язык, Forced или SDH" value="'+esc(mediaFilter.sub)+'"></label><span class="indexHint" role="status"></span></div>'
}
function bindMedia(){
 for(const field of $$('.indexFilter input',main))field.oninput=()=>{mediaFilter[field.name]=field.value;updateMediaRows()}
 updateMediaRows();scanLibrary()
}
function downloadPage(){
 const done=page==='downloads',groupNames=[...new Set(library.Items.flatMap(m=>m.Groups||[]))];
 if(!groupNames.includes(groupFilter))groupFilter='';
 const selected=library.Items.filter(m=>!groupFilter||m.Groups?.includes(groupFilter));
 const rows=selected.filter(m=>(m.State==='ready')===done);
 if(done&&groupFilter)rows.sort((a,b)=>(a.Order?.[groupFilter]||0)-(b.Order?.[groupFilter]||0));
 const groupReady=groupFilter&&selected.some(m=>m.State==='ready');
 const head=heading((done?'Скачано':'В очереди')+' · '+rows.length,`${done?'<button data-go="together" class="secondary">'+ic('people')+'Смотреть файл с ПК вместе</button>':''}<button data-go="folder" class="secondary">${ic('gear')}Папка загрузок</button>`);
 main.innerHTML=body(mediaTabs()+head+`<p class="folderText">${esc(library.Folder||'При первой загрузке выберите папку на компьютере')}</p>
 ${!done?serverOff()?'<div class="networkTest"><div class="networkLine" role="status">Очередь ждёт подключения к Server</div><button class="primary" data-go="openServer">Подключить сервер</button></div>':'<div class="networkTest"><div class="networkLine" role="status">Проверяем Server…</div><button class="secondary" data-go="measure" title="32 МБ от выбранного Server в папку загрузки. Тестовый файл удалится автоматически.">Проверить скорость</button></div><div class="localResult" role="status"></div>':''}<div class="dlGroups">${groupNames.length?`<select name="group"><option value="">Все плейлисты</option>${groupNames.map(g=>`<option ${groupFilter===g?'selected':''}>${esc(g)}</option>`)}</select>`:''}
 ${groupReady?`<button data-go="groupRoom" class="joinBtn">${ic('people')}Смотреть плейлист вместе</button>`:''}</div>`+
 (done&&rows.length?mediaOptions():'')+(rows.length?`<div class="dlRows">${rows.map(m=>`<article data-job="${m.ID}" data-key="${esc(m.Key)}">
 <button class="dlCover" data-go="open" aria-label="Открыть карточку «${esc(m.Title)}»">${m.Poster?`<img alt="" src="${img(m.Poster,'w185')}">`:ic('play')}${m.State!=='ready'?wheel(m):''}</button>
 <div class="dlInfo"><button class="jobTitle" data-go="open">${esc(m.Title)}</button><small>${esc([m.Year&&!m.Label?.includes(m.Year)?m.Year:'',m.Label,...(m.Groups||[])].filter(Boolean).join(' · '))}</small>${M.locationOf(m)?`<button data-go="trackOptions" class="trackButton" data-id="${m.ID}">${esc(trackSummary(m))}</button>`:''}<div class="dlMeter">${meter(m)}</div></div>${buttons(m)}</article>`).join('')}</div>`:empty(done?'Здесь появятся скачанные фильмы':'В очереди пока ничего нет','Откройте карточку фильма или целую подборку.')))
 if(done)bindMedia();else if(!serverOff()){networkHealth();showMeasurement();refreshStats()}
}
let sourceRows=[],sourceCard=null,togetherMode=false,replacing=null;
async function tsAPI(path,body){
 const base=window.iskraEndpoint
 if(!base){
  const remote=remoteServer()
  if(remote&&path==='/torrents'){
   if(body?.action==='get')return remote.run({task:'get',hash:body.hash})
   if(body?.action==='add')return remote.run({task:'add',hash:hashOf({Magnet:body.link})})
  }
  throw Error('Подключите Server в настройках')
 }
 let res
 try{
  res=await fetch(base+path,{credentials:'omit',redirect:'error',method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(14000)})
 }catch{throw Error('Нет ответа от Server. Проверьте адрес и подключение к сети.')}
 if(res.status===401||res.status===403)throw Error('Server требует авторизацию. Подключение с паролем пока не поддерживается.')
 if(!res.ok)throw Error('Проверьте соединение с Server.')
 try{return await res.json()}catch{throw Error('Server вернул неожиданный ответ. Проверьте адрес и порт.')}
}
function hashOf(e){return (e.Magnet||e.Link||'').match(/btih:([0-9a-f]{40})/i)?.[1]?.toLowerCase()||(/^[a-f0-9]{40}$/i.test(e.Hash)?e.Hash.toLowerCase():'')}
const peerStat=(v)=>v!=null&&v!==''&&Number.isFinite(+v)?(+v).toLocaleString('ru'):'—';
let vlcReady
function installVlc(invalid=false){
 showDownloadDialog(invalid?'Проверь выбранный файл':'VLC не найден','<p>'+(invalid?'Выберите установленный VLC media player.':'Если VLC установлен, выберите его в папке приложения. ISKRA запомнит путь.')+'</p><div class="dlBtns"><button class="primary" data-go="chooseVlc">Выбрать VLC</button><button class="secondary" data-go="vlcSite">Сайт VideoLAN</button></div>')
}
function openExternal(request){
 if(!window.chrome?.webview)return tell('Откройте настольную версию ISKRA')
 if(window.iskraCross)return native('selection:'+JSON.stringify(request))
 const ticket=crypto.randomUUID()
 queueTickets.set(ticket,'lib:'+JSON.stringify(request))
 window.open(location.origin+'/queue/'+ticket,'_blank')
 setTimeout(()=>{if(queueTickets.delete(ticket))tell('Не удалось передать команду. Повтори нажатие.')},6000)
}
function savedPlayer(m,force=false){
 if(m.Kind==='tv'){state.lastEpisode??={};state.lastEpisode[m.Key]=m.ID;save()}
 if(!force&&state.player!=='vlc'&&!/\.(avi|ts|m2ts)$/i.test(m.Name))return lib('play',{ID:m.ID})
 openExternal({Cmd:'vlc',ID:m.ID})
}
function playerSetting(){
 return preferenceRow('playerOptions','play','Плеер',state.player==='vlc'?'VLC':'ISKRA','choosePlayer')
}
function playerOptions(){
 preferencePicker('Плеер','playerSetting',[
  ['iskra','ISKRA','Встроенный плеер.'],
  ['vlc','VLC','Совместный просмотр откроется в ISKRA.']
 ],state.player||'iskra','<button class="inline prefPath" data-go="chooseVlc">'+(vlcReady?'Изменить путь к VLC':'Найти VLC на компьютере')+'</button>')
}
// A ticket is created by a real click. Only the index in that release can be filled in later.
let pendingStream=null
window.iskraStreamIndex=ticket=>{
 const p=pendingStream
 if(!p||p.ticket!==ticket||!p.alive())return -1
 if(!p.index)return 0
 pendingStream=null
 return p.index
}
const publicAnnouncements=new Set(['tracker.opentrackr.org','tracker.torrent.eu.org','open.stealth.si','tracker.openbittorrent.com','tracker.dler.org','tracker.moeking.me','tracker.tiny-vps.com','tracker.internetwarriors.net','opentor.org','explodie.org','tracker.bittor.pw','tracker2.itzmx.com','tracker.torrust-demo.com','tracker.cyberia.is','tracker-udp.gbitt.info'])
function allowedTracker(t){
 try{
  const u=new URL(t)
  return t.length<=170&&publicAnnouncements.has(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&['http:','https:','udp:'].includes(u.protocol)&&/^\/announce\/?$/.test(u.pathname)
 }catch{return false}
}
function releaseLink(r){
 const hash=hashOf(r)
 const link=[r.Magnet,r.MagnetUri,r.Link].find(s=>/^magnet:\?/i.test(s)&&hashOf({Magnet:s})===hash)
 if(!link)return 'magnet:?xt=urn:btih:'+hash
 const params=new URLSearchParams(link.split('?')[1])
 return 'magnet:?xt=urn:btih:'+hash+params.getAll('tr').filter(allowedTracker).slice(0,16).map(t=>'&tr='+encodeURIComponent(t)).join('')
}
function playbackMeta(card,name=''){
 if(card?.media_type!=='tv')return L.Timeline.link(card)
 const season=String(name).match(/(?:^|[^a-z0-9])(?:s|season[ ._-]*|сезон[ ._-]*)(\d{1,3})/i)
 const pair=String(name).match(/(?:^|[^a-z0-9])(?:s(\d{1,3})[ ._-]*e|(\d{1,3})x)(\d{1,4})(?!\d)/i)
 const episode=String(name).match(/(?:^|[^a-z0-9])(?:e|ep[ ._-]*|episode[ ._-]*|серия[ ._-]*)(\d{1,4})(?!\d)/i)
 if(pair)return L.Timeline.link(card,+(pair[1]||pair[2]),+pair[3])
 if(episode)return L.Timeline.link(card,season?+season[1]:1,+episode[1])
 // Avoid assigning the progress of an unidentified episode to another one.
 return null
}
function videoURL(hash,file,label){
 const remote=remoteServer()
 if(remote)return remote.url(hash,file)
 return window.iskraEndpoint+'/stream/'+encodeURIComponent(label)+'?link='+hash+'&index='+file.id+'&play'
}
function watchStream(c,hash,file,voiceIndex,files){
 rememberPlayback(c)
 const series=c.media_type==='tv'
 function entry(f){
  const label=f.path.split(/[\\/]/).pop()
  return {title:title(c)+(series?' · '+label:''),card:c,voiceIndex:+f.id===+file.id?voiceIndex:-1,iskraKey:M.torrentKey(hash,f.id),
   timeline:L.Timeline.view(L.Utils.hash('iskra-stream-'+hash+'-'+f.id),playbackMeta(c,f.path)),
   url:videoURL(hash,f,label)}
 }
 const media=entry(file)
 if(series&&files?.length>1)media.playlist=files.map(entry)
 dialog.close();root.hidden=true
 L.Player.play(media)
 L.Player.callback(()=>{L.Controller.toggle('content');showHome()})
}
function rememberPlayback(c){
 if(state.dismissed)delete state.dismissed[id(c)]
 history=unique([c,...history]).slice(0,100);state.history=history.map(compact);save()
}
async function sourceDetails(el,play){
 const unit=el.closest('.sourceUnit'),box=unit.closest('.dlDialog'),i=+el.dataset.i
 const row=sourceRows[i],hash=hashOf(row),c=sourceCard,stream=!!$('.sourcePlayer',box)
 if(!hash||!c)return
 const toggle=$('[data-go="inspect"]',unit),button=$('.sourceMain',unit)
 const vlc=stream&&$('.sourcePlayer select',box).value==='vlc'
 if(play&&vlc&&vlcReady===false)return installVlc()
 function collapse(u){
  const extra=$('.sourceExtra',u)
  if(!extra)return
  extra.remove()
  $('[data-go="inspect"]',u).setAttribute('aria-expanded','false')
  $('.sourceMain',u).disabled=false
 }
 box.cancelLaunch?.()
 const prev=$('.sourceExtra',box)
 const launch=(f,permit,files)=>{
  if(vlc){
   rememberPlayback(c)
   if(permit)permit.index=+f.id
   else openExternal({Cmd:'vlcStream',Hash:hash,Index:+f.id})
  }else watchStream(c,hash,f,Number($('.chooseVoice',unit)?.value??-1),files||$('.sourceExtra',unit)?.episodes)
 }
 if(prev&&unit.contains(prev)){
  if(!play){collapse(unit);return}
  if(prev.file)return launch(prev.file())
 }
 if(prev)collapse(prev.closest('.sourceUnit'))
 const panel=document.createElement(play?'span':'div')
 panel.className=play?'launchStatus':'sourceExtra';panel.setAttribute('role','status')
 if(play){
  $('.sourceMain>span:last-child',unit).append(panel)
  box.cancelLaunch=()=>{
   panel.remove()
   button.disabled=false
   box.cancelLaunch=null
  }
 }else{
  unit.append(panel);toggle.setAttribute('aria-expanded','true')
 }
 panel.textContent='Подключаемся к раздаче…'
 button.disabled=true
 const alive=()=>panel.isConnected&&dialog.open&&!unit.hidden&&sourceCard===c
 let permit
 if(play&&vlc){
  permit=pendingStream={ticket:crypto.randomUUID(),alive,index:0}
  openExternal({Cmd:'vlcStream',Hash:hash,Index:0,Wait:permit.ticket})
 }
 try{
  let d=await tsAPI('/torrents',{action:'add',link:releaseLink(row),save_to_db:false,title:title(c)})
  for(let pass=0;pass<24&&!d?.file_stats?.length&&alive();pass++){
   panel.textContent='Получаем список файлов · '+(pass+1)+' с'
   await new Promise(done=>setTimeout(done,1000));if(!alive())return
   d=await tsAPI('/torrents',{action:'get',hash})
  }
  if(!alive())return
  const files=(d?.file_stats||[]).filter(f=>/^[1-9]\d*$/.test(f.id)&&/\.(mkv|avi|mp4|m4v|mov|webm|ts|m2ts)$/i.test(f.path)&&!/(^|[\\/])sample[\\/]/i.test(f.path))
  files.sort((a,b)=>a.path.localeCompare(b.path,'ru',{numeric:true}))
  const file=c.media_type==='tv'?files[0]:[...files].sort((a,b)=>+b.length-a.length)[0]
  if(!file)throw Error()
  if(play){
   panel.textContent=vlc?'Открываем в VLC…':'Запускаем видео…'
   launch(file,permit,files)
   return
  }
  if(permit&&permit===pendingStream)pendingStream=null
  panel.episodes=files
  panel.innerHTML='<div class="fileOptions"></div><div class="trackReadout"></div>'
  const opts=$('.fileOptions',panel),out=$('.trackReadout',panel)
  const sel=document.createElement('select')
  sel.className='fileIndex';sel.setAttribute('aria-label',c.media_type==='tv'?'Серия':'Видеофайл')
  for(const f of files)sel.add(new Option(f.path.split(/[\\/]/).pop(),f.id))
  sel.value=file.id
  panel.file=()=>files.find(f=>+f.id===+sel.value)
  if(files.length>1){
   const label=document.createElement('label')
   label.replaceChildren(c.media_type==='tv'?'Серия':'Файл',sel);opts.append(label)
   if(c.media_type==='tv'&&!stream)opts.insertAdjacentHTML('beforeend',autoNextOption)
   if(c.media_type==='tv'&&stream){
    const next=document.createElement('label')
    next.className='nextToggle';next.innerHTML='<input type="checkbox"> Следующая серия автоматически'
    const toggle=next.querySelector('input')
    toggle.checked=!!L.Storage.field('playlist_next')
    toggle.onchange=()=>L.Storage.set('playlist_next',toggle.checked)
    opts.append(next)
   }
  }
  let rev=0
  async function probe(){
   const request=++rev,external=stream&&$('.sourcePlayer select',box).value==='vlc'
   const next=$('.nextToggle',panel);if(next)next.hidden=external
   if(remoteServer()||pocket&&!window.iskraAudioBase)return
   out.textContent='Проверяем звук…'
   try{
    const key=M.torrentKey(hash,sel.value),src=M.torrentURL(hash,sel.value,panel.file().path)
    const info=await M.load(key,src)
    if(!panel.isConnected||!dialog.open||rev!==request)return
    unit.dataset.mediaKey=key
    M.chooser(out,key,info,{external,save:!stream})
    box.refreshStudios?.()
   }catch(e){
    if(panel.isConnected&&dialog.open&&rev===request){
     out.textContent=e.message
     const retry=document.createElement('button');retry.textContent='Проверить снова';retry.onclick=probe;out.append(retry)
    }
   }
  }
  const launchButton=document.createElement('button')
  launchButton.className='primary applySource'
  launchButton.dataset.go=stream?'streamSource':'source'
  launchButton.dataset.i=String(i)
  launchButton.textContent=stream?'Смотреть':c.media_type==='tv'?'Скачать серию':'Скачать фильм'
  panel.append(launchButton)
  if(stream&&pocket){
   const offline=document.createElement('button')
   offline.className='secondary applySource';offline.textContent='Сохранить офлайн'
   const option=()=>{
    const f=panel.file()
    offline.hidden=!/\.(mp4|m4v|mov|webm)$/i.test(f.path)
   }
   offline.onclick=()=>{
    const f=panel.file(),name=f.path.split(/[\\/]/).pop()
    const url=videoURL(hash,f,name)
    pocket.fromServer(c,url,playbackMeta(c,f.path),name,Number(f.length)||0)
   }
   sel.addEventListener('change',option);panel.append(offline);option()
  }
  panel.probe=probe;sel.onchange=probe;probe()
  button.disabled=false
  unit.scrollIntoView({block:'nearest'})
 }catch(error){
  if(pendingStream===permit)pendingStream=null
  if(panel.isConnected&&dialog.open){button.disabled=false;panel.textContent=remoteServer()&&error.message?error.message:'Не удалось получить видео. Повтори попытку или выбери другую раздачу.'}
 }
}

function studioName(name){
 const labels={lostfilm:'LostFilm',newstudio:'NewStudio',alexfilm:'AlexFilm',hdrezka:'HDrezka','hdrezka studio':'HDrezka Studio',coldfilm:'ColdFilm',tvshows:'TVShows',ideafilm:'IdeaFilm',anidub:'AniDub',anistar:'AniStar',anilibria:'AniLibria',aniliberty:'AniLiberty',animevost:'AnimeVost',animaunt:'AniMaunt'}
 return labels[name]||name[0].toUpperCase()+name.slice(1)
}
function studioLabels(e){
 if(e.Voice)return [e.Voice]
 return [...new Set((String(e.Title||'')+' '+String(e.Voiceover||'')).match(/lostfilm|кубик в кубе|hdrezka(?: studio)?|newstudio|alexfilm|кравец|пифагор|мосфильм|невафильм|red head sound|le-production|студия банда|tvshows|coldfilm|jaskier|ideafilm|reanimedia|anilibria|aniliberty|анилибрия|анидаб|anidub|anistar|animaunt|animevost|animedia|dream cast|студийная банда|дубляжная|кураж-бамбей|лостфильм|лицензия нетфликс|flixsnip|baibako|amedia|amsound|аниcтар|фандаб студио/gi)||[])].map(s=>s.toLowerCase())
}
function titleVoice(row){
 return row.Actors?row.Voice+' · '+row.Actors:studioLabels(row).join(' · ')
}
function sourceUnit(e,i,stream){
 const text=titleVoice(e),tv=sourceCard.media_type==='tv'
 return '<div class="sourceUnit"><button class="sourceMain" data-go="'+(stream?'streamSource':'source')+'" data-i="'+i+'"><span class="sourceIcon">'+ic(stream?'play':'download')+'</span><span><b>'+esc(e.Title)+'</b>'+
  (text&&e.Actors?'<span class="voiceHint">'+esc(text)+'</span>':'')+
  '<small><strong>↑ Раздают '+peerStat(e.Seed)+'</strong> <span>↓ Качают '+peerStat(e.Peer)+'</span> '+(e.Downloaded!=null||e.Completed!=null?'<span>Скачали '+peerStat(e.Downloaded??e.Completed)+'</span>':'')+
  ' <span>'+(Number.isFinite(+e.Size)?bytes(+e.Size):esc(e.Size||''))+'</span> <span>'+esc(e.Tracker||'')+'</span></small></span></button>'+
  '<button class="soundToggle" data-i="'+i+'" data-go="inspect" aria-expanded="false">'+(pocket?(tv?'Серии и загрузка':'Файл и загрузка'):(tv?'Серии и озвучки':'Аудио и субтитры'))+ic('right')+'</button></div>'
}
function sourcesUI(stream=false){
 const c=sourceCard
 const box=showDownloadDialog(title(c),(stream?'<div class="sourcePlayer"><label>Открывать в <select aria-label="Плеер"><option value="iskra">ISKRA</option><option value="vlc">VLC</option></select></label><span>'+(c.media_type==='tv'?'Нажми на раздачу для запуска с первой серии':'Нажми на раздачу для просмотра')+'</span></div>':
  replacing?'<p>При выборе другой раздачи текущая встанет на паузу. Её можно продолжить позже. Новый файл скачается отдельно.</p>':
  '<button class="inline" data-go="folder">'+ic('gear')+esc(library.Folder)+'</button><p>'+(c.media_type==='tv'?'Выбери серию и озвучку справа. Для всего сезона нажми на раздачу.':'Выбери аудио и субтитры справа или нажми на раздачу для быстрой загрузки.')+'</p>')+
  '<div class="voiceBar"></div><div class="sourceRows torrentOptions"></div>'+(stream?streamFallback(c):''))
 const bar=$('.voiceBar',box),out=$('.torrentOptions',box)
 if(stream){
  const player=$('.sourcePlayer select',box)
  if(window.iskraPlatform)player.closest('label').hidden=true
  player.value=!window.iskraPlatform&&state.player==='vlc'?'vlc':'iskra'
  player.onchange=()=>{
   pendingStream=null;box.cancelLaunch?.()
   if(player.value==='vlc'&&vlcReady===false)return installVlc()
   const panel=$('.sourceExtra',out)
   if(panel?.probe)panel.probe()
   else if(panel)panel.closest('.sourceUnit').querySelector('.soundToggle').click()
  }
 }
 bar.innerHTML='<input type="search" placeholder="Озвучка, язык, субтитры или трекер" aria-label="Поиск студии"><select aria-label="Студии"></select>'
 const input=$('input',bar),sel=$('select',bar)
 function filter(){
  const term=(input?.value||'').toLowerCase().trim()
  let count=0
  for(const el of $$('.sourceUnit',out)){
   const row=sourceRows[+$('button',el).dataset.i]
   const tags=M.release(hashOf(row)).map(x=>trackText(x,'audio')+' '+trackText(x,'sub')).join(' ')
   el.hidden=!!(sel?.value&&!studioLabels(row).includes(sel.value)||term&&!mediaMatches([row.Title,row.Tracker,titleVoice(row),tags].join(' ').toLowerCase(),term))
   if(el.hidden&&$('.launchStatus',el)){box.cancelLaunch?.();pendingStream=null}
   if(!el.hidden)count++
  }
  $('.noSources',out).hidden=count>0
 }
 function show(){
  if(!box.isConnected||!dialog.open||sourceCard!==c)return
  if(sel){
   const prev=sel.value
   const studios=[...new Set(sourceRows.flatMap(studioLabels))].sort()
   sel.replaceChildren(new Option('Все студии',''),...studios.map(s=>new Option(studioName(s),s)))
   sel.value=prev;sel.hidden=!studios.length
   input.oninput=sel.onchange=filter
  }
  if(pocket)bar.hidden=sourceRows.length<2
  box.refreshStudios=filter
  const expanded=$('.sourceExtra,.launchStatus',out)?.closest('.sourceUnit')
  out.innerHTML=sourceRows.map((e,i)=>sourceUnit(e,i,stream)).join('')+'<p class="noSources">'+(sourceRows.length?'Нет совпадений среди найденных раздач.':'Нет доступных раздач. Попробуйте другой поиск.')+'</p>'
  if(expanded){const idx=$('.sourceMain',expanded).dataset.i;$('.sourceMain[data-i="'+idx+'"]',out)?.closest('.sourceUnit').replaceWith(expanded)}
  filter()
 }
 show()
 if(!remoteServer()&&isAnime(c)){
  animeMetadata(c).then(r=>{
   if(!box.isConnected||!dialog.open||sourceCard!==c)return
   const extra=animeSources(r)
   if(!extra.length)return
   for(const row of extra){
    if(hashOf(row)===replacing?.Hash?.toLowerCase())continue
    const i=sourceRows.findIndex(e=>hashOf(e)===hashOf(row))
    if(i<0)sourceRows.push(row)
    else Object.assign(sourceRows[i],{Voice:row.Voice,Actors:row.Actors})
   }
   show()
  })
 }
}
async function downloadChoice(c,together=true,force=false,stream=false,previous=null){
 if(stream&&!remoteServer()&&!serverOff()&&L.Storage.field('parser_torrent_type')!=='torrserver')return torrentBrowser(c);
 const existing=itemFor(id(c));
 if(existing&&!force&&c.media_type==='tv'){
  const episodes=library.Items.filter(m=>m.Key===id(c));
  showDownloadDialog(title(c),`<button class="primary" data-go="moreEpisodes" data-key="${id(c)}">Выбрать другие серии</button><div class="sourceRows">${episodes.map(m=>`<button data-go="episode" data-id="${m.ID}">${esc(m.Label||m.Name||m.Title)}<small>${steps[m.State]} · ${pct(m)}%</small></button>`).join('')}</div>`);return
 }
 if(existing&&!force){
  if(existing.State==='ready'&&together){if(/\.(avi|ts|m2ts)$/i.test(existing.Name))return tell('Для совместного просмотра выберите MP4, MKV или WebM');return lib('room',{ID:existing.ID})}
  if(existing.State!=='error'||existing.Done)return liveDialog(existing)
 }
 if(serverOff()){
  if(!window.iskraPlatform)return requireServer()
  const resume=()=>downloadChoice(c,together,force,stream,previous)
  return stream?connectForFilm(resume):portableServer(resume)
 }
 if(!stream&&!library.Folder)return folderThen(()=>downloadChoice(c,together,force,false,previous));
 sourceCard=c;togetherMode=together;replacing=previous;
 const gen=++sourceGeneration;
 const box=showDownloadDialog(title(c),'<div class="busy">Поиск доступных раздач…</div>'+(stream?streamFallback(c):''));
 try{
  const mode=L.Storage.field('torrserver_search_type');
  const paths=mode==='torznab'?['/torznab/search/']:mode==='both'?['/search/','/torznab/search/']:['/search/'];
  const remote=stream&&remoteServer()
  const search=async q=>{
   if(remote)return remote.run({task:'search',query:q,alternate:paths.includes('/torznab/search/')})
   const result=await Promise.allSettled(paths.map(path=>tsAPI(path+'?query='+encodeURIComponent(q))))
   if(result.every(r=>r.status==='rejected'))throw result[0].reason
   if(result.every(r=>!Array.isArray(r.value)))throw Error('На этом Server не настроен поиск. Проверьте источники.')
   return result.flatMap(r=>r.status==='fulfilled'&&Array.isArray(r.value)?r.value:[])
  }
  if(remote)await remote.ready()
  const settings=remote?{}:await tsAPI('/settings',{action:'get'});
  const series=c.media_type==='tv'||isAnime(c)
  if((series||previous)&&settings?.EnableTorznabSearch&&settings?.TorznabUrls?.length&&!paths.includes('/torznab/search/'))paths.push('/torznab/search/')
  let rows=await search(title(c));
  const original=c.original_title||c.original_name;
  if(!box.isConnected||!dialog.open)return;
  if(original&&original!==title(c)&&(previous||!rows.length||series&&!rows.some(x=>studioLabels(x).length))){
   const alt=await search(original)
   rows=rows.concat(alt)
  }
  if(gen!==sourceGeneration||!dialog.open||!box.isConnected)return;
  const score=r=>(year(c)&&r.Title?.includes(year(c))?100000:0)+(series&&studioLabels(r).length?2000:0)+(+r.Seed||0);
  sourceRows=[...new Map(rows.filter(e=>hashOf(e)&&hashOf(e)!==previous?.Hash?.toLowerCase()).map(e=>[hashOf(e),e])).values()].sort((a,b)=>score(b)-score(a)).slice(0,80);
  sourcesUI(stream)
 }catch(e){if(box.isConnected&&dialog.open)showDownloadDialog(title(c),`<p>${esc(e.message)}</p>${stream?streamFallback(c):''}`)}
}
window.saveTorrentResult=(movie,entry)=>{
 const c=remember(movie),hash=hashOf({Magnet:entry.MagnetUri,Link:entry.Link,Hash:entry.Hash});
 if(!c||!hash)return tell('Для этого источника недоступно сохранение');
 const existing=itemFor(id(c));
 if(existing&&existing.State!=='error'&&c.media_type!=='tv')return liveDialog(existing);
 replacing=null;sourceCard=c;sourceRows=[{...entry,Hash:hash}];togetherMode=false;chooseFiles(0)
};
const autoNextOption='<label class="smartNext" title="Сработает, если в этой раздаче есть одна серия со следующим номером"><input class="smartEpisode" type="checkbox"> Скачать следующую серию, когда начну смотреть эту</label>'
// Catalogue data stays in the main window. The room gets public titles and status for its queue only.
let roomPlan=null,pendingRoomList=null
function startListRoom(l,group=''){
 if(!l?.items?.length)return
 const entries=group?library.Items.filter(m=>m.Groups?.includes(group)).sort((a,b)=>(a.Order?.[group]||0)-(b.Order?.[group]||0)).map(m=>({card:catalog.get(m.Key),job:m.ID})):
  many(l.items).map(card=>({card}))
 const rows=entries.filter(x=>x.card).map(({card,job})=>({...roomTitle(card),job}))
 const first=rows.find(x=>roomJob(x)?.State==='ready'&&supportedRoom(roomJob(x)))
 if(!first){
  const c=l.items[0];pendingRoomList=l
  return showDownloadDialog(l.name,'<p>Для старта нужен фильм на диске.</p><div class="sourceRows listOptions">'+
   '<button data-go="firstInRoom" data-key="'+id(c)+'">'+ic('download')+'Скачать «'+esc(title(c))+'» и начать просмотр</button>'+
   (rows.length>1?'<button data-go="downloadRoomList">'+ic('download')+'Скачать весь плейлист</button>':'')+'</div>')
 }
 const file=roomJob(first)
 roomPlan={first:file.ID,name:l.name,rows}
 lib('room',{ID:file.ID})
}
const supportedRoom=m=>/\.(mp4|mov|m4v|mkv|webm)$/i.test(m?.Name||'')
const roomTitle=c=>({key:id(c),title:title(c).slice(0,150),year:year(c)})
const roomJob=x=>x.job?library.Items.find(m=>m.ID===x.job):library.Items.find(m=>m.Key===x.key&&m.State==='ready'&&supportedRoom(m))||itemFor(x.key)
const roomKeys=new Set()
window.iskraRoomSelection=key=>{
 const c=catalog.get(key)
 if(!roomKeys.has(key)||!c||serverOff())return null
 const job=roomJob({key})
 if(job)return ['paused','error'].includes(job.State)?{Cmd:'resume',ID:job.ID}:null
 return {Cmd:'add',Choose:!library.Folder,Rows:[choice(c)]}
}
window.iskraRoomCatalog=async data=>{
 const {action,ref}=data
 const reply=value=>native('roomResult:'+JSON.stringify({action,ref,...value}))
 if(action==='init'){
  const ids=data.ids||[],first=library.Items.find(m=>m.ID===ids[0])
  const plan=first&&roomPlan&&(first.ID===roomPlan.first||first.Key===roomPlan.startKey)?roomPlan:null
  roomPlan=null;pendingRoomList=null;roomKeys.clear()
  const rows=plan?plan.rows:ids.map(job=>{
   const m=library.Items.find(x=>x.ID===job)
   return m?{job,title:m.Title,key:m.Key,year:m.Year}:null
  }).filter(Boolean)
  rows.forEach(x=>roomKeys.add(x.key))
  return reply({name:plan?.name||'',rows})
 }
 if(action==='search'){
  const query=String(data.query||'').trim().slice(0,80)
  if(query.length<2)return
  const dataSet=await get('search/multi?include_adult=false&query='+encodeURIComponent(query)).catch(()=>null)
  const rows=many(dataSet?.results).filter(c=>c.media_type==='movie').slice(0,10).map(roomTitle)
  rows.forEach(x=>roomKeys.add(x.key))
  return reply({rows,failed:!dataSet})
 }
 if(action==='state'&&Array.isArray(data.rows)){
  const rows=data.rows.slice(0,100).map(x=>{
   if(!x||!roomKeys.has(x.key))return null
   const m=roomJob(x)
   if(!m||m.Key!==x.key)return {key:x.key,state:x.key.startsWith('tv_')?'choose':serverOff()?'offline':'new'}
   const state=m.State==='ready'&&!supportedRoom(m)?'format':m.State
   return {key:m.Key,state,job:m.ID,percent:pct(m),audio:state==='ready'?M.preference(M.fileKey(m)).audio:-1}
  })
  reply({rows})
 }
}
window.iskraRoomVoices=ids=>{
 const rows=new Map(library.Items.filter(m=>m.State==='ready').map(m=>[m.ID,m]))
 return ids.map(id=>rows.has(id)?M.preference(M.fileKey(rows.get(id))).audio:-1)
}
window.iskraEpisodeStarted=async(data,v,signal,show)=>{
 const m=library.Items.find(x=>x.ID===data.iskraID)
 if(m?.Kind!=='tv'||!M.localURL(m))return
 const other=library.Items.find(x=>x.State==='ready'&&x.Key===m.Key&&m.Hash===x.Hash&&x.Index!==m.Index)
 if(!other)return
 const k=M.fileKey(m),record=M.read(k)
 if(record.paired===other.ID&&record.segments)return show(record.segments)
 try{
  const response=await fetch(M.localURL(m)+'?iskra=segments',{signal})
  if(!response.ok)return
  const {paired,segments}=await response.json()
  if(signal.aborted||!Array.isArray(segments))return
  M.patch(k,{paired,segments});show(segments)
 }catch{}
}
function chooseFiles(i,index=0,smart=false){
 const c=sourceCard,r=sourceRows[i],hash=hashOf(r);
 if(!hash)return tell('Не найден идентификатор раздачи');
 pendingMovie=id(c);joinAfter=togetherMode?pendingMovie:'';
 const picked={...choice(c),Hash:hash,Index:index,Smart:smart&&c.media_type==='tv',Label:r.Title?.slice(0,200),Magnet:releaseLink(r)}
 if(replacing){
  const prev=replacing;replacing=null
  pendingMovie=''
  openExternal({Cmd:'switchSource',ID:prev.ID,Rows:[picked]})
  return
 }
 const existing=library.Items.find(x=>x.Key===pendingMovie&&x.Hash===hash&&x.State!=='error'&&(c.media_type!=='tv'||!x.Index));
 if(existing){pendingMovie='';liveDialog(existing);return}
 schedule([picked]);
 tell('Подключаемся к раздаче · можно закрыть окно')
}
function episodePicker(m){
 const files=[...m.Choices].sort((a,b)=>a.Path.localeCompare(b.Path,'ru',{numeric:true}));
 showDownloadDialog(m.Title,`<div data-id="${m.ID}" class="episodeSet"><p>Выберите серию. Если закрыть окно, список сохранится в очереди.</p>
 ${autoNextOption}<button class="primary" data-go="selectEpisode" data-val="all">Все серии · ${bytes(files.reduce((s,f)=>s+f.Length,0))}</button>
 <div class="sourceRows">${files.map(f=>`<button data-go="selectEpisode" data-val="${f.ID}">${esc(f.Path)}<small>${bytes(f.Length)}</small></button>`).join('')}</div></div>`)
}
const batchBtn=(name,n=0)=>`<button class="inline batch" data-go="batch" data-list="${+n}" data-name="${esc(name)}">${ic('download')}Скачать плейлист</button>`;
let pendingBatch=[],pendingMovie='';
async function batch(name,rows,listId){
 if(serverOff())return requireServer()
 if(!library.Folder)return folderThen(()=>batch(name,rows,listId));
 const box=showDownloadDialog(name,loading);
 try{
  if(listId){
   const first=await get('list/'+listId);rows=many(first.items);
   if(first.item_count>1500)throw Error('Плейлист содержит больше 1500 позиций');
   for(let p=2;rows.length<first.item_count&&p<=Math.ceil(first.item_count/20);p++){
    if(!box.isConnected||!dialog.open)return;
    const next=many((await get('list/'+listId+'?page='+p)).items);
    const prev=rows.length;rows=unique(rows.concat(next));if(prev===rows.length)break
   }
   if(rows.length<first.item_count)throw Error('Каталог вернул только часть плейлиста. Повторите загрузку списка позже.')
  }
  if(!box.isConnected||!dialog.open)return;
  pendingBatch=unique(rows).map(choice);
  showDownloadDialog(name,`<p>В очереди будет ${pendingBatch.length} позиций. Server подберёт раздачи по названию и году с приоритетом 1080p. Если совпадения нет или требуется выбрать серию, в очереди появится кнопка выбора источника.</p>
  <p>Проверьте свободное место. Загрузка идёт по одному фильму.</p>
  <button class="primary" data-go="acceptBatch" data-val="${esc(name)}">${ic('download')}Скачать плейлист</button>`)
 }catch(e){if(box.isConnected&&dialog.open)showDownloadDialog(name,`<p>${esc(e.message)}</p>`)}
}
function libraryAction(a,el,c,i,val){
 if(a==='movieTogether'||a==='movieSave')downloadChoice(c,a==='movieTogether');
 if(a==='episode')liveDialog(library.Items.find(x=>x.ID===el.dataset.id));
 if(a==='moreEpisodes')downloadChoice(c,false,true);
 if(a==='folder')lib('folder');
 if(a==='libTab')go(val);
 if(a==='sources')sourcesUI();
 if(a==='source')chooseFiles(+i,+el.closest('.sourceUnit')?.querySelector('.fileIndex')?.value||0,!!el.closest('.sourceUnit')?.querySelector('.smartEpisode:checked'));
 if(a==='selectEpisode'){
  const m=library.Items.find(x=>x.ID===el.closest('.episodeSet')?.dataset.id);
  if(!m?.Choices)return;
  const rows=m.Choices.filter(f=>val==='all'||+val===f.ID).sort((a,b)=>a.Path.localeCompare(b.Path,'ru',{numeric:true})).map(f=>({Index:f.ID}));
  if(rows.length===1)rows[0].Smart=!!$('.episodeSet .smartEpisode:checked',dialog)
  if(rows.length>1){pendingGroup=m.Title+' · Серии';joinAfter=''}else pendingMovie=m.Key;
  schedule(rows,rows.length>1?pendingGroup:'',m.ID)
 }
 if(a==='job'){
  if(serverOff()&&['resume','switch','pick','first','episodes'].includes(val))return requireServer();
  joinAfter='';
  const m=library.Items.find(m=>m.ID===el.dataset.id);if(!m)return;
  if(val==='episodes')episodePicker(m);
  else if(val==='switch')downloadChoice(catalog.get(m.Key),false,true,false,m);
  else if(val==='pick')downloadChoice(catalog.get(m.Key),false,true);
  else if(val==='play'||val==='vlc')savedPlayer(m,val==='vlc');else if(val==='internal')lib('play',{ID:m.ID});else lib(val,{ID:m.ID})
 }
 if(a==='groupRoom'&&groupFilter)startListRoom({name:groupFilter,items:library.Items},groupFilter);
 if(a==='acceptBatch'){pendingGroup=val;schedule(pendingBatch,val)}
 if(a==='batch'){
  const section=el.closest('.rail,.matches,.content');
  const rows=$$(section.matches('.content')?':scope > .tiles .tile':'.tile',section).map(x=>catalog.get(x.dataset.key)).filter(Boolean);
  batch(el.dataset.name||$('h1,h2',section)?.textContent||'Плейлист',rows,+el.dataset.list)
 }
}
function onLibrary({data:msg}){
 if(msg?.roomQuery){
  try{window.iskraRoomCatalog(JSON.parse(msg.roomQuery)).catch(()=>{})}catch{}
  return
 }
 if(!msg?.library)return;
 const {library:evt,data}=msg;
 if(evt==='server'){
  const endpoint=typeof data==='string'?data:''
  const changed=window.iskraEndpoint!==endpoint
  window.iskraEndpoint=endpoint
  window.iskraServer=!!endpoint
  if(changed)tell(data?'Server подключён':'Server отключён. Очередь приостановлена.')
  lastNetworkCheck=0;networkText='';liveStats.clear();renderServerState()
  if(page==='queue'&&!views.length)downloadPage()
  return
 }
 if(evt==='measured'){
  clearTimeout(measureTimer)
  localCheck={...data,id:localCheck?.id};showMeasurement();return
 }
 if(evt==='club'){network.hostInfo(data);return}
 if(evt==='audioBase'){if(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]+\/voice\/$/.test(data))window.iskraAudioBase=data;queueMicrotask(scanLibrary);return}
 if(evt==='vlcInvalid'){installVlc(true);return}
 if(evt==='vlcChosen'){
  vlcReady=true;state.player='vlc';save()
  const chooser=$('.choosePlayer',main);if(chooser)chooser.outerHTML=playerSetting()
  tell('VLC выбран для просмотра на этом компьютере');return
 }
 if(evt==='vlcState'){
  const changed=vlcReady!==data
  vlcReady=data
  if(vlcReady===false&&state.player==='vlc'){state.player='iskra';save()}
  const chooser=$('.choosePlayer',main)
  if(changed&&chooser)chooser.outerHTML=playerSetting()
  return
 }
 if(evt==='vlcMissing'){vlcReady=false;installVlc();return}
 if(evt==='launched'){if(dialog.open&&$('.sourcePlayer',dialog))dialog.close();tell('Открывается в VLC · Звук → Аудиодорожка');return}
 if(evt==='state'){
  if(!data||!Array.isArray(data.Items))return;
  const old=library,previous=new Map(old.Items.map(x=>[x.ID,x]));
  library=data;queueMicrotask(scanLibrary);
  for(const m of library.Items){
   if(!catalog.has(m.Key))remember({id:+m.Key.split('_')[1],title:m.Title,media_type:m.Kind,poster_path:m.Poster,original_title:m.Original,release_date:m.Year});
   const prev=previous.get(m.ID);
   if(m.State==='ready'&&prev&&prev.State!=='ready')tell('Скачано · '+m.Title);
  }
  if(data.Items.some(x=>x.Note==='Сохранено при смене раздачи'&&previous.get(x.ID)?.Note!==x.Note))tell('Раздача изменена · прошлый файл на паузе')
  else if(data.Items.length>old.Items.length&&old.Folder)tell('Добавлено в очередь · '+(data.Items.length-old.Items.length));
  if(joinAfter){
   const ready=library.Items.find(x=>x.Key===joinAfter&&x.State==='ready'&&x.ID===$('.dlLive',dialog)?.dataset.id);
   if(ready&&dialog.open){joinAfter='';dialog.close();if(/\.(avi|ts|m2ts)$/i.test(ready.Name))tell('Для совместного просмотра выберите MP4, MKV или WebM');else lib('room',{ID:ready.ID})}
  }
  if(pendingGroup&&library.Items.some(m=>m.Groups?.includes(pendingGroup))){
   groupFilter=pendingGroup;pendingGroup='';
   if(!root.hidden)go(library.Items.filter(m=>m.Groups?.includes(groupFilter)).every(m=>m.State==='ready')?'downloads':'queue')
  }
  refreshQueue();
  if(page==='media'&&!views.length&&!root.hidden)mediaOverview()
  if(pendingMovie){const m=library.Items.find(x=>x.Key===pendingMovie&&(!old.Items.some(y=>y.ID===x.ID)||x.State==='queued'));if(m){pendingMovie='';if(!dialog.open)liveDialog(m)}}
 }
 if(evt==='chosen'){library.Folder=data;const next=folderNext;folderNext=null;next?.()}
 if(evt==='cancelled'){folderNext=null;pendingMovie=joinAfter=pendingGroup=''}
 if(evt==='progress'){const x=library.Items.find(m=>m.ID===data.ID);if(x){const changed=x.State!==data.State;Object.assign(x,data);refreshQueue(changed?null:x)}}
 if(evt==='error'){tell(data);pendingMovie=joinAfter=pendingGroup='';folderNext=null}
 if(evt==='play'){
  const c=catalog.get(data.Key),back=!root.hidden;
  if(c)rememberPlayback(c)
  root.hidden=true;
  if(c&&current==='main')L.Favorite.add('history',c,100);
  const m=library.Items.find(x=>M.localURL(x)===data.URL)
  const timeline=L.Timeline.view(L.Utils.hash('saved-'+data.URL.split('/').pop()),c&&playbackMeta(c,[m?.Label,m?.Name,data.Title].join(' ')));
  if(m?.Kind==='tv'){state.lastEpisode??={};state.lastEpisode[m.Key]=m.ID;save()}
  L.Player.play({title:data.Title,url:data.URL,card:c,timeline,iskraLocal:data.URL,iskraKey:m?M.fileKey(m):'d:'+data.URL.split('/').pop().split('.')[0],iskraID:m?.ID});
  L.Player.callback(()=>{L.Controller.toggle('content');if(back)showHome()});
 }
}
if(window.chrome?.webview){window.chrome.webview.addEventListener('message',onLibrary);lib('status')}
const canHostRoom=!!window.chrome?.webview&&(!window.iskraPlatform||!!window.iskraCross)
let searchList=null,returnSearch=null
function destination(){
 return page==='search'&&searchList&&(searchList===laterList||state.playlists.includes(searchList))?searchList:null
}
function searchForList(i){
 const l=personalList(i);if(!l)return
 returnSearch={y:root.scrollTop,term:$('[name=playlistSearch]',main)?.value||'',query}
 searchList=l;query='';go('search')
}
function finishList(){
 const prev=returnSearch
 go('playlists')
 if(prev){
  const field=$('[name=playlistSearch]',main)
  if(field){field.value=prev.term;field.oninput?.()}
  root.scrollTop=prev.y
 }
}
function targetButton(c,compactButton=false){
 const l=destination()
 if(!l)return ''
 const included=l.items.some(x=>id(x)===id(c))
 const text=(included?'Уже в «':'Добавить в «')+l.name+'»'
 return '<button class="toTarget" data-go="targetFilm" title="'+esc(text)+'" aria-label="'+esc(text)+'" '+(included?'disabled':'')+'>'+ic(included?'check':'plus')+'<span>'+esc(compactButton?(included?'Добавлено':'Добавить'):text)+'</span></button>'
}
function targetFilm(c){
 const l=destination()
 if(!c||!l||l.items.some(x=>id(x)===id(c)))return
 if(l===laterList)state.later[id(c)]=compact(c);else l.items.push(compact(c))
 save()
 for(const el of $$('[data-key="'+id(c)+'"] .toTarget',root))el.outerHTML=targetButton(c,!!el.closest('.tile'))
 const counter=$('.listTotal',main);if(counter)counter.textContent=l.items.length
 tell('Добавлено в «'+l.name+'»')
}
const laterList={name:'На потом',get items(){return Object.values(state.later).reverse()}}
const personalList=i=>+i===-1?laterList:state.playlists[i]
function ownLists(){
 return [laterList,...state.playlists].map((l,index)=>{
  const n=index-1,rows=many(l.items)
  const controls='<span class="listSize">'+rows.length+'</span><div class="listTools">'+
   '<button class="listFind" data-go="listFind" data-i="'+n+'">'+ic('plus')+'Добавить фильм</button>'+
   (rows.length&&canHostRoom?'<button data-go="listRoom" data-i="'+n+'">'+ic('people')+'Смотреть вместе</button>':'')+
   (rows.length||n>=0?btn('listMenu','more','Действия с плейлистом «'+l.name+'»','data-i="'+n+'"'):'')+'</div>'
  return rows.length?rail(l.name,rows,controls):
   '<section class="emptyList rail"><div class="railTitle"><h2>'+esc(l.name)+'</h2>'+controls+'</div></section>'
 }).join('')
}
function listMenu(i){
 const l=personalList(i)
 if(!l)return
 const option=(action,icon,text)=>'<button data-go="'+action+'" data-i="'+i+'">'+ic(icon)+esc(text)+'</button>'
 showDownloadDialog(l.name,'<div class="sourceRows listOptions">'+
  (l.items.length?(canHostRoom?option('saveList','download','Скачать все на компьютер'):'')+option('shareList','people','Поделиться плейлистом'):'')+
  (i>=0?option('dropList','close','Удалить плейлист'):'')+'</div>')
}
function addTo(c){
 if(destination())return targetFilm(c)
 const rows=[laterList,...state.playlists].map((l,n)=>{
  const on=l.items.some(x=>id(x)===id(c))
  return '<button data-go="addTrack" data-i="'+(n-1)+'" aria-pressed="'+on+'">'+ic(on?'check':'plus')+esc(l.name)+'</button>'
 }).join('')
 showDownloadDialog('В плейлист','<div data-key="'+id(c)+'"><p>'+esc(title(c))+'</p><div class="sourceRows listOptions">'+rows+'</div><input class="clubField" placeholder="Название нового плейлиста" maxlength="65"><button data-go="makeList" class="primary">Создать и добавить</button></div>')
}
function most(values){
 const counts=new Map();
 values.filter(Boolean).forEach(v=>counts.set(v,(counts.get(v)||0)+1));
 return [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)).slice(0,3).join(' · ')||'Пока мало данных'
}

async function newsPage(limit=10){
 const list=Object.entries(state.shows),people=Object.entries(state.following);
 const now=new Date(),today=now.toISOString().slice(0,10);
 const dest=main;
 dest.innerHTML=body(heading('Подписки и премьеры',`<button class="secondary" data-go="tab" data-val="week">Расписание сериалов</button>`)+
 `<p>В карточке фильма откройте «Ещё → Подписки», чтобы следить за ним или за актёром.</p>
 <div class="presets">${people.map(([n,t])=>`<span>${esc(t)}${btn('followActor','close','Отписаться',`data-id="${+n}"`)}</span>`).join('')}</div>
 <div class="newsStack"></div>`);
 const stack=$('.newsStack',main);
 const blocks=[...list.map(([k,c])=>({k,c})),...people.map(([n,t])=>({n,t}))];
 for(const {k,c,n,t} of blocks.slice(0,limit)){
  const row=document.createElement('div');row.innerHTML=loading;stack.append(row);
  if(c){
   remember(c);
   get(c.media_type+'/'+c.id).then(d=>{
    const episode=d.next_episode_to_air||d.last_episode_to_air;
    const date=episode?.air_date||d.release_date||d.first_air_date;
    const label=episode?`Сезон ${episode.season_number} · Серия ${episode.episode_number}`:'Дата выхода';
    row.innerHTML=`<div class="newsItem" data-key="${k}"><button class="inline" data-go="open">${picture(c)}<b>${esc(title(c))}</b></button><span>${esc(label)} · ${date?esc(date.split('-').reverse().join('.')):'уточняется'}</span><button class="inline" data-go="stopShow" data-val="${k}">Отписаться</button></div>`
   }).catch(()=>row.innerHTML=`<p>${esc(title(c))} · дата пока недоступна <button class="inline" data-go="stopShow" data-val="${k}">Отписаться</button></p>`)
  }else{
   safe('discover/movie?with_cast='+Number(n)+'&sort_by=primary_release_date.desc&primary_release_date.lte='+today).then(films=>row.innerHTML=rail(t,films,batchBtn(t))||`<p>${esc(t)} · обновления недоступны</p>`)
  }
 }
 if(blocks.length>limit)stack.insertAdjacentHTML('beforeend',`<button class="secondary" data-go="moreFeed" data-i="${limit+10}">Показать ещё</button>`);
 const movies=document.createElement('div');movies.innerHTML=loading;stack.append(movies);
 const premiere=await safe('movie/upcoming');
 movies.innerHTML=rail('Скоро в кино',premiere)||failure()
}
function createNetwork(){
 const storeKey=key+'-network',baseKey=storeKey+'-base';
 let conn=load(storeKey),host=null,working=false,problem='',members=[],matches=null,count=1,shared=false,synced='',requestNo=0,connecting='',refresh=false;
 const active=()=>!!conn.Auth;
 const button=(act,label,arg='',style='secondary')=>`<button class="${style}" data-go="net" data-val="${act}" data-arg="${esc(arg)}">${label}</button>`;
 const check=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(v);
 function encode(data){
  let s='';for(let i=0;i<data.length;i+=32768)s+=String.fromCharCode(...data.subarray(i,i+32768));
  return btoa(s).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
 }
 const decode=t=>Uint8Array.from(atob(t.replaceAll('-','+').replaceAll('_','/')),ch=>ch.charCodeAt(0));
 const cryptKey=secret=>crypto.subtle.importKey('raw',decode(secret),'AES-GCM',false,['encrypt','decrypt']);
 async function seal(raw){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptKey(conn.Secret),new TextEncoder().encode(raw));
  return encode(iv)+'.'+encode(new Uint8Array(data))
 }
 async function unpack(secret,vault){
  const [iv,cipher]=vault.split('.');
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv)},await cryptKey(secret),decode(cipher));
  return JSON.parse(new TextDecoder().decode(data))
 }
 function endpoint(raw){
  const u=new URL(raw);
  if(u.origin!==raw||!(u.protocol==='https:'||u.protocol==='http:'&&u.hostname==='127.0.0.1'))throw Error('Проверьте адрес сервера');
  return u.origin
 }
 async function call(url,params){
  let r;
  try{r=await fetch(endpoint(url)+'/club',{method:'POST',body:JSON.stringify(params),redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9500)})}
  catch{throw Error('Сервер недоступен. Изменения остаются на устройстве.')}
  if(!r.ok)throw Object.assign(Error(({403:'Код истёк, использован или доступ отозван',409:'Данные изменились, повторите попытку',412:'Это другой сервер',413:'Слишком большой профиль или список',507:'Сервер не смог записать данные'})[r.status]||'Ошибка сервера · '+r.status),{status:r.status});
  return r.json()
 }
 const address=()=>conn.Host?host?.Local:conn.Url;
 const publicUrl=()=>conn.Host?host?.Address:conn.Url;
 const request=(Action,extra={})=>call(address(),{Action,Auth:conn.Auth,Server:conn.Server,...extra});
 function snapshot(){
  const fields={};
  for(const k of ['seen','skip','later','lists','shows','following','actors'])fields[k]=state[k];
  const roads=L.Storage.get(L.Timeline.filename(),{});
  fields.positions=Object.fromEntries(Object.entries(roads).filter(([h,t])=>/^-?\d+$/.test(h)&&typeof t==='object'&&t?.card&&/^[\w]{1,64}$/.test(t.card)));
  fields.playlists=Object.fromEntries(state.playlists.map(x=>['list:'+x.name,x]));
  fields.boards=state.boards;
  fields.prefs={primaryName:state.primaryName||'Основной',grades:grades(),muted:state.muted||{},chosen:!!me.chosen,filters:state.filters,hideSeen:!!state.hideSeen,name:me.name,avatar:me.avatar};
  fields.history=Object.fromEntries((state.history||[]).map(x=>[id(x),x]));
  return JSON.parse(JSON.stringify(fields))
 }
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const merge=(base,mine,theirs)=>window.IskraDevices.merge(base,mine,theirs,id);
 function apply(data){
  for(const k of ['seen','skip','later','lists','shows','following','actors'])state[k]=data[k]||{};
  state.boards=validBoards(data.boards);
  state.primaryName=typeof data.prefs.primaryName==='string'?data.prefs.primaryName.slice(0,42):'Основной'
  state.grades=data.prefs.grades;state.muted=data.prefs.muted||{};me.chosen=!!data.prefs.chosen;state.filters=data.prefs.filters||[];state.hideSeen=!!data.prefs.hideSeen;
  me.name=data.prefs.name||me.name;me.avatar=data.prefs.avatar||me.avatar;
  state.playlists=Object.values(data.playlists);state.history=Object.values(data.history).slice(0,100);
  saveProfiles();save();
  many(state.history);many(Object.values(state.later));many(Object.values(state.seen).map(v=>v.card));
  const file=L.Timeline.filename(),roads=L.Storage.get(file,{});
  for(const [h,t] of Object.entries(roads))if(t?.card&&/^-?\d+$/.test(h)&&!data.positions[h])delete roads[h];
  L.Storage.set(file,{...roads,...data.positions});L.Timeline.read(true);
  history=unique(many(state.history).concat(current==='main'?favorite('history'):[]));
  dirty=true;refresh=true
 }
 function receive(r){
  members=r.Members||[];count=r.Devices;shared=r.Published;
  $('.tools [data-go=profile]',root)?.classList.toggle('pendingFriend',members.some(x=>x.Relation==='incoming'))
 }
 async function poll(){
  if(!active()||!address())return;
  if(conn.Host&&host.Server!==conn.Server)throw Error('База сервера изменилась. Проверьте папку профиля.')
  for(let i=0;i<3;i++){
   const old=load(baseKey),base=old.ID===conn.ID?old.data||{}:{};
   const r=await request('poll',{Version:old.ID===conn.ID?old.rev:-1});
   receive(r);
   const remote=r.Vault?await unpack(conn.Secret,r.Vault):r.Version?base:{};
   const mine=snapshot(),combined=merge(base,mine,remote);
   let rev=r.Version;
   if(!same(remote,combined)){
    const vault=await seal(JSON.stringify(combined));
    try{
     const pushed=await request('push',{Vault:vault,Name:combined.prefs.name,Avatar:combined.prefs.avatar,Version:rev});
     rev=pushed.Version
    }catch(e){if(e.status===409)continue;throw e}
   }
   const latest=snapshot(),final=merge(mine,latest,combined);
   if(!same(latest,final))apply(final);
   if(old.rev!==rev||old.ID!==conn.ID)localStorage.setItem(baseKey,JSON.stringify({rev,data:combined,ID:conn.ID}));
   synced=new Date().toLocaleTimeString('ru');problem='';return
  }
  throw Error('Изменения на другом устройстве. Повторим синхронизацию.')
 }
 async function run(fn,manual=false){
  if(working){if(manual)tell('Идёт синхронизация. Повторите через несколько секунд.');return}
  working=true;
  try{await fn()}
  catch(e){
   problem=e.name==='QuotaExceededError'?'Недостаточно места для синхронизации':e.name==='OperationError'?'Не удалось открыть профиль. Проверьте код устройства.':e.message;
   if(manual)tell(problem)
  }finally{
   working=false;paint();
   if(refresh&&!root.hidden&&!dialog.open&&['later','seen','tiers','profile'].includes(page)){refresh=false;go(page,true)}
  }
 }
 async function join(url,server,code,secret,isHost){
  if(active()&&!secret)throw Error('Сначала отключите текущий профиль или создайте другой.');
  if(!check(code)||!check(server)||secret&&!check(secret))throw Error('Неверный код');
  const r=await call(url,{Server:server,Action:'join',Ticket:code,PublicID:me.uid,Name:me.name,Avatar:me.avatar});
  if(r.Server!==server||!check(r.Auth)||!r.ID||!!secret!==!!r.Vault)throw Error('Проверьте тип приглашения');
  const link={Host:isHost,Server:server,ID:r.ID,Auth:r.Auth,Url:isHost?'':url,Secret:secret||encode(crypto.getRandomValues(new Uint8Array(32)))};
  if(secret){
   const data=await unpack(secret,r.Vault);
   const p=crypto.randomUUID(),k=prefix+'-'+p;
   profiles[p]={name:data.prefs.name,avatar:data.prefs.avatar,uid:crypto.randomUUID().slice(0,8)};
   localStorage.setItem(k+'-network',JSON.stringify(link));
   localStorage.setItem(k+'-initial',JSON.stringify(data));
   saveProfiles();localStorage.setItem(prefix+'-current',p);location.reload();return
  }
  localStorage.setItem(storeKey,JSON.stringify(link));conn=link;receive(r);await poll()
 }
 function hostInfo(data){
  host=data;
  if(conn.Host&&host.Server===conn.Server&&!synced&&!working)run(poll);
  paint()
 }
 function offer(kind,code){
  const device=kind==='device';
  showDownloadDialog(device?'Подключить своё устройство':kind==='address'?'Новый адрес сервера':'Пригласить друга',
   `<p>${device?'Код даёт полный доступ к профилю. Вставьте его только на своём компьютере в разделе «Ввести код». Не отправляйте друзьям.':kind==='address'?'Уже подключённые участники могут вставить этот код после смены адреса.':'Друг вставляет этот код в своём профиле. После подключения вы получите заявку. Личные списки и файлы ему не передаются.'}</p>
   ${kind!=='address'?'<p>Одно использование · 15 минут</p>':''}<textarea class="clubField" readonly></textarea><button class="primary" data-go="copyClub">Скопировать код</button>`);
  $('textarea',dialog).value=code;$('textarea',dialog).select()
 }
 async function invite(kind,serial=requestNo){
  if(!publicUrl())throw Error('Сначала откройте сервер для друзей');
  const code=['LAMPA31',kind,publicUrl(),conn.Server];
  if(kind!=='address'){
   if(kind==='device')await poll();
   const r=await request('invite',{Kind:kind});code.push(r.Ticket);
   if(kind==='device')code.push(conn.Secret)
  }
  if(serial===requestNo)offer(kind,code.join('|'))
 }
 function cardRow(m){
  const action=(a,label)=>button(a,label,m.ID,'inline');
  return `<div class="personLine"><b>${esc(m.Avatar)} ${esc(m.Name)}</b>${copyField('ID',m.ID)}${
   m.Relation==='friend'?`<span class="${m.Online?'online':''}">${m.Online?'В сети':'Не в сети'}</span>${action('view','Список и вкусы')}${action('remove','Убрать')}`:
   m.Relation==='sent'?'Заявка отправлена '+action('remove','Отменить'):
   m.Relation==='incoming'?action('accept','Принять')+action('remove','Отклонить'):action('connect','Добавить в друзья')}</div>`
 }
 function markup(){
  const incoming=members.filter(m=>m.Relation==='incoming').length
  const value=connecting?'Готовим код…':problem?'Проверить связь':incoming?'Заявки · '+incoming:publicUrl()?'Доступ открыт':'Управление'
  const rows=(matches||members).map(cardRow).join('')||(matches?'<p>Совпадений нет</p>':'')
  return '<section class="network">'+preferenceRow('net','people','Друзья',value,'','friends')+
   (rows?'<div class="contacts">'+rows+(matches?button('reset','К друзьям','','inline'):'')+'</div>':'')+'</section>'
 }
 function friends(){
  const local=!active()||conn.Host,online=!!publicUrl(),linking=local&&host&&host.Status!=='off'
  const status=connecting?(host?.Status==='retry'?'Повторяем подключение…':'Готовим код…'):problem||(local?(online?'Доступ открыт до выхода из ISKRA':'Только на этом ПК'):'Группа друзей')
  const actions=connecting?'':button('invite','Пригласить друга')+button('enter','Ввести приглашение')+(active()?button('find','Найти по нику или ID'):button('device','Код для второго ПК'))
  const more=active()?button('manage','Настройки группы'):button('moreNet','Свой сервер группы')
  showDownloadDialog('Друзья','<div class="friendsMenu"><p class="netStatus">'+esc(status)+(active()&&synced?' · Синхронизация в '+synced:'')+'</p>'+
   '<div class="friendChoices">'+actions+(linking||connecting?button('stop',connecting?'Отменить':'Закрыть доступ'):'')+
   (connecting?'':more)+'</div>'+
   '</div>')
 }
 function paint(){
  if(page!=='profile'||root.hidden)return;
  const field=$('.identityId input',main);if(field)field.value=conn.ID||me.uid;
  if(dialog.open&&$('.friendsMenu',dialog)){
   const selected=document.activeElement?.closest('.friendsMenu button')?.dataset.val
   friends()
   if(selected)$$('.friendsMenu button',dialog).find(x=>x.dataset.val===selected)?.focus({preventScroll:true})
  }
  const block=$('.network',main);if(!block)return;
  const focus=document.activeElement,sel=block.contains(focus)?[focus.dataset.val,focus.dataset.arg]:null;
  block.outerHTML=markup();
  if(sel)$$('.network button',main).find(x=>x.dataset.val===sel[0]&&x.dataset.arg===sel[1])?.focus({preventScroll:true})
 }
 function manage(){
  showDownloadDialog('Настройки группы',`<p>Устройств в группе · ${count}. Друзьям видны имя, ID и статус.</p><div class="profiles">
   ${button('device','Код для второго ПК')}
  ${button('sync','Синхронизировать')}${button('publish',shared?'Обновить список для друзей':'Поделиться списком и оценками')}${shared?button('unpublish','Закрыть список'):''}
   ${conn.Host?button('address','Обновить адрес группы'):''}
  ${!conn.Host?button('enter','Обновить адрес по коду'):''}
  ${problem?button('detach','Отключить на этом ПК','','danger'):''}${button('revoke','Отключить другие устройства')}${button('leave','Отключить профиль','','danger')}</div>`)
 }
 function act(what,arg){
  if(what==='stop'){requestNo++;connecting='';lib('clubStop');paint();return}
  if(['invite','device','address'].includes(what)&&!publicUrl()&&arg!=='public'){
   const label=what==='invite'?'Создать приглашение':what==='address'?'Обновить адрес':'Получить код'
   return showDownloadDialog('Открыть доступ к группе?',`<p>До выхода из ISKRA соединение пройдёт через localhost.run. Сервис видит имена, общие списки и коды доступа.</p><div class="dlBtns">${button(what,label,'public','primary')}<button class="secondary" data-go="cancel">Отмена</button></div>`)
  }
  if((what==='invite'||what==='device'||what==='address')&&!publicUrl()){
   if(!window.chrome?.webview)return tell('Откройте «ISKRA»');
   if(working)return tell('Идёт синхронизация');
   const serial=++requestNo;
   connecting=what;problem='';paint();
   if(window.iskraCross)native('selection:'+JSON.stringify({Cmd:'clubStart'}))
   else window.open(location.origin+'/contacts/invite','_blank');
   lib('clubInfo');
   run(async()=>{
    try{
     for(let i=0;i<240;i++){
      if(serial!==requestNo)return;
      if(host?.Local&&!active())await join(host.Local,host.Server,host.Admin,'',true);
      if(publicUrl())return await invite(what==='invite'?'friend':what,serial);
      await new Promise(r=>setTimeout(r,200))
     }
     throw Error('Нет связи с localhost.run. Проверьте подключение и повторите.')
    }catch(e){if(serial===requestNo){lib('clubStop');throw e}}
    finally{connecting=''}
   },true);return
  }
  if(what==='friends')return friends();
  if(what==='manage')return manage();
  if(what==='reset'){matches=null;paint();return}
  if(what==='enter')return showDownloadDialog('Подключиться по коду',`<p>Вставьте приглашение друга, код своего второго устройства или новый адрес. Код устройства создаст отдельный профиль на этом компьютере.</p><textarea class="clubField" maxlength="2000" placeholder="LAMPA31|…"></textarea>${button('join','Подключиться','','primary')}`);
  if(what==='moreNet')return showDownloadDialog('Дополнительно',`<p>Если у вас уже есть собственный постоянный сервер друзей, здесь можно привязать его к профилю.</p>${button('custom','Подключить по HTTPS')}`);
  if(what==='custom')return showDownloadDialog('Постоянный сервер',`<p>Для своего сервера Lampa с постоянным HTTPS-адресом. Друзья подключаются по приглашению.</p><input class="clubField" placeholder="https://…"><input type="password" class="clubField" placeholder="Ключ владельца">${button('register','Подключить','','primary')}`);
  if(what==='find')return showDownloadDialog('Найти в своей группе',`<input class="clubField" maxlength="64" placeholder="Ник или ID">${button('search','Найти','','primary')}`);
  if(what==='publish')return showDownloadDialog('Открыть список друзьям?',`<p>Все подтверждённые друзья смогут получить копию списка «На потом» и оценок. Данные открытого списка будут доступны серверу. Публикацию можно снять.</p>${button('publishOK','Открыть список','','primary')}`);
  if(what==='detach')return showDownloadDialog('Забыть сервер на этом компьютере?',`<p>Профиль на сервере останется. Чтобы вернуть доступ, понадобится код с другого устройства. Локальные данные сохранятся.</p>${button('detachOK','Забыть сервер','','primary')}`);
  if(what==='leave'||what==='revoke')return showDownloadDialog(what==='leave'?'Отключить профиль?':'Отключить остальные устройства?',`<p>${what==='leave'?'Локальные списки сохранятся. Если это последнее устройство, сервер удалит профиль и связи с друзьями.':'На других компьютерах останутся их локальные данные.'}</p>${button(what+'OK','Подтвердить','','primary')}`);
  run(async()=>{
   if(what==='join'){
    const [v,kind,url,server,code,secret]=$('textarea',dialog).value.trim().split('|');
    if(v!=='LAMPA31'||!check(server)||!['friend','device','address'].includes(kind))throw Error('Неверный код');
    endpoint(url);
    const info=await call(url,{Action:'hello'});
    if(info.Server!==server)throw Error('Сервер сменил адрес. Запросите новый код.');
    if(kind==='address'){
     if(!active()||conn.Host||server!==conn.Server)throw Error('Код другого сервера');
     conn.Url=url;localStorage.setItem(storeKey,JSON.stringify(conn));await poll()
    }else{
     if(kind==='device'&&!check(secret)||kind==='friend'&&secret)throw Error('Неверный код');
     await join(url,server,code,secret,false)
    }
    return
   }
   if(what==='register'){
    const [owner,admin]=$$('input',dialog).map(x=>x.value.trim());
    const url=endpoint(owner.replace(/\/$/,'')),info=await call(url,{Action:'hello'});
    return join(url,info.Server,admin,'',false)
   }
   if(what==='invite'||what==='device'||what==='address')return invite(what==='invite'?'friend':what);
   if(what==='search'){matches=(await request('search',{Query:$('input',dialog).value.trim()})).Members;return}
   if(what==='connect'||what==='accept'||what==='remove'){await request(what,{Target:arg});matches=null}
   if(what==='revokeOK')await request('revoke');
   if(what==='view'){
    const r=await request('poll',{Target:arg,Version:load(baseKey).rev});
    const m=r.Members.find(x=>x.ID===arg);
    if(!m?.Share)return tell('Друг пока не открыл список');
    return importFriend(JSON.stringify({...m.Share,name:m.Name,uid:m.ID.slice(0,8),lampa:3}))
   }
   if(what==='publishOK'||what==='unpublish')await request('publish',{Share:what==='unpublish'?null:{list:'Список · '+me.name,items:Object.values(state.later).map(compact),seen:Object.entries(state.seen).map(([k,r])=>[k,r.tier])}});
   if(what==='leaveOK'||what==='detachOK'){
    if(what==='leaveOK')await request('forget');
    if(conn.Host)lib('clubStop');
    $('.tools [data-go=profile]',root)?.classList.remove('pendingFriend');
    localStorage.removeItem(storeKey);localStorage.removeItem(baseKey);conn={};matches=null;members=[];synced=problem='';return
   }
   await poll()
  },true)
 }
 // Directory interface
 if(localStorage.getItem(key+'-initial')){
  apply(load(key+'-initial'));localStorage.removeItem(key+'-initial')
 }
 if(window.chrome?.webview)lib('clubInfo');
 if(active()&&!conn.Host)setTimeout(()=>run(poll),200);
 setInterval(()=>{if(active())run(poll)},12000);
 return {snapshot,apply,merge,hostInfo,markup,act,uid:()=>conn.ID||me.uid}
}
const network=createNetwork();
if(window.iskraPWA&&window.IskraPocket){
 const shortcut=$('.jobsIcon',root)
 shortcut.title='На устройстве';shortcut.setAttribute('aria-label',shortcut.title)
 pocket=window.IskraPocket.init({
  L,owner:me.uid,root,main,dialog,show:showDownloadDialog,go,ic,esc,id,compact,title,remember,tell,track:rememberPlayback,
  linked:()=>devices?.remote?.()?devices.source():'',server:playServer,
  plugins:c=>{root.hidden=true;L.Activity.push({url:'',component:'full',method:c.media_type,id:c.id,card:{...c},source:c.source||'tmdb'})},
  refresh(){
   if(page==='media'&&!views.length)mediaOverview()
   for(const hero of $$('.filmHero',root)){
    const c=catalog.get(hero.dataset.key)
    if(c)$('.actionSpace',hero).innerHTML=showActions(c)
   }
  }
 })
 if(!navigator.onLine)page='downloads'
}
devices=window.IskraDevices.init({key,hashOf,releaseLink,snapshot:network.snapshot,merge:network.merge,
 open:html=>showDownloadDialog('Мои устройства',html),
 apply(data){
  network.apply(data)
  $('.tools .avatar32',root).innerHTML=avatar(me)
  if(!root.hidden&&!views.length&&!activeList&&['home','tiers','playlists','media','history','later','seen'].includes(page)&&!$('input:focus,textarea:focus',main)&&(!dialog.open||$('.devicePanel',dialog)))go(page,true)
 }
})
function copyField(label,value){
 return `<label class="copyField"><small>${label}</small><input readonly aria-label="${label}" value="${esc(value)}"><button data-go="copyField" type="button" title="Скопировать" aria-label="Скопировать ${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1"/></svg></button></label>`
}
function coverImage(value){
 const src=IskraPortrait.src(value,'cover')
 return src?'<img alt="" src="'+esc(src)+'">':''
}
function profilePage(){
 if(window.chrome?.webview)lib('probeVlc')
 const cards=tracked(),mins=cards.reduce((n,c)=>n+(+c.runtime||0),0);
 const stats=[[cards.length,'Просмотрено'],[cards.filter(c=>state.seen[id(c)].tier).length,'Оценок'],[Math.floor(mins/60)+' ч','С известным хронометражем'],[state.playlists.length,'Плейлистов']];
 const act=(a,t)=>`<button class="secondary" data-go="${a}">${t}</button>`;
 main.innerHTML=body(heading('Профиль',act('newProfile','Новый профиль'))+
 `<div class="profileCover">${coverImage(me.cover)}<button class="secondary" data-go="editProfile">Фото и обложка</button></div><div class="namePlate"><button class="avatar32" data-go="editProfile" aria-label="Изменить фото профиля">${avatar(me)}</button>${copyField('Имя',me.name)}<div class="identityId">${copyField('ID',network.uid())}</div></div>
 ${Object.keys(profiles).length>1?`<div class="profiles">${Object.entries(profiles).map(([p,u])=>`<button class="${p===current?'primary':'secondary'}" data-val="${p}" data-go="switch">${esc(u.name)}</button>`).join('')}</div>`:''}
 ${window.iskraPlatform?act('devices','Мои устройства'):'<section class="profilePrefs">'+playerSetting()+previewSettings()+preferenceRow('devices','phone','Мои устройства',window.iskraCross?'Подключить':'QR и код')+network.markup()+'</section>'}
 <section class="clubPanel">
 <div class="statRow">${stats.map(([n,t])=>`<div><b>${n}</b><small>${t}</small></div>`).join('')}</div>
 <p>Любимые жанры · ${esc(most(cards.flatMap(c=>genres(c).map(g=>genre[g]))))}<br>Чаще всего в кадре · ${esc(most(cards.flatMap(c=>state.actors[id(c)]||[])))}</p>
 <div class="profiles">${act('roulette','Что посмотреть')}${act('hideSeen',state.hideSeen?'Показать просмотренные в подборках':'Скрывать просмотренные в подборках')}</div></section>
 <div class="clubGrid"><section><h2>Обмен без сервера</h2><p>Передайте копию списка и оценок, чтобы сравнить вкусы и выбрать фильм на вечер.</p>
 <div class="profiles">${act('share','Поделиться списком')}${act('friend','Вставить список')}</div></section>
 </div>
 ${state.friends.map((f,i)=>{
  const common=f.seen.filter(([k])=>state.seen[k]);
  const rated=common.filter(([k,t])=>t&&state.seen[k].tier);
  const match=rated.length?Math.round(rated.reduce((v,[k,t])=>v+1-Math.abs(rankCode(t)-rankCode(state.seen[k].tier))/Math.max(1,grades().length-1),0)*100/rated.length)+'% совпадения оценок':'Нет общих оценок';
  const skip=new Set(f.seen.map(([k])=>k)),want=new Set(f.items.map(id));
  const both=ranked(many(f.items).concat(Object.values(state.later),homeData?.trending||[])).filter(c=>!skip.has(id(c))).sort((a,b)=>Number(want.has(id(b))&&!!state.later[id(b)])-Number(want.has(id(a))&&!!state.later[id(a)]));
  return `<section class="friendPanel"><h2>${esc(f.name)}</h2><p>${common.length} общих просмотров · ${match} <button class="inline" data-go="forgetFriend" data-i="${i}">Убрать</button></p>`+rail(f.list,many(f.items),batchBtn(f.list))+rail('На вечер вдвоём',both.slice(0,14))+`</section>`
 }).join('')}`+rail('Недавние отметки',cards.slice(0,12))+'<button class="danger deleteLocal" data-go="deleteProfile">Удалить профиль</button>')
}
function share(l){
 const data=JSON.stringify({lampa:3,uid:me.uid,name:me.name,list:l?.name||'На потом · '+me.name,items:(l?.items||Object.values(state.later)).map(compact),seen:l?[]:Object.entries(state.seen).map(([k,r])=>[k,r.tier])});
 showDownloadDialog('Поделиться',`<p>${l?'Только этот плейлист':'Ваш список на потом и оценки просмотренных фильмов'} · Передайте текст другу. Он сможет вставить его в профиле.</p><textarea class="clubField" readonly></textarea><button class="primary" data-go="copyClub">Скопировать</button>`);
 $('textarea',dialog).value=data;$('textarea',dialog).select()
}
function importFriend(inputCode){
 try{
  const raw=inputCode||$('textarea',dialog).value;if(raw.length>1000000)throw Error();
  const f=JSON.parse(raw);if(f.lampa!==3||!/^[0-9a-f]{8}$/.test(f.uid)||typeof f.name!=='string'||typeof f.list!=='string')throw Error();
  const items=f.items.slice(0,1500).filter(c=>valid(c)&&Number.isSafeInteger(c.id)).map(c=>{
   const z={id:c.id,media_type:c.media_type==='tv'?'tv':'movie',title:String(title(c)).slice(0,250),release_date:String(c.release_date||c.first_air_date||'').slice(0,10),genre_ids:Array.isArray(c.genre_ids)?c.genre_ids.filter(Number.isInteger):[]};
   for(const k of ['poster_path','backdrop_path'])if(/^\/[\w.-]+$/.test(c[k]))z[k]=c[k];return z
  });
  const seen=f.seen.filter(([k,t])=>/^(movie|tv)_\d+$/.test(k)&&(!t||!!grade(t))).slice(0,5000);
  const entry={name:f.name.slice(0,40),uid:f.uid,list:f.list.slice(0,75),items,seen};
  state.friends=state.friends.filter(x=>x.uid!==entry.uid||x.list!==entry.list).concat(entry);save();go('profile')
 }catch{tell('Не удалось прочитать код профиля или плейлиста')}
}
function clubAction(a,el,c,val){
 if(a==='net')return network.act(val,el.dataset.arg);
 const i=+el.dataset.i;
 if(a==='profile'||a==='news')go(a);
 if(a==='followShow'){
  const k=id(c);if(state.shows[k])delete state.shows[k];else state.shows[k]=compact(c);
  save();tell(state.shows[k]?'Подписка добавлена':'Подписка отменена')
 }
 if(a==='followActor'){
  const n=+el.dataset.id;
  if(state.following[n])delete state.following[n];else state.following[n]=el.dataset.name;
  if(el.closest('.personName'))el.innerHTML=ic('bell')+(state.following[n]?'Отписаться':'Подписаться');
  save();tell(state.following[n]?'Подписка добавлена':'Подписка отменена');if(page==='news')newsPage()
 }
 if(a==='stopShow'){delete state.shows[el.dataset.val];save();newsPage()}
 if(a==='moreFeed')newsPage(+el.dataset.i);
 if(a==='jumpQueue'){joinAfter='';showSection('queue')}
 if(a==='jumpDownloads')showSection('downloads');
 if(a==='newProfile'||a==='editProfile'){
  profileEditor(a)
 }
 if(a==='switch'&&Object.hasOwn(profiles,val)){localStorage.setItem(prefix+'-current',val);location.reload()}
 if(a==='hideSeen'){state.hideSeen=!state.hideSeen;save();profilePage()}
 if(a==='roulette'){
  let choices=ranked([...Object.values(state.later),...catalog.values()]).slice(0,40);
  if(!choices.length)return tell('Сначала откройте каталог');
  openMovie(choices[Math.floor(Math.random()*choices.length)])
 }
 if(a==='plugins'){
  L.Controller.toggle('settings');
  setTimeout(()=>L.Settings.main().render().find('[data-component="plugins"]').first().trigger('hover:enter'),260)
 }
 if(a==='share'||a==='shareList')share(a==='share'?null:personalList(i));
 if(a==='friend')showDownloadDialog('Код друга',`<textarea class="clubField" maxlength="1000000" placeholder="Вставьте код из приложения «ISKRA»"></textarea><button class="primary" data-go="importFriend">Добавить</button>`);
 if(a==='importFriend')importFriend();
 if(a==='forgetFriend'){state.friends.splice(i,1);save();profilePage()}
 if(a==='addTo')addTo(c);
 if(a==='dropList')showDownloadDialog('Удалить плейлист?',`<p>Файлы на компьютере сохранятся.</p><button class="primary" data-go="deleteList" data-i="${i}">Удалить</button>`);
 if(a==='deleteList'){state.playlists.splice(i,1);save();go('playlists',true)}
 if(a==='makeList'||a==='addTrack'){
  if(a==='makeList'){
   const name=$('input',dialog).value.trim();
   if(!name||name.toLowerCase()==='на потом'||state.playlists.some(l=>l.name.toLowerCase()===name.toLowerCase()))return tell('Введите уникальное название');
   state.playlists.push({name,items:c?[compact(c)]:[]})
  }else{
   if(+i===-1){later(c);update(c);if(page==='playlists')go('playlists',true);return}
   const l=state.playlists[i],idx=l.items.findIndex(x=>id(x)===id(c));
   if(idx>=0)l.items.splice(idx,1);else l.items.push(compact(c));

  }
  save();tell('Плейлисты обновлены');if(page==='playlists')go('playlists',true)
 }
}
function showSection(p){
 clearViews();
 classic=false;
 if(L.Activity.active()?.component==='main'){showHome();go(p)}
 else {page=p;dirty=true;activeList=null;L.Activity.push({component:'main',url:'',page:1,title:'Главная'})}
}
let lastShortcut=0;
function openDownloads(){
 if(Date.now()-lastShortcut<400)return;
 lastShortcut=Date.now();
 showSection(library.Items.some(m=>m.State!=='ready')?'queue':'downloads')
}
window.addEventListener('click',e=>{
 if(!e.target.closest('.downloadShortcut')||dialog.open)return;
 e.preventDefault();e.stopImmediatePropagation();openDownloads()
},true);
L.Head.addIcon(ic('profile'),()=>showSection('profile')).attr('title','Профиль и друзья').addClass('profileShortcut');
L.Head.addIcon(ic('download'),openDownloads).attr('title','Очередь и скачанные фильмы').addClass('downloadShortcut');
async function viewLinked(entry){
 let rows=entry.items||[],data;
 const box=showDownloadDialog(entry.name,loading);
 try{
  if(entry.publicId){
   data=await get('list/'+entry.publicId);if(data.public===false)throw Error();
   rows=many(data.items)
  }
  if(!box.isConnected||!dialog.open)return;
  const content=document.createElement('div');
  box.replaceChildren($('.cancel',box),$('h2',box),content);
  content.className='linkedContent';
  const render=()=>{
   content.innerHTML=`<p>${esc(data?.created_by||entry.owner)} · ${rows.length} из ${+data?.item_count||rows.length}</p>
    ${rows.length?batchBtn(entry.name,entry.publicId):''}${entry.publicId?' <button class="secondary" data-go="pin" data-id="'+Number(entry.publicId)+'">'+(state.lists[entry.publicId]?'Убрать из сохранённых':'Сохранить плейлист')+'</button>':''}<div class="sourceRows filmStrip">${rows.map(c=>`<button data-go="open" data-key="${id(c)}">${picture(c,true)||ic('play')}<span>${esc(title(c))}<small>${[year(c),c.media_type==='tv'?'Сериал':'Фильм',...genres(c).slice(0,2).map(g=>genre[g])].filter(Boolean).map(esc).join(' · ')}</small></span>${ic('right')}</button>`).join('')}</div>`;
   if(rows.length<+data?.item_count){
    const next=document.createElement('button');next.className='secondary';next.textContent='Ещё фильмы';content.append(next);
    next.onclick=async()=>{
     next.disabled=true;
     try{
      const more=many((await get('list/'+entry.publicId+'?page='+(++p))).items);
      const all=unique(rows.concat(more));
      if(all.length===rows.length)throw Error();
      const firstNew=rows.length;
      rows=all;render();
      const list=$('.filmStrip',content);list.children[firstNew]?.scrollIntoView({block:'start',behavior:'instant'})
     }catch{p--;next.disabled=false;next.textContent='Попробовать снова'}
    }
   }
  };
  let p=1;render();
  content.addEventListener('click',e=>{
   if(!e.target.closest('.batch'))return;
   e.stopPropagation();batch(entry.name,rows,entry.publicId)
  })
 }catch{if(box.isConnected)showDownloadDialog(entry.name,'<p>Не удалось загрузить плейлист.</p>')}
}
function mountLists(anchor,info,person=false){
 if(!anchor||!info?.id)return;
 const area=document.createElement('section');
 area.className='linkedLists';
 const label=document.createElement('h3'),tracks=document.createElement('div');
 label.textContent=person?'Плейлисты с фильмами актёра':'В плейлистах';
 const arrows=document.createElement('span');arrows.className='listArrows';
 for(const sign of [-1,1]){
  const b=document.createElement('button');b.innerHTML=ic(sign<0?'left':'right');
  b.title=sign<0?'Предыдущие плейлисты':'Следующие плейлисты';
  b.onclick=()=>tracks.scrollBy({left:sign*Math.max(220,tracks.clientWidth*.8),behavior:keyboard||motion.matches?'instant':'smooth'});
  arrows.appendChild(b)
 }
 label.appendChild(arrows);
 tracks.className='linkedTracks';tracks.textContent='Проверяем списки…';
 area.appendChild(label);area.appendChild(tracks);
 if(person)requestAnimationFrame(()=>{if(anchor.parentElement)anchor.parentElement.insertBefore(area,anchor.nextSibling);else anchor.appendChild(area)});
 else anchor.append(area);
 let films=person?[]:[remember(info)],remote=[],revision=0;
 const paint=()=>{
  const ids=new Set(films.filter(Boolean).map(id)),results=[],used=new Set();
  const match=(list,owner,publicId)=>{
   const items=many(list.items),hit=items.find(c=>ids.has(id(c)));
   if(hit){results.push({name:list.name,owner,items,hit,publicId});if(publicId)used.add(publicId)}
  };
  state.playlists.forEach(l=>match(l,'Мой плейлист'));
  match({name:'На потом',items:Object.values(state.later)},'Медиатека');
  state.friends.forEach(f=>match({name:f.list||'Список друга',items:f.items},f.name));
  Object.values(state.lists).forEach(l=>match(l,l.created_by||'Сохранено',+l.id));
  for(const entry of remote)if(!used.has(entry.publicId)){used.add(entry.publicId);results.push(entry)}
  tracks.replaceChildren();
  for(const item of results){
   const c=item.hit,b=document.createElement('button');
   const caption=person?title(c):item.owner;
   b.title=item.name+' · '+caption;
   b.innerHTML=`${picture(item.cover||item.items?.find(x=>x.poster_path&&id(x)!==id(c))||c,true)}<span><b>${esc(item.name)}</b><small>${esc(caption)}</small></span>${ic('right')}`;
   b.onclick=e=>{e.stopPropagation();viewLinked(item)};
   tracks.append(b)
  }
  arrows.hidden=results.length<2;
  area.hidden=!results.length;
 };
 const update=async()=>{
  const current=++revision;
  if(person){
   const result=await get('person/'+Number(info.id)+'/combined_credits').catch(()=>null);
   if(current!==revision)return;
   films=many((result?.cast||[]).slice().sort((a,b)=>b.vote_count-a.vote_count));
   if(!films.length)films=[...catalog.values()].filter(c=>state.actors[id(c)]?.includes(info.name))
  }
  paint();
  const rankList=l=>(l.item_count<=250?2:0)+(l.item_count>=4?1:0)-(/просмотр|посмотр|список|watchlist|^test$|^movies$|to watch|^[0-9 –-]+$/i.test(l.name)?5:0);
  const entries=await Promise.all(films.filter(c=>c?.media_type==='movie'&&c.source==='tmdb').slice(0,3).map(async c=>{
   const data=await get('movie/'+c.id+'/lists?page=1').catch(()=>null);
   return (data?.results||[]).filter(l=>l.public!==false&&l.name&&+l.id>0&&!l.adult&&l.item_count>0&&l.item_count<=1500)
   .sort((a,b)=>rankList(b)-rankList(a)).slice(0,person?3:8).map(l=>({name:l.name,owner:'TMDB · '+Number(l.item_count),hit:c,publicId:+l.id}))
  }));
  if(current!==revision)return;
  const seenList=new Set();
  remote=entries.flat().filter(x=>!seenList.has(x.publicId)&&seenList.add(x.publicId));paint();
  const covers=new Set(films.filter(Boolean).slice(0,1).map(id));
  await Promise.all(remote.slice(0,5).map(async x=>{
   const list=await get('list/'+x.publicId).catch(()=>null);
   if(!list?.items||list.public===false)return;
   const cover=list.items.find(c=>valid(c)&&c.poster_path&&!covers.has(id(c))&&id(c)!==id(x.hit));
   if(cover){x.cover=cover;covers.add(id(cover))}
   if(list.created_by)x.owner=list.created_by+' · '+list.item_count
  }));
  if(current===revision&&!tracks.matches(':hover')&&!tracks.scrollLeft)paint()
 };
 area.refreshLists=paint;
 update()
}
window.desktopActorLists=(el,data)=>mountLists(el?.nodeType?el:el?.[0],data,true);
function gradeEditor(i){
 const old=levels()[i],g=old||{name:'',desc:'',color:'#ecae75'};
 showDownloadDialog(old?'Изменить категорию':'Новая категория',`
 <label>Название<input name="gradeName" class="clubField" maxlength="32" value="${esc(g.name)}" placeholder="Например, пересмотрю"></label>
 <label>Описание<input name="gradeDesc" class="clubField" maxlength="80" value="${esc(g.desc)}" placeholder="Что объединяет эти фильмы"></label>
 <div class="gradeConfig"><label>Цвет <input type="color" value="${g.color}"></label>
 <label>Позиция <select class="clubField" name="place">${Array.from({length:levels().length+(old?0:1)},(_,n)=>`<option value="${n}" ${n===(old?i:levels().length)?'selected':''}>${n+1}</option>`).join('')}</select></label></div>
 <button class="primary" data-go="storeGrade" data-val="${old?.id||''}">Сохранить</button>
 ${old&&levels().length>1?`<button class="negative" data-go="removeGrade" data-val="${g.id}">Удалить категорию</button>`:''}`);
 $('input',dialog).focus()
}
function changeGrade(a,val){
 if(a==='removeGrade')return showDownloadDialog('Удалить категорию?',`<p>В этом тир-листе фильмы из категории останутся без оценки. Другие списки сохранятся.</p><button class="negative" data-go="dropGrade" data-val="${val}">Удалить</button>`);
 const list=levels().filter(g=>g.id!==val);
 if(a==='dropGrade'){
  if(!list.length)return;
  if(activeBoard()){
   for(const [k,rank] of Object.entries(activeBoard().scores))if(rank===val)delete activeBoard().scores[k]
  }else for(const r of Object.values(state.seen))if(r.tier===val)r.tier=''
 }else{
  const name=$('[name=gradeName]',dialog).value.trim(),desc=$('[name=gradeDesc]',dialog).value.trim(),color=$('[type=color]',dialog).value;
  if(!name||list.some(g=>g.name.toLowerCase()===name.toLowerCase())){dialog.showModal();return tell('Название должно быть уникальным')}
  list.splice(+$('[name=place]',dialog).value,0,{id:val||crypto.randomUUID(),name,desc,color})
 }
 if(activeBoard())activeBoard().grades=list;else state.grades=list
 save();dirty=true;go('tiers',true)
}
function profileEditor(a){
 const create=a==='newProfile',p=create?crypto.randomUUID():current
 const person=create?{uid:crypto.randomUUID().slice(0,8),name:'',avatar:'🦊',chosen:true,photo:'preset:0',cover:'preset:0'}:me
 const box=showDownloadDialog(create?'Новый профиль':'Изменить профиль','')
 IskraPortrait.edit({person,box,dialog,
  store:draft=>{
   const previous=profiles[p]
   profiles[p]=draft
   try{saveProfiles()}catch(err){if(previous)profiles[p]=previous;else delete profiles[p];throw err}
  },
  finish:()=>{
   dialog.close()
   if(create){localStorage.setItem(prefix+'-current',p);location.reload();return}
   Object.assign(me,profiles[p]);profiles[p]=me
   $('.tools .avatar32',root).innerHTML=avatar(me)
   if(page==='profile')profilePage()
   tell('Профиль сохранён')
  }
 })
}
function extraAction(a,el,c,i,val){
 switch(a){
  case 'deleteProfile':deleteProfile();break
  case 'calendarTab':case 'calendarKind':case 'showSoon':
   if(a==='calendarKind')calendarKind=val;else calendarTab=a==='showSoon'?'future':val
   go('releases');break
  case 'moreDates':el.disabled=true;releaseResults(+i);break
  case 'remind':togglePremiere(c);break
  case 'newBoard':boardEditor(c);break
  case 'renameBoard':boardEditor(null,true);break
  case 'deleteBoard':deleteBoard();break
  case 'editGrade':gradeEditor(+i);break;
  case 'storeGrade':case 'removeGrade':case 'dropGrade':changeGrade(a,val);break;
  case 'savedEpisodes':{
   const rows=library.Items.filter(x=>x.Key===id(c)&&x.State==='ready').sort((a,b)=>(a.Label||a.Name).localeCompare(b.Label||b.Name,'ru',{numeric:true}))
   showDownloadDialog(title(c),`<div data-key="${id(c)}"><button class="secondary" data-go="stream">Искать другие серии</button><div class="sourceRows">${rows.map(x=>`<button data-go="job" data-val="play" data-id="${x.ID}">${esc(x.Label||x.Name||x.Title)}</button>`).join('')}</div></div>`);break
  }
  case 'trackOptions':{const m=library.Items.find(x=>x.ID===el.dataset.id);if(m)languageDialog(m);break}
  case 'measure':measureSpeed();break
  case 'weekType':weekType=val;el.closest('.weekRank').outerHTML=weeklyRail(homeData.trending,homeData.series);break
  case 'dismissResume':hideResume(c);break
  case 'listFind':searchForList(+i);break
  case 'listMenu':listMenu(+i);break
  case 'saveList':{const l=personalList(i);batch(l.name,l.items);break}
  case 'listRoom':startListRoom(personalList(i));break
  case 'downloadRoomList':if(pendingRoomList)batch(pendingRoomList.name,pendingRoomList.items);break
  case 'firstInRoom':
   if(c&&pendingRoomList){
    roomPlan={startKey:id(c),name:pendingRoomList.name,rows:many(pendingRoomList.items).map(roomTitle)}
    downloadChoice(c,true)
   }
   break
  case 'finishList':finishList();break
  case 'targetFilm':targetFilm(c);break
  case 'newList':showDownloadDialog('Создать плейлист',`<input class="clubField" maxlength="65" placeholder="Название плейлиста"><button class="primary" data-go="makeList">Создать</button>`);$('input',dialog).focus();break;
  case 'importCSV':csvPicker();break;
  case 'refreshPublic':refreshPublic();break;
  case 'example':exampleMovie=c;communityPage=1;browse();break;
  case 'noExample':exampleMovie=null;communityPage=1;browse();break;
  case 'recCategories':recCategories();break;
  case 'retryFeed':feed?.retry();break;
  case 'skipPick':(state.muted??={})[id(c)]=Date.now();save();el.closest('.pick')?.remove();feed?.more();break;
  case 'resetMuted':state.muted={};save();browseTab='quick';go('browse');break;
  case 'related':relatedFilms(c);break;
  case 'actorOpen':desktopActor(+el.dataset.id,el.dataset.name);break;
  case 'returnView':popView();break;
  case 'chooseArt':chooseArt(c);break
  case 'previewOptions':preferencePicker('Предпросмотр при наведении','previewSetting',previews,state.preview||'all');break
  case 'previewSetting':setPreference('preview',val);break
  case 'playerOptions':playerOptions();break
  case 'viewMore':showDownloadDialog(title(c),`<div data-key="${id(c)}" class="sourceRows"><button data-go="followShow">${state.shows[id(c)]?'Отписаться':'Подписаться'}</button><button data-go="stream">Выбрать раздачу</button><button data-go="related">Похожие фильмы и сериалы</button><button data-go="chooseArt">Выбрать обложку</button><button data-go="pluginSources">Источники и действия плагинов</button></div>`);break;
  case 'pluginSources':root.hidden=true;L.Activity.push({url:'',component:'full',method:c.media_type,id:c.id,card:{...c},source:c.source||'tmdb'});break;
  case 'stream':downloadChoice(c,false,true,true);break;
  case 'torrentBrowse':torrentBrowser(c);break;
  case 'chooseVlc':openExternal({Cmd:'chooseVlc'});break
  case 'vlcSite':window.open('https://www.videolan.org/vlc/','_blank');break
  case 'playerSetting':if(val==='vlc'&&vlcReady===false){installVlc();break}setPreference('player',val);break
  case 'section':sectionAction(val);break;

  case 'goSearch':showSection('search');break;
  case 'openNative':legacyAction(val);break;
  case 'allTools':moreActions(c);break;
  case 'runTool':detailButtons[+i]?.();break;
  default:return false
 }
 return true
}
// Keep the list in place while a detail page is on screen.
let feed=null;
function browseNav(){
 const link=(k,label=tabs[k])=>`<button data-go="tab" data-val="${k}" ${browseTab===k?'aria-current="page"':''}>${label}</button>`;
 const category=Object.hasOwn(curations,browseTab);
 return `<div class="recNav">${link('quick')}${link('people')}
 <button data-go="recCategories" aria-haspopup="dialog" ${category?'aria-current="page"':''}>${category?tabs[browseTab]:'Категории'}${ic('right')}</button>
 ${link('discover','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>Фильтры')}
 ${btn('roulette','shuffle','Выбрать за меня')}</div>`
}
function recCategories(){
 const links=Object.keys(curations).map(k=>`<button data-go="tab" data-val="${k}">${tabs[k]}${ic(k===browseTab?'check':'right')}</button>`);
 if(Object.keys(state.muted||{}).length)links.push('<button data-go="resetMuted">Вернуть скрытые фильмы</button>');
 showDownloadDialog('Категории',`<div class="sourceRows">${links.join('')}</div>`)
}
function savePick(c){
 const saved=!!state.later[id(c)];
 return btn('laterToggle',saved?'check':'plus',saved?'Убрать из «На потом»':'На потом',`aria-pressed="${saved}"`)
}
function syncPick(tile){
 const k=tile.dataset.key,c=catalog.get(k)
 const laterButton=$('[data-go=laterToggle]',tile)
 if(!!state.later[k]!== (laterButton.getAttribute('aria-pressed')==='true'))laterButton.outerHTML=savePick(c)
 const rating=$('.tierAction',tile)
 if(state.seen[k]||rating.classList.contains('rated'))rating.outerHTML=tierButton(c)
}
function pickCard({c,reason,why}){
 const score=Number(c.vote_average)
 const meta=[year(c),c.media_type==='tv'?'Сериал':'Фильм',...genres(c).map(g=>genre[g]).filter(Boolean).slice(0,2)].filter(Boolean)
 return `<article class="pick" data-key="${id(c)}">
 <button class="pickCover" data-go="open" aria-label="${esc(title(c))}">
 <span class="pickFrame">${picture(c)}</span>
 <span class="pickCopy"><span class="pickReason">${esc(why||reason)}</span><b>${esc(title(c))}</b>
 <span class="pickMeta">${score>0?`<span>${ic('star')}${score.toFixed(1)}</span>`:''}<i>${meta.map(esc).join(' · ')}</i></span>
 ${c.overview?'<span class="pickSynopsis">'+esc(c.overview)+'</span>':''}</span></button>
 <div class="pickTools">${btn('play','play','Смотреть')}${savePick(c)}${btn('skipPick','close','Скрыть из рекомендаций')}${tierButton(c)}</div></article>`
}
function quickPicks(area){
 area.innerHTML='<div class="picks suggestions"></div><div class="feedStatus" role="status"></div>';
 const liked=tracked().filter(c=>taste(state.seen[id(c)]?.tier)>=3).slice(0,3);
 const seeds=liked.length?liked:Object.values(state.later).reverse().slice(0,2);
 const sources=[
  ['trending/movie/week',2,'В тренде на этой неделе'],
  ['trending/tv/week',1,'Популярный сериал недели'],
  ['movie/top_rated',2,'Высокие оценки зрителей'],
  ...seeds.map(c=>[c.media_type+'/'+c.id+'/recommendations',5,'Похоже на «'+title(c)+'»']),
  ['movie/popular',1,'Популярное кино'],['tv/top_rated',1,'Сериалы с высокими оценками']
 ].map(([path,weight,reason])=>({path,weight,reason,next:1}));
 const pool=new Map(),shown=new Set(),recent=[];
 const grid=$('.picks',area),status=$('.feedStatus',area);
 let busy=false,stopped=false;
 const active=()=>area.isConnected&&feed===session;
 const eligible=c=>unseen(c)&&!state.muted?.[id(c)]&&!shown.has(id(c));
 function add(c,weight,reason){
  if(!c?.backdrop_path||!eligible(c))return;
  const key=id(c),x=pool.get(key)||{c,points:0,bonus:0};
  x.points+=weight;
  if(weight>x.bonus){x.bonus=weight;x.reason=reason}
  pool.set(key,x)
 }
 function append(){
  const scores={};
  for(const {card,tier} of Object.values(state.seen))for(const g of genres(card))scores[g]=(scores[g]||0)+taste(tier);
  const remaining=[];
  for(const [key,x] of pool){
   if(!eligible(x.c)){pool.delete(key);continue}
   const gs=genres(x.c),general=gs.reduce((s,g)=>s+Math.tanh((scores[g]||0)/7),0)/Math.max(gs.length,1);
   x.rank=x.points+general*6+(+x.c.vote_average||5)*.9;
   if(!x.c.overview)x.rank-=1.5;
   if(!/[а-яё]/i.test(title(x.c))&&L.Storage.get('language')==='ru')x.rank-=.65;
   const bestGenre=gs.filter(g=>genre[g]&&scores[g]>0).sort((a,b)=>scores[b]-scores[a])[0]
   const favorite=bestGenre&&liked.find(c=>genres(c).includes(bestGenre))
   x.why=bestGenre&&general>0&&x.bonus<5?(favorite?genre[bestGenre]+' · Высоко в твоём тир-листе «'+title(favorite)+'»':genre[bestGenre]+' · По твоим оценкам'):x.reason
   x.genre=gs[0];remaining.push(x)
  }
  const batch=[];
  while(batch.length<16&&remaining.length){
   let best=-Infinity,index=0;
   remaining.forEach((x,i)=>{
    const rank=x.rank-recent.reduce((v,y)=>v+(x.genre===y.genre?2:0)+(x.reason===y.reason?1.5:0),0);
    if(rank>best){best=rank;index=i}
   });
   const [x]=remaining.splice(index,1),key=id(x.c);
   shown.add(key);pool.delete(key);batch.push(pickCard(x));
   recent.push(x);if(recent.length>3)recent.shift()
  }
  grid.insertAdjacentHTML('beforeend',batch.join(''))
 }
 async function pageOf(source){
  const {path,next,weight,reason}=source;
  const data=await get(path+(next===1?'':'?page='+next));
  if(!active())return;
  if(!Array.isArray(data?.results))throw Error('catalog');
  const signature=data.results.map(c=>c.id).join(',');
  if(signature===source.last){source.done=true;return}
  source.last=signature;
  many(data.results).forEach(c=>add(c,weight,reason));
  source.next++;
  source.done=!data.results.length||next>=Math.min(data.total_pages??500,500)
 }
 async function more(){
  if(!active()||busy||stopped||root.hidden||main.hidden||root.scrollHeight-root.scrollTop-root.clientHeight>root.clientHeight*1.15)return;
  busy=true;status.innerHTML=loading;
  // Each request advances its own source. Retry failed pages without replaying the others.
  while(pool.size<24||!grid.childElementCount&&!sources.some(s=>s.next>1)){
   const pending=sources.filter(s=>!s.done&&!s.failed);
   if(!pending.length)break;
   const group=pending.slice(0,grid.childElementCount?3:sources.length-2);
   const pendingPages=Promise.all(group.map(s=>pageOf(s).catch(()=>{s.failed=true})));
   // Display cached results first if a personalization request is slow.
   if(!grid.childElementCount){
    const slow=await Promise.race([pendingPages.then(()=>false),new Promise(resolve=>setTimeout(()=>resolve(true),750))]);
    if(!active())return;
    if(slow&&pool.size>=16)append()
   }
   await pendingPages;
   if(!active())return;
   for(const s of group){sources.splice(sources.indexOf(s),1);sources.push(s)}
  }
  append();busy=false;status.innerHTML='';
  if(!pool.size&&sources.every(s=>s.done||s.failed)){
   stopped=true;
   status.innerHTML=sources.some(s=>s.failed)?
    'Не удалось загрузить продолжение. <button class="inline" data-go="retryFeed">Повторить</button>':
    'Все доступные рекомендации показаны.'+(Object.keys(state.muted||{}).length?' <button class="inline" data-go="resetMuted">Вернуть скрытые</button>':'');
  }else requestAnimationFrame(more)
 }
 const session=feed={more,retry(){for(const s of sources)s.failed=false;stopped=false;more()},
  refresh(){
   for(const tile of [...grid.children]){
    const c=catalog.get(tile.dataset.key);
    if(!unseen(c)||state.muted?.[id(c)])tile.remove();
    else syncPick(tile)
   }
   requestAnimationFrame(more)
  }};
 state.playlists.forEach(l=>many(l.items).forEach(c=>add(c,2,'Из «'+l.name+'»')));
 for(const f of state.friends)many(f.items).forEach(c=>add(c,3,'В списке · '+f.name));
 Object.values(state.later).forEach(c=>add(c,3,'Вы отложили на потом'));
 requestAnimationFrame(more)
}
root.addEventListener('scroll',()=>feed?.more(),{passive:true});
window.addEventListener('resize',()=>feed?.more());

const destinations={
 main:'Главная',feed:'Для вас',movie:'Фильмы',tv:'Сериалы',cartoon:'Мультфильмы',anime:'Аниме',docs:'Документальные',family:'Семейные',minitv:'Мини-сериалы',catalog:'Жанры',filter:'Фильтры',timetable:'Новые серии',myperson:'Актёры',subscribes:'Подписки',favorite:'Медиатека',tiers:'Тир-лист',downloads:'Загрузки',playlists:'Плейлисты',history:'История',mytorrents:'Торренты',settings:'Настройки',about:'О программе',console:'Диагностика'
};
let category='movie';
const facets={movie:'movie/popular',tv:'tv/popular',cartoon:'discover/movie?with_genres=16',anime:'discover/tv?with_genres=16&with_original_language=ja',docs:'discover/movie?with_genres=99',family:'discover/movie?with_genres=10751',minitv:'discover/tv?with_type=2'};
function sections(){
 const extras=[...document.querySelectorAll('.menu__item[data-action]')].filter(el=>!Object.hasOwn(destinations,el.dataset.action)&&!['edit','tmdb','cub','account','search'].includes(el.dataset.action)&&!el.classList.contains('hide'));
 const render=(k,n)=>`<button class="secondary" data-go="section" data-val="${esc(k)}">${esc(n)}${ic('right')}</button>`;
 main.innerHTML=body(heading('Ещё разделы')+`<div class="sectionTiles">${Object.entries(destinations).filter(([k])=>['catalog','filter','timetable','myperson','mytorrents','console','about'].includes(k)).map(([k,n])=>render(k,n)).join('')}${extras.map(el=>render(el.dataset.action,el.textContent.trim())).join('')}</div>`)
}
function legacyAction(key){
 const el=$$('.menu__item').find(e=>e.dataset.action===key);
 if(!el)return tell('Этот раздел сейчас недоступен');
 window.jQuery(el).trigger('hover:enter')
}
function sectionAction(k){
 if(k==='relise'||k==='releases')return showSection('releases')
 if(Object.hasOwn(facets,k)){category=k;return showSection('catalog')}
 const sub={catalog:'genres',feed:'quick',filter:'discover',timetable:'week',myperson:'castPage'};
 if(Object.hasOwn(sub,k)){browseTab=sub[k];return showSection('browse')}
 const to={main:'home',subscribes:'news',favorite:'media',tiers:'tiers',downloads:'downloads',history:'history',playlists:'playlists'};
 if(Object.hasOwn(to,k))return showSection(to[k]);
 if(k==='settings')return showSettings();
 if(k==='about')return showDownloadDialog('ISKRA · '+window.IskraUpdates.version,'<p>Кинотеатр на основе Lampa 3.5.5. Каталог и публичные плейлисты предоставляет TMDB. Проекты и лицензии доступны через F10.</p>');
 legacyAction(k)
}
const sortNames={popular:'Популярные',taste:'Для тебя',rating:'Высшие оценки',votes:'По числу оценок',newest:'Сначала новые',oldest:'Сначала старые'}
function blankFilters(){return {genres:[],years:[],match:'any',country:'',language:'',rating:0,unseen:false,order:'popular',second:''}}
const catalogState=new Map()
function categoryBar(active){
 return '<div class="catalogNav">'+chips({releases:'Новинки',...Object.fromEntries(Object.keys(facets).map(x=>[x,destinations[x]]))},active,'section')+'<button class="inline" data-go="sections">Ещё разделы '+ic('right')+'</button></div>'
}
function catalogPage(){
 const k=category
 main.innerHTML=body(categoryBar(k)+'<div class="catalogWall"></div>')
 if(!catalogState.has(k))catalogState.set(k,blankFilters())
 exploreGrid($('.catalogWall',main),facets[k],catalogState.get(k))
}
function openTheme(name,path){
 const view=pushView(name),yearOnly=/^\d{4}$/.test(name)
 view.innerHTML+='<div class="themeContent">'+heading(yearOnly?'Кино '+name+' года':name)+'<div class="themeWall"></div></div>'
 const opts=blankFilters()
 opts.unseen=!!state.hideSeen
 exploreGrid($('.themeWall',view),path,opts,yearOnly)
}
function exploreGrid(area,path,f,yearOnly=false){
 const collection=typeof path==='number'
 let tv=!collection&&/(^|\/)tv\//.test(path.replace('?','/').concat('/'))
 const base=new URLSearchParams(collection?'':path.split('?')[1]||'')
 const yearKey=()=>tv?'first_air_date_year':'primary_release_year'
 let revision=0
 function options(values,current){return Object.entries(values).map(([id,label])=>'<option value="'+esc(id)+'" '+(String(current)===id?'selected':'')+'>'+esc(label)+'</option>').join('')}
 function filterDialog(){
  const ids=tv?[10759,16,35,80,99,18,10751,10762,9648,10765,10768,37]:[28,12,16,35,80,99,18,10751,14,36,27,10402,9648,10749,878,53,10752,37]
  const pills=(name,items)=>'<div class="filterPills">'+items.map(([id,text])=>'<label><input type="checkbox" name="'+name+'" value="'+id+'" '+(f[name].includes(id)?'checked':'')+'><span>'+esc(text)+'</span></label>').join('')+'</div>'
  const years=Array.from({length:new Date().getFullYear()-1899},(_,i)=>new Date().getFullYear()-i)
  const languages={'':'Любой язык',ru:'Русский',en:'Английский',ja:'Японский',ko:'Корейский',zh:'Китайский',fr:'Французский',it:'Итальянский',de:'Немецкий',es:'Испанский',tr:'Турецкий',hi:'Хинди',pt:'Португальский',uk:'Украинский',pl:'Польский',sv:'Шведский',th:'Тайский'}
  const countries={'':'Все страны',US:'США',RU:'Россия',GB:'Великобритания',FR:'Франция',DE:'Германия',IT:'Италия',ES:'Испания',JP:'Япония',KR:'Южная Корея',CN:'Китай',IN:'Индия',CA:'Канада',SU:'СССР',TR:'Турция'}
  const box=showDownloadDialog('Фильтры и сортировка','<div class="filterPanel"><div class="sortPair"><label>Сначала<select name="order">'+options(sortNames,f.order)+'</select></label><label>При равенстве<select name="second">'+options({'':'Без уточнения',...sortNames},f.second)+'</select></label></div>'+
  '<div class="filterHeading"><b>Жанры</b><select name="match">'+options({any:'Любой из выбранных',all:'Все одновременно'},f.match)+'</select></div>'+
  pills('genres',ids.filter(id=>id!==Number(base.get('with_genres'))).map(id=>[id,genre[id]]))+
  (base.has('primary_release_year')?'':'<div class="filterHeading"><b>Годы</b><small>До 5 лет</small></div><div class="yearsBox">'+pills('years',years.map(y=>[y,y]))+'</div>')+
  '<div class="sortPair">'+(collection?'':'<label>Страна производства<select name="country">'+options(countries,f.country)+'</select></label>')+
  (collection||base.has('with_original_language')?'':'<label>Язык оригинала<select name="language">'+options(languages,f.language)+'</select></label>')+
  '<label>Оценка TMDB<select name="rating">'+options({0:'Любая',5:'от 5',6:'от 6',7:'от 7',8:'от 8',9:'от 9'},f.rating)+'</select></label></div>'+
  '<label class="hideSeenCheck"><input type="checkbox" name="unseen" '+(f.unseen?'checked':'')+'> Скрывать просмотренные</label></div>'+
  '<div class="filterActions"><button class="secondary resetPanel">Сбросить</button><button class="primary applyPanel">Применить</button></div>')
  const field=k=>$('[name="'+k+'"]',box)
  const checked=k=>$$('input[name="'+k+'"]:checked',box).map(x=>+x.value)
  const exclude=()=>{for(const o of field('second').options)o.disabled=o.value===field('order').value
   if(field('second').value===field('order').value)field('second').value=''}
  field('order').onchange=exclude;exclude()
  for(const y of $$('input[name=years]',box))y.onchange=()=>{
   const limit=checked('years').length>5
   if(limit)y.checked=false
   $('.yearsBox',box).previousElementSibling.querySelector('small').textContent=limit?'Выбрано 5 лет. Сними одну отметку.':'До 5 лет'
  }
  $('.resetPanel',box).onclick=()=>{Object.assign(f,blankFilters());dialog.close();render()}
  $('.applyPanel',box).onclick=()=>{
   Object.assign(f,{genres:checked('genres'),years:checked('years'),match:field('match').value,unseen:field('unseen').checked,order:field('order').value,second:field('second').value,country:field('country')?.value||'',language:field('language')?.value||'',rating:+field('rating').value})
   dialog.close();render()
  }
 }
 function render(){
  const run=++revision
  const pills=[...f.genres.map(g=>genre[g]),...f.years,f.country,f.language?new Intl.DisplayNames('ru',{type:'language'}).of(f.language):'',f.rating?'TMDB ≥ '+f.rating:'',f.unseen?'Не смотрел':'',f.second?'Затем · '+sortNames[f.second]:''].filter(Boolean)
  area.innerHTML='<div class="exploreBar">'+(yearOnly?'<div class="yearType"><button data-tv="0" class="'+(!tv?'selected':'')+'">Фильмы</button><button data-tv="1" class="'+(tv?'selected':'')+'">Сериалы</button></div>':'')+
   '<select aria-label="Сортировка" class="sortMain">'+options(sortNames,f.order)+'</select><button class="secondary filterOpen">Фильтры'+(pills.length?' · '+pills.length:'')+'</button>'+
   (pills.length?'<button class="inline resetGrid">Сбросить</button>':'')+'</div>'+
   (pills.length?'<div class="filterSummary">'+pills.map(esc).join(' · ')+'</div>':'')+
   (f.order==='taste'?'<p class="sortNote">Учитываем твои оценки, любимые жанры и список «На потом». Просмотренные скрыты.</p>':'')+
   '<div class="resultsGrid">'+grid([])+'</div><div class="moreGrid"></div>'
  const tiles=$('.tiles',area),footer=$('.moreGrid',area)
  for(const b of $$('[data-tv]',area))b.onclick=()=>{tv=b.dataset.tv==='1';f.genres=[];render()}
  $('.sortMain',area).onchange=e=>{f.order=e.target.value;if(f.second===f.order)f.second='';render()}
  $('.filterOpen',area).onclick=filterDialog
  if($('.resetGrid',area))$('.resetGrid',area).onclick=()=>{Object.assign(f,blankFilters());render()}
  const date=tv?'first_air_date':'primary_release_date'
  const sort={popular:'popularity.desc',rating:'vote_average.desc',votes:'vote_count.desc',newest:date+'.desc',oldest:date+'.asc',taste:'popularity.desc'}
  const queries=[]
  for(const y of f.years.length?f.years:[0]){
   const u=new URLSearchParams(base)
   if(tv&&u.has('primary_release_year')){u.set(yearKey(),u.get('primary_release_year'));u.delete('primary_release_year')}
   if(y)u.set(yearKey(),y)
   if(f.country)u.set('with_origin_country',f.country)
   if(f.language)u.set('with_original_language',f.language)
   if(f.rating)u.set('vote_average.gte',f.rating)
   if(f.rating||f.order==='rating')u.set('vote_count.gte',tv?25:75)
   if(!u.has('air_date.gte'))u.set(date+'.lte',isoDay())
   u.set('include_adult','false');u.set('sort_by',sort[f.order])
   const fixed=u.get('with_genres')
   if(f.genres.length){
    if(fixed&&f.match==='any'){
     for(const g of f.genres){const alt=new URLSearchParams(u);alt.set('with_genres',fixed+','+g);queries.push(alt)}
     continue
    }
    u.set('with_genres',(fixed?fixed+',':'')+f.genres.join(f.match==='all'?',':'|'))
   }
   queries.push(u)
  }
  const sources=queries.map(q=>({q,page:1,done:false}))
  let pool=[]
  async function loadPage(){
   footer.innerHTML=loading
   let failed=0
   const batch=collection?[sources[0]]:sources.filter(s=>!s.done)
   for(let off=0;off<batch.length;off+=4){
    await Promise.all(batch.slice(off,off+4).map(async s=>{
     try{
      const result=await get(collection?'collection/'+path:'discover/'+(tv?'tv':'movie')+'?'+s.q+'&page='+s.page)
      s.done=collection||s.page++>=Math.min(500,+result.total_pages||1)
      pool=unique(pool.concat(many(collection?result.parts:result.results)))
     }catch{failed++}
    }))
    if(run!==revision||!area.isConnected)return
   }
   let rows=pool.filter(c=>(!f.unseen||unseen(c))&&(!f.rating||+c.vote_average>=f.rating))
   if(collection)rows=rows.filter(c=>(!f.years.length||f.years.includes(+year(c)))&&(!f.genres.length||f.genres[f.match==='all'?'every':'some'](g=>genres(c).includes(g))))
   const score=new Map([f.order,f.second].includes('taste')?ranked(rows).map((c,i)=>[id(c),rows.length-i]):[])
   const value=(c,k)=>({popular:+c.popularity||0,rating:+c.vote_average||0,votes:+c.vote_count||0,newest:+premiereDay(c).replaceAll('-','')||0,oldest:-(+premiereDay(c).replaceAll('-','')||99999999),taste:score.get(id(c))||0})[k]||0
   if(f.order==='taste')rows=rows.filter(unseen)
   rows.sort((a,b)=>value(b,f.order)-value(a,f.order)||value(b,f.second)-value(a,f.second))
   tiles.innerHTML=rows.map(c=>card(c)).join('')
   footer.innerHTML=(!rows.length?'<p>'+(failed?'Каталог не ответил.':'Нет совпадений. Измени условия или сбрось фильтры.')+'</p>':'')+
    (sources.some(s=>!s.done)?'<button class="secondary more fetchCatalog">'+(failed?'Повторить загрузку':'Показать ещё')+'</button>':'')
   const next=$('.fetchCatalog',footer);if(next)next.onclick=loadPage
  }
  loadPage()
 }
 render()
}
let detailButtons=[];
async function relatedFilms(c){
 const box=showDownloadDialog('Похожее на «'+title(c)+'»',loading);
 const films=await safe(c.media_type+'/'+c.id+'/recommendations');
 if(!dialog.open||!box.isConnected)return;
 if(!films.length){showDownloadDialog('Похожие фильмы','<p>Для этого фильма пока нет рекомендаций.</p>');return}
 viewLinked({name:'Похожее на «'+title(c)+'»',items:films,owner:'Рекомендации'})
}
function moreActions(c){
 const box=$(`.activity--active .cinemaDetail .movieSave[data-key="${id(c)}"]`)?.parentElement;
 if(!box)return;
 detailButtons=[];
 const items=[['.movieBell','Подписки'],['.button--options','Действия Lampa и плагинов']];
 const entries=items.map(([sel,name])=>{
  const node=$(sel,box);if(!node)return '';
  detailButtons.push(()=>window.jQuery(node).trigger('hover:enter'));
  return `<button data-go="runTool" data-i="${detailButtons.length-1}">${name}</button>`
 }).join('');
 showDownloadDialog(title(c),`<div class="sourceRows" data-key="${id(c)}"><button data-go="related">Похожие фильмы и сериалы</button><button data-go="chooseArt">Выбрать обложку</button>${entries}<button data-go="goSearch">Найти другое кино</button></div>`)
}
function readMovieCSV(text){
 const table=[];let row=[],value='',quoted=false;
 const sep=/^(?:Position|Const|Name|Date);/im.test(text)?';':',';
 for(let n=0;n<=text.length;n++){
  const ch=text[n]??'\n';
  if(ch==='"'){
   if(quoted&&text[n+1]==='"'){value+='"';n++}else quoted=!quoted
  }else if(!quoted&&(ch===sep||ch==='\n')){
   row.push(value.trim());value='';
   if(ch==='\n'){table.push(row);row=[]}
  }else if(ch!=='\r')value+=ch
 }
 const start=table.findIndex(r=>r.includes('Year')&&(r.includes('Name')||r.includes('Title')));
 if(start<0)throw Error('Нужны столбцы Name или Title и Year.');
 const head=table[start],get=(row,k)=>row[head.indexOf(k)]||'';
 return table.slice(start+1).map(r=>({name:get(r,'Name')||get(r,'Title'),year:get(r,'Year'),imdb:get(r,'Const')})).filter(x=>x.name)
}
function csvPicker(){
 const box=showDownloadDialog('Импорт плейлиста',`<p>Выберите распакованный CSV со списком Letterboxd или IMDb. Для поиска совпадений передадим каталогу названия, годы или ID. До 200 фильмов за раз.</p>
 <input type="file" class="clubField" accept=".csv"><input name="listTitle" class="clubField" placeholder="Название плейлиста" maxlength="65">
 <button class="primary csvRead">Найти фильмы</button><p class="csvStatus" role="status"></p><div class="sourceRows filmStrip"></div><button class="primary csvSave" hidden>Сохранить найденные</button>`);
 const status=$('.csvStatus',box),file=$('input[type=file]',box),name=$('[name=listTitle]',box),read=$('.csvRead',box),commit=$('.csvSave',box),preview=$('.filmStrip',box);
 let found=[];
 file.onchange=()=>{name.value=(file.files[0]?.name||'').replace(/\.csv$/i,'').slice(0,65);commit.hidden=true;preview.innerHTML='';status.textContent=''};
 const norm=x=>String(x||'').toLowerCase().replace(/[^\p{L}0-9]/gu,'');
 read.onclick=async()=>{
  const f=file.files[0];if(!f||f.size>4*1024*1024){status.textContent='Выберите файл CSV до 4 МБ';return}
  read.disabled=file.disabled=true;commit.hidden=true;found=[];preview.replaceChildren();
  try{
   const rows=readMovieCSV(await f.text());
   if(!rows.length||rows.length>200)throw Error('Выберите список от 1 до 200 позиций.');
   for(const [i,x] of rows.entries()){
    if(!box.isConnected||!dialog.open)return;
    status.textContent=`Проверяем ${i+1} из ${rows.length}`;
    const exact=/^tt\d+$/.test(x.imdb);
    const m=exact?await get('find/'+x.imdb+'?external_source=imdb_id').then(d=>many([...(d.movie_results||[]),...(d.tv_results||[])])).catch(()=>[]):await safe('search/movie?query='+encodeURIComponent(x.name)+'&year='+encodeURIComponent(x.year));
    const matches=exact?m:m.filter(c=>year(c)===x.year&&[title(c),c.original_title].some(n=>norm(n)===norm(x.name)));
    if(matches.length===1)found.push(matches[0]);
    if(i%3===2)await new Promise(r=>setTimeout(r,250))
   }
   found=unique(found);
   status.textContent=`Найдено ${found.length} из ${rows.length}. Пропущены повторы и неоднозначные совпадения.`;
   preview.innerHTML=found.map(c=>`<div class="csvFilm">${picture(c,true)}<span>${esc(title(c))} · ${esc(year(c))}</span></div>`).join('');
   commit.hidden=!found.length
  }catch(e){status.textContent=e.message}finally{read.disabled=file.disabled=false}
 };
 commit.onclick=()=>{
  const n=name.value.trim();
  if(!n||state.playlists.some(l=>l.name===n)){status.textContent='Введите уникальное название';return}
  if(!found.length)return;
  state.playlists.push({name:n,items:found.map(compact)});save();dialog.close();go('playlists')
 }
}
function showHome(){
 if(classic||L.Account.Permit?.child)return;
 root.hidden=false;sync();
 if(views.length){for(const hero of $$('.filmHero',root))$('.actionSpace',hero).innerHTML=showActions(catalog.get(hero.dataset.key));return}
 if(!main.children.length || dirty&&!activeList)go(page,!!main.children.length);
 else if(feed)requestAnimationFrame(feed.more);
}
L.Listener.follow('activity',e=>{
 if(e.type!=='start'&&e.type!=='init'&&e.type!=='archive')return;
 if(e.component==='main'){if(e.type!=='init')showHome()}
 else {fromCinema=false;root.hidden=true}
});
L.Head.addIcon('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z"/></svg>',()=>{
 classic=false;
 if(L.Activity.active()?.component==='main')showHome();
 else L.Activity.push({component:'main',url:'',page:1,title:'Главная'});
}).attr('title','На главную').addClass('cinemaHome');
if(L.Activity.active()?.component==='main')showHome();


}
})();
