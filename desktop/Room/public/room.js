'use strict';
const $=id=>document.getElementById(id),v=$('video'),sync=$('sync');
const args=new URLSearchParams(location.hash.slice(1));
let automatic=args.get('auto')==='1'&&args.has('host');
let inviteKey='',lastURL='';
let hostSecret=args.get('host')||'',guest=args.get('join')||'',host='',viewer='',meta,media,blob;
let running=false,seq=0,latest=0,busy=false,waiting=false,closed=false,stopped=false;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
if(hostSecret||guest)history.replaceState(null,'','/');
const report=t=>$('error').textContent=t;
const status=t=>$('status').textContent=t;
async function request(path,key,body,extra={},keepalive=false){
 const res=await fetch('/'+path,{method:'POST',headers:{'X-Room-Key':key,...extra},body,keepalive,signal:AbortSignal.timeout(path==='offer'?75000:30000)});
 if(!res.ok)throw Object.assign(new Error('HTTP '+res.status),{code:res.status});
 return res.status===204?null:res.json();
}
function message(e){
 if(e.code===410)return 'Комната закрыта. Попроси новую ссылку.';
 if(e.code===403)return 'Проверь ключ ведущего или ссылку приглашения.';
 return e.user||'Не удалось подключиться. Проверь сеть и доступность сервера.';
}
let direct=false,broadcast=null,receiver=null;
const peers=new Map();
let playlist=[],index=0,changing=false,filmSound=null;
const channels=new Map(),queue=createRoomQueue();
const nativeRoom=window.iskraRoomBridge||window.chrome?.webview
const displayName=f=>f.name.replace(/\s*\[[\w-]{16}\](?=\.[^.]+$)/,'').replace(/\.[^.]+$/,'')
function logLine(line){
 const row=document.createElement('p');row.textContent=line;
 const box=$('chat');box.append(row);if(box.childElementCount>80)box.firstChild.remove();box.scrollTop=box.scrollHeight
}
function send(packet){
 for(const c of channels.values())if(c.readyState==='open'&&c.bufferedAmount<64000)c.send(JSON.stringify(packet))
}
function attach(pc,dc){
 if(channels.has(pc)||dc.label!=='lampa')return dc.close();
 channels.set(pc,dc);
 dc.onopen=()=>{
  $('lounge').hidden=false;$('grant').hidden=!!guest;
  if(!guest)queue.publish()
 };
 if(dc.readyState==='open')dc.onopen()
 dc.onclose=()=>{channels.delete(pc);queue.leave(pc)};
 let last=0,burst=0;
 dc.onmessage=ev=>{
  if(typeof ev.data!=='string'||ev.data.length>(guest?32000:4096))return;
  let data;try{data=JSON.parse(ev.data)}catch{return}
  if(!data||typeof data!=='object')return;
  if(!guest){if(Date.now()-last>1000){last=Date.now();burst=0}if(++burst>10)return}
  if(typeof data.line==='string'){
   const line=data.line.slice(0,465);logLine(line);if(!guest)send({line})
  }
  queue.packet(pc,data)
  if(!guest&&data.toggle&&$('control').checked){if(v.paused)v.play().catch(()=>{});else v.pause()}
 }
}
$('send').onclick=()=>{
 const name=$('nickname').value.trim()||(guest?'Гость':'Ведущий'),message=$('message').value.trim();
 if(!message)return;
 const line=name+' · '+message;
 send({line});if(!guest)logLine(line);$('message').value=''
};
$('message').onkeydown=e=>{if(e.key==='Enter')$('send').click()};
$('control').onchange=queue.publish;
$('remote').onclick=()=>send({toggle:true});
async function soundFor(file){
 filmSound?.destroy();filmSound=null
 if(file?.url?.startsWith('/saved/')){
  filmSound=new IskraSound(v,file.url,report)
  const choice=window.iskraVoices?.[Number(file.url.split('/').pop())]
  await filmSound.prepare(true,Number.isInteger(choice)?choice:-1)
  const list=$('filmTrack')
  list.replaceChildren(...filmSound.tracks.map((t,i)=>new Option(IskraSound.label(t,i),i)))
  list.value=String(Math.max(0,filmSound.index))
  $('filmAudio').hidden=!list.options.length
  v.classList.toggle('separate',!!filmSound.audio)
  $('monitorVolume').value=Math.round(100*v.volume)
 }
}
async function updateBroadcast(){
 const fresh=captureFilm(),old=broadcast
 if(!fresh.getVideoTracks().length)await delay(500)
 if(!fresh.getVideoTracks().length)throw Error()
 broadcast=fresh
 for(const pc of peers.values())for(const [kind,sender] of pc.film||[]){
  await sender.replaceTrack(fresh.getTracks().find(x=>x.kind===kind)||null).catch(()=>{})
 }
 old?.getTracks().forEach(t=>t.stop())
}
$('filmTrack').onchange=async e=>{
 if(changing||!filmSound)return
 changing=true
 const list=e.target,prev=filmSound.index,wasPlaying=!v.paused
 list.disabled=true
 v.pause()
 try{
  await filmSound.select(+list.value)
  if(!filmSound?.audio){
   if(prev>=0)await filmSound?.select(prev)
   list.value=String(prev)
   report('Не удалось открыть озвучку. Проверьте FFmpeg.')
  }
  if(wasPlaying)await v.play()
  if(direct)await updateBroadcast()
 }catch{report('Не удалось передать новую дорожку. Выберите другую.')}
 finally{changing=false;list.disabled=false}
}
function volume(){
 const percentage=Math.round(v.volume*100)
 $('monitorVolume').value=percentage;$('level').textContent=percentage+'%'
}
$('monitorVolume').oninput=e=>{
 v.volume=e.target.value/100
 if(v.volume>0&&v.muted&&!filmSound?.audio){v.muted=false;$('mute').textContent='Выключить звук'}
 volume()
}
v.addEventListener('volumechange',volume);volume()
v.addEventListener('soundblocked',()=>{
 $('resume').textContent='Включить звук фильма';$('resume').hidden=false
})
function captureFilm(){return filmSound?filmSound.capture():v.captureStream()}
async function switchFile(n){
 if(changing||!playlist[n]||!running||!direct)return;
 changing=true;report('');
 try{
  const loaded=ready();v.src=playlist[n].url;await loaded;await soundFor(playlist[n]);
  await v.play();
  await updateBroadcast();
  const old=index;index=n;media=playlist[n];$('now').textContent=displayName(media);queue.switched(old)
 }catch{report('Не удалось переключить фильм. Проверьте кодек или выберите другой файл.')}
 finally{changing=false}
}
v.addEventListener('ended',()=>{if(!guest&&direct&&running)queue.next()})
function peer(){
 const pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:global.stun.twilio.com:3478']}]});
 return pc;
}
async function localDescription(pc,desc){
 await pc.setLocalDescription(desc);
 if(pc.iceGatheringState!=='complete'){
  await new Promise(resolve=>{
   const stop=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;resolve()};
   const timer=setTimeout(stop,3200);
   pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')stop()};
  });
 }
 return pc.localDescription.sdp;
}
$('copyCode').onclick=async()=>{
 try{await navigator.clipboard.writeText($('shortCode').textContent);$('copyCode').textContent='Скопировано'}
 catch{const range=document.createRange();range.selectNodeContents($('shortCode'));const sel=getSelection();sel.removeAllRanges();sel.addRange(range);$('copyCode').textContent='Скопируй выделенный код'}
};
function stopDirect(){
 $('approval').hidden=true;$('copyCode').textContent='Скопировать код';
 channels.clear();queue.stop();$('lounge').hidden=true;
 receiver?.close();receiver=null;
 for(const p of peers.values())p.close();
 peers.clear();
 broadcast?.getTracks().forEach(t=>t.stop());
 broadcast=null;
 v.srcObject=null;
}
const pending=new Map();
async function codeFor(sdp){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sdp));
 return Array.from(new Uint8Array(hash).slice(0,4),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase().replace(/^(.{4})/,'$1 ');
}
function admit(offers){
 const area=$('requests');
 for(const [id,row] of pending)if(!offers.some(o=>o.ID===id)){row.remove();pending.delete(id)}
 for(const item of offers){
  if(pending.has(item.ID)||peers.has(item.ID))continue;
  const row=document.createElement('div'),label=document.createElement('b');
  const yes=document.createElement('button'),no=document.createElement('button');
  pending.set(item.ID,row);
  yes.textContent='Разрешить';yes.className='primary';no.textContent='Отклонить';
  yes.disabled=true;label.textContent='Запрос на просмотр…';
  row.append(label,yes,no);area.append(row);
  codeFor(item.SDP).then(code=>{
   label.textContent='Сверьте код с гостем  ·  '+code;
   yes.disabled=false
  }).catch(()=>{label.textContent='Не удалось проверить запрос'});
  yes.onclick=()=>{
   if(peers.size>=4)return report('Уже подключены четыре гостя.');
   row.remove();answerGuest(item)
  };
  no.onclick=()=>{
   row.remove();request('answer',host,'v=0',{'X-Job':item.ID,'X-Reject':'1'}).catch(()=>{})
  }
 }
}
async function answerGuest(item){
 if(peers.has(item.ID)||peers.size>=4||!broadcast)return;
 const pc=peer();peers.set(item.ID,pc);
 pc.ondatachannel=e=>attach(pc,e.channel);
 const cleanup=()=>{peers.delete(item.ID);pc.close()};
 pc.onconnectionstatechange=()=>{
  if(pc.connectionState==='failed')cleanup();
  if(pc.connectionState==='disconnected')setTimeout(()=>{if(pc.connectionState==='disconnected')cleanup()},6000);
 };
 setTimeout(()=>{if(pc.connectionState!=='connected')cleanup()},35000);
 try{
  await pc.setRemoteDescription({type:'offer',sdp:item.SDP});
  pc.film=new Map();
  const trans=pc.getTransceivers();
  for(const t of trans)t.direction='inactive';
  for(const track of broadcast.getTracks()){
   const t=trans.find(t=>t.receiver.track.kind===track.kind);
   if(t){t.direction='sendonly';await t.sender.replaceTrack(track);pc.film.set(track.kind,t.sender)}
  }
  const answer=await localDescription(pc,await pc.createAnswer());
  await request('answer',host,answer,{'X-Job':item.ID});
 }catch{cleanup()}
}
function directFailure(pc){
 if(receiver!==pc||closed)return;
 running=false;stopDirect();release();
 $('stage').hidden=true;$('setup').hidden=false;
 $('start').disabled=false;busy=false;
 status('Связь не установлена');
 report('Не удалось передать видео напрямую. Попробуй другую сеть или включи «Только синхронизация» и выбери свою копию фильма.');
}
async function receiveDirect(){
 const pc=receiver=peer(),stream=new MediaStream();
 v.srcObject=stream;
 pc.addTransceiver('video',{direction:'recvonly'});
 pc.addTransceiver('audio',{direction:'recvonly'});
 attach(pc,pc.createDataChannel('lampa'));
 pc.ontrack=e=>{
  stream.addTrack(e.track);
  if(e.track.kind==='audio')e.track.onunmute=()=>{if(receiver===pc&&v.paused)$('resume').hidden=false};
  v.play().catch(()=>{if(receiver===pc&&v.paused)$('resume').hidden=false});
 };
 pc.onconnectionstatechange=()=>{
  if(receiver!==pc)return;
  if(pc.connectionState==='connected')status('Прямое соединение');
  if(pc.connectionState==='failed')directFailure(pc);
  if(pc.connectionState==='disconnected'){
   status('Восстанавливаем связь…');
   setTimeout(()=>{if(pc.connectionState==='disconnected')directFailure(pc)},9000);
  }
 };
 setTimeout(()=>{if(pc.connectionState!=='connected')directFailure(pc)},85000);
 try{
  const offer=await localDescription(pc,await pc.createOffer());
  status('Ожидаем подтверждения');
  $('shortCode').textContent=await codeFor(offer);
  if(receiver!==pc)return;
  $('approval').hidden=false;
  $('info').textContent='У ведущего есть минута на подтверждение.';
  const answer=await request('offer',guest,offer);
  status('Подключение…');
  if(receiver!==pc)return;
  $('approval').hidden=true;$('info').textContent='Устанавливаем связь…';
  await pc.setRemoteDescription({type:'answer',sdp:answer.sdp});
  while(running&&receiver===pc){
   try{
    const state=await request('state',guest,null,{'X-Viewer':viewer});
    if(receiver===pc)$('info').textContent=state.Playing?'Управляет ведущий':'Пауза у ведущего';
   }catch(e){
    if(e.code===410||e.code===403)return finish('Ведущий завершил просмотр.');
   }
   await delay(3500);
  }
 }catch(e){
  if(e.code===403||e.code===504)return finish(e.code===403?'Ведущий отклонил запрос.':'Время ожидания истекло. Открой ссылку ещё раз.');
  directFailure(pc)
 }
}
function release(){
 filmSound?.destroy();filmSound=null;
 stopDirect();
 v.pause();v.removeAttribute('src');v.load();
 if(blob){URL.revokeObjectURL(blob);blob=null}
}
function finish(text){
 if(closed)return;
 closed=true;running=false;
 if(host)request('end',host,null,{},true).catch(()=>{});
 release();status('Сеанс завершён');$('stage').hidden=true;$('setup').hidden=false;
 $('setup').innerHTML='<div class="eyebrow">ISKRA</div><h1>До встречи!</h1><p></p><button class="primary">Новая комната</button>';
 $('setup').querySelector('p').textContent=text;
 const again=$('setup').querySelector('button');again.hidden=!!guest||!!hostSecret;
 again.onclick=()=>location.reload();
 report('');
}
async function init(){
 if(document.body.hasAttribute('data-guest-only')&&(!guest||hostSecret)){
  status('Нет приглашения');report('Откройте полную ссылку от ведущего.');return
 }
 if(hostSecret&&nativeRoom){
  $('back').hidden=false;
  $('back').onclick=()=>{if(running)finish('Просмотр завершён.');nativeRoom.postMessage('close')};
 }
 if(guest){
  status('Приглашение');$('heading').textContent='Смотрим вместе';$('mode').textContent='ГОСТЬ';
  $('secretBox').hidden=true;$('start').textContent='Присоединиться';
  $('intro').textContent='Ведущий управляет воспроизведением. Звук и полный экран можно настроить у себя.';
  $('notice').textContent='При выходе ведущего комната закроется.';
  try{
   const data=await request('join',guest);
   viewer=data.viewer;meta=data.meta;direct=data.direct;sync.checked=!meta.Stream;
   if(direct)$('format').hidden=true;
   if(direct)$('intro').textContent='После входа отправьте код ведущему.';
   if(direct)$('notice').textContent='Видео идёт по WebRTC. Участники могут видеть IP друг друга. Для связи используются localhost.run и STUN Google и Twilio. Передаётся только звук фильма.';
   $('syncBox').hidden=direct||!meta.Stream;
   $('choose').hidden=meta.Stream;
   if(!meta.Stream)$('intro').textContent='В этой комнате передаются только команды. Выбери свою копию той же версии фильма.';
  }catch(e){status('Нет соединения');report(message(e));return}
 }else{
  if(hostSecret&&args.has('saved')){
   try{
    playlist=await (await fetch('/saved/'+hostSecret+'/list')).json();media=playlist[0];
    if(!media)throw Error();
    $('file').disabled=true;$('filename').textContent=displayName(media);$('choose').querySelector('small').textContent=playlist.length>1?'Фильмов · '+playlist.length:'На диске';
    $('choose').querySelector('b').textContent='✓';queue.prime();
    $('intro').textContent=playlist.length>1?'В плейлисте фильмов · '+playlist.length+'. Следующий запустится автоматически.':'Фильм уже на диске. Создайте ссылку и отправьте её другу.';
    if(playlist.length>1){
     $('syncBox').hidden=true;

    }
   }catch{report('Не удалось открыть загрузки. Проверьте наличие файлов.');return}
  }
  $('secretBox').hidden=!!hostSecret;
  $('mode').textContent=hostSecret?'ВЕДУЩИЙ  /  ЛОКАЛЬНАЯ СЕТЬ':'ВЕДУЩИЙ  /  СВОЙ СЕРВЕР';
  if(automatic){
   $('mode').hidden=true;
   $('heading').textContent='Смотреть вместе';
   $('intro').textContent='Отправьте ссылку другу и сверьте код при входе.';
   $('start').textContent='Создать ссылку';
   $('notice').textContent='Ссылка действует до выхода или 6 часов. localhost.run обслуживает страницу и видит данные подключения. Поток идёт по WebRTC. Участники могут видеть IP друг друга. Для связи используются STUN Google и Twilio.';
  }
  if(!hostSecret)$('notice').textContent+=' Видеопоток проходит через сервер ведущего.';
 }
 $('setup').hidden=false;
}
sync.onchange=()=>{
 if(guest)$('choose').hidden=!sync.checked;
 else if(automatic)$('intro').textContent=sync.checked?'Только управление плеером. Вход по ссылке без подтверждения.':'Отправьте ссылку другу и сверьте код при входе.'
};
function type(file){
 const extension=file.name.split('.').pop().toLowerCase();
 if(['mp4','m4v','mov'].includes(extension))return 'video/mp4';
 if(extension==='webm')return 'video/webm';
 if(extension==='mkv')return 'video/x-matroska';
 return '';
}
$('file').onchange=()=>{
 media=$('file').files[0];
 $('filename').textContent=media?.name||'Выбрать видео с компьютера';report('');
};
function ready(){
 return new Promise((resolve,reject)=>{
  const clean=()=>{v.onloadedmetadata=null;v.onerror=null;clearTimeout(timer)};
  const fail=()=>{clean();reject({user:'Видео не открылось. Проверь файл и его кодеки. Попробуй MP4 с H.264 и AAC.'})};
  const timer=setTimeout(fail,30000);
  v.onerror=fail;v.onloadedmetadata=()=>{if(!Number.isFinite(v.duration)||v.duration<=0)return fail();clean();resolve()};
 });
}
$('start').onclick=async()=>{
 if(busy)return;
 const local=!guest||sync.checked;
 if(local&&(!media||!type(media)))return report('Выбери файл MP4, WebM или MKV.');
 if(!guest&&!hostSecret&&!$('secret').value.trim())return report('Укажи ключ своего сервера.');
 report('');busy=true;const startLabel=$('start').textContent
 $('start').disabled=true;$('start').setAttribute('aria-busy','true')
 $('start').textContent=guest?'Подключаемся…':'Готовим видео…';status('Подключение…');
 try{
  release();
  if(guest&&direct&&!local){
   v.muted=false;$('resume').textContent='Включить видео и звук';
   running=true;$('stage').hidden=false;$('setup').hidden=true;
   $('expand').hidden=$('mute').hidden=false;$('leave').textContent='Выйти';
   $('now').textContent='Совместный просмотр';$('info').textContent='Устанавливаем прямое соединение…';
   receiveDirect().catch(()=>directFailure(receiver));
   return;
  }
  v.preload=automatic?'auto':'metadata';
  const loaded=ready();
  v.src=local?(media.url||(blob=URL.createObjectURL(media))):'/video';
  if(guest){v.muted=true;v.play().catch(()=>{})}
  await loaded;
  if(!guest)await soundFor(media);
  if(guest){
   v.pause();v.muted=false;
   if(local&&Math.abs(meta.Duration-v.duration)>2)throw {user:'Длительность отличается. Выбери ту же версию фильма, что и у ведущего.'};
  }else{
   meta={Size:media.size,Type:type(media),Duration:v.duration,Stream:!sync.checked};
   const r=await request('create',hostSecret||$('secret').value.trim(),JSON.stringify(meta));
   host=r.host;$('secret').value='';
   direct=!!r.direct;
   if(direct){
    try{
     broadcast=captureFilm();
     if(!broadcast.getVideoTracks().length)await Promise.race([delay(4000),new Promise(done=>broadcast.onaddtrack=done)]);
     if(!broadcast.getVideoTracks().length)throw Error();
    }catch{
     await request('end',host);host='';
     throw {user:'Не удалось запустить передачу. Попробуй другой MP4 или режим «Только синхронизация».'};
    }
   }
   inviteKey=r.guest;
   automatic=r.auto;
   if(r.auto)loadingLink(false);
   else showInvite(r.lan||location.origin);
   v.controls=true;
  }
  running=true;$('stage').hidden=false;$('setup').hidden=true;
  $('now').textContent=local?displayName(media):'Совместный просмотр';
  if(!guest&&direct){$('lounge').hidden=$('grant').hidden=false;queue.start()}
  $('info').textContent=guest?'Управляет ведущий':(meta.Stream?'':'Только синхронизация');
  v.onerror=()=>{if(running)report('Ошибка воспроизведения. Проверь сеть и поддержку кодеков. Перейди по ссылке ещё раз или выбери локальную копию.')};
  if(guest){
   $('expand').hidden=$('mute').hidden=false;$('leave').textContent='Выйти';
   follow();
  }else{
   if(meta.Stream&&!direct){supply();supply()}
   for(const event of ['playing','pause','seeked','seeking','waiting','ended','ratechange'])v.addEventListener(event,()=>{
    if(event==='ratechange'&&v.playbackRate!==1)v.playbackRate=1;
    if(event==='waiting'||event==='seeking')waiting=true;
    if(event==='playing'||event==='seeked')waiting=false;
    publish();
   });
   publish();setInterval(publish,1000);
  }
 }catch(e){release();report(message(e));status('Не удалось начать')}
 finally{busy=false;$('start').disabled=false;$('start').textContent=startLabel;$('start').removeAttribute('aria-busy')}
};
async function supply(){
 while(running){
  try{
   const j=await request('next',host);
   if(!j||!running)continue;
   if(!Number.isSafeInteger(j.Start)||!Number.isSafeInteger(j.Count)||j.Start<0||j.Count<1||j.Count>1048576||j.Start+j.Count>media.size)throw Error();
   await request('chunk',host,media.slice(j.Start,j.Start+j.Count),{'X-Job':j.ID});
  }catch(e){if(e.code===410)return finish(message(e));await delay(1200)}
 }
}
let inflight=0;
function loadingLink(retry){
 $('sharing').hidden=$('generating').hidden=false
 $('invite').hidden=$('copy').hidden=$('showLink').hidden=true
 $('showLink').setAttribute('aria-expanded','false')
 const label=retry?'Повторяем подключение…':'Создаём ссылку…'
 $('generating').textContent=label
 status(label)
}
$('showLink').onclick=()=>{
 $('invite').hidden=!$('invite').hidden
 $('showLink').setAttribute('aria-expanded',String(!$('invite').hidden))
 if(!$('invite').hidden)$('invite').select()
}
function showInvite(address){
 if(address===lastURL&&$('generating').hidden)return;
 const replaced=!!lastURL&&lastURL!==address;
 lastURL=address;
 $('invite').value=address+'/#join='+inviteKey;
 $('sharing').hidden=$('copy').hidden=$('showLink').hidden=false;$('generating').hidden=true;
 if(automatic)$('info').textContent=replaced?'Адрес изменился. Отправь другу новую ссылку.':'Ссылка готова';
}
async function publish(){
 if(!running||inflight>=2)return;
 const n=++seq;
 inflight++;
 try{
  const data=await request('update',host,JSON.stringify({Seq:n,Playing:!v.paused&&!v.ended&&!waiting,Position:v.currentTime}));
  if(n>latest&&running){
   latest=n;
   if(direct)admit(data.offers||[]);
   if(automatic&&!data.address){
    loadingLink(data.retrying);
    $('info').textContent=data.retrying?'Нет связи с localhost.run':'';
    return;
   }
   if(automatic)showInvite(data.address);
   const viewers=direct?[...peers.values()].filter(p=>p.connectionState==='connected').length:data.count;
   status('В комнате · '+(1+viewers))
  }
 }catch(e){if(e.code===410)finish(message(e));else if(running)status('Восстанавливаем связь…')}
 finally{inflight--}
}
async function follow(){
 let failures=0;
 while(running){
  try{
   const before=performance.now();
   const p=await request('state',guest,null,{'X-Viewer':viewer});
   if(!running)return;
   failures=0;
   const target=Math.min(v.duration,p.Position+(p.Playing?Math.min(.5,(performance.now()-before)/2000):0));
   const drift=target-v.currentTime;
   if(!v.seeking&&Math.abs(drift)>(p.Playing&&!v.paused ? .65 : .12))v.currentTime=target;
   if(!p.Playing){v.pause();v.playbackRate=1;$('resume').hidden=true;stopped=false;status('Пауза у ведущего')}
   else{
    status(stopped?'Нажми «Продолжить»':'Вместе с ведущим');
    v.playbackRate=Math.abs(drift)<.16?1:drift>0?1.04:.96;
    if(v.paused&&!v.ended&&!stopped)v.play().catch(()=>{if(running){stopped=true;$('resume').hidden=false}});
   }
  }catch(e){
   if(!running)return;
   if(e.code===410||e.code===403)return finish(message(e));
   if(++failures>2)v.pause();
   status('Восстанавливаем связь…');
  }
  await delay(650);
 }
}
$('resume').onclick=async()=>{
 try{
  if(filmSound){filmSound.blocked=false;filmSound.sync('playing')}
  else if(guest){v.muted=false;$('mute').textContent='Выключить звук'}
  await v.play();stopped=false;$('resume').hidden=true
 }catch{report('Нажмите ещё раз, чтобы включить звук.')}
};
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('invite').value)}
 catch{ if($('invite').hidden)$('showLink').click();$('invite').select();if(!document.execCommand('copy'))return report('Скопируй выделенную ссылку вручную.') }
 $('copy').textContent='Скопировано';setTimeout(()=>$('copy').textContent='Скопировать ссылку',1800);
};
$('mute').onclick=()=>{const sound=filmSound?.audio||v;sound.muted=!sound.muted;if(!sound.muted&&v.paused)v.play().catch(()=>$('resume').hidden=false);$('mute').textContent=sound.muted?'Включить звук':'Выключить звук'};
$('expand').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else v.requestFullscreen().catch(()=>report('Используй полноэкранный режим браузера.'))};
$('leave').onclick=()=>!$('back').hidden?$('back').click():finish(host?'Ссылка больше не действует. Можно закрыть окно.':'Ты вышел из комнаты. Окно можно закрыть.');
window.addEventListener('pagehide',()=>{if(host&&running)request('end',host,null,{},true).catch(()=>{});running=false;stopDirect()});
window.addEventListener('hashchange',()=>{if(guest)location.reload()});
init();
window.addEventListener('lampa-room-ending',()=>{if(running&&host)finish('Комната закрыта.')});
