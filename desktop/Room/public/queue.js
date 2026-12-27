'use strict'
// The host owns the queue. A suggestion is a reference to a recent catalogue
// result, never a URL, file path, magnet, or permission to download.
function createRoomQueue(){
 const bridge=!guest&&hostSecret&&(window.iskraRoomBridge||window.chrome?.webview)
 let initial=null
 const pageSize=24,votes=new Map(),played=new Set(),requests=new Map(),options=new Map()
 const items=[],files=new Map(),waitingFiles=new Map()
 let page=0,ref=0,uid=0,timer,lastSearch=0,loading=false,name='',lastDraw='',searching=false
 const keyOK=k=>typeof k==='string'&&/^(movie|tv)_\d{1,14}$/.test(k)
 const jobOf=file=>file?.name?.match(/\[([A-Za-z0-9_-]{16})\](?=\.[^.]+$)/)?.[1]
 const clean=file=>file.name.replace(/\s*\[[A-Za-z0-9_-]{16}\](?=\.[^.]+$)/,'').replace(/\.[^.]+$/,'')
 const say=text=>$('queueNote').textContent=text
 const current=()=>items.find(x=>x.file===index)
 const ready=x=>Number.isInteger(x.file)&&!!playlist[x.file]
 const score=x=>[...votes.values()].filter(id=>id===x.uid).length
 const winner=()=>items.filter(x=>ready(x)&&x!==current()&&!played.has(x.uid)).sort((a,b)=>score(b)-score(a))[0]
 function query(action,fields={},client){
  if(!bridge)return
  const id=++ref
  if(action==='search'){
   requests.set(id,client)
   setTimeout(()=>{if(requests.delete(id))results(client,[],true)},14000)
  }
  bridge.postMessage('query:'+JSON.stringify({action,ref:id,...fields}))
 }
 const element=(tag,text,parent)=>{
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el
 }
 function button(parent,text,fn,title,cls=''){
  const b=element('button',text,parent);b.type='button';b.className=cls
  b.title=title;b.setAttribute('aria-label',title);b.onclick=fn;return b
 }
 function add(data){
  const x={...data,uid:++uid}
  items.push(x)
  return x
 }
 function syncFiles(){
  playlist.forEach((f,i)=>{if(jobOf(f))files.set(jobOf(f),i)})
  for(const x of items)if(x.approved&&x.job&&files.has(x.job)){
   x.file=files.get(x.job);x.state='ready';waitingFiles.delete(x.job)
   if(Number.isInteger(x.audio)&&x.audio>=0){
    window.iskraVoices??=[]
    window.iskraVoices[Number(playlist[x.file].url.split('/').pop())]=x.audio
   }
  }
 }
 async function refreshFiles(){
  if(loading||!waitingFiles.size)return
  loading=true
  try{
   const list=await (await fetch('/saved/'+hostSecret+'/list',{cache:'no-store'})).json()
   for(const f of list)if(!playlist.some(x=>x.url===f.url))playlist.push(f)
   syncFiles()
   for(const [job,when] of waitingFiles)if(Date.now()-when>9000){
    waitingFiles.delete(job)
    for(const x of items)if(x.job===job)x.state='missing'
   }
   publishQueue()
  }catch{say('Не удалось обновить список файлов.')}finally{loading=false}
 }
 let offset=0
 function poll(){
  if(!running||!bridge)return
  const pending=items.filter(x=>x.key&&!ready(x)&&x.state!=='missing'&&(x.approved||x.state==='check'))
  if(pending.length){
   if(offset>=pending.length)offset=0
   const batch=pending.slice(offset,offset+80);offset+=80
   query('state',{rows:batch.map(({key,job,uid})=>({key,job,uid}))})
   batches.set(ref,batch)
   if(batches.size>8)batches.delete(batches.keys().next().value)
  }
  refreshFiles()
 }
 const batches=new Map()
 function receive({data}){
  if(!data)return
  if(data.action==='init'&&Array.isArray(data.rows)){
   if(!running){
    initial=data
    if(data.rows.length>1){
     $('syncBox').hidden=true
     $('choose').querySelector('small').textContent='В очереди · '+data.rows.length
    }
    return
   }
   name=String(data.name||'').slice(0,85)
   if(data.rows.length){
    const extra=items.filter(x=>x.suggested)
    items.length=0
    for(const m of data.rows)if(keyOK(m.key))add({...m,approved:true,state:'check'})
    items.push(...extra)
    syncFiles()
   }
   poll();publishQueue()
  }
  if(!running)return
  if(data.action==='state'){
   const batch=batches.get(data.ref);batches.delete(data.ref)
   if(!batch)return
   data.rows.forEach((r,i)=>{
    const x=batch[i];if(!x||!r||r.key!==x.key||ready(x))return
    if(r.state==='new'&&Date.now()-x.start<6000)return
    Object.assign(x,r)
    if(!x.approved){x.state=x.state==='ready'?'saved':x.state==='new'?'new':'accept';return}
    if(x.state==='ready'&&!files.has(x.job)&&!waitingFiles.has(x.job)){
     waitingFiles.set(x.job,Date.now());bridge.postMessage('attach:'+x.job)
    }
   })
   syncFiles();publishQueue()
  }
  if(data.action==='search'&&requests.has(data.ref)){
   const client=requests.get(data.ref);requests.delete(data.ref)
   if(client==='host'||channels.has(client))results(client,data.rows||[],data.failed)
  }
  if(data.action==='failed')say('Проверьте подключение к Server и папку загрузок.')
 }
 const labels={check:'Проверяем',new:'Не скачано',offline:'Нужен Server',search:'Поиск раздачи',loading:'Добавляем…',queued:'В очереди',active:'Скачивание',metadata:'Подготовка',buffer:'Буферизация',error:'Ошибка',paused:'На паузе',choose:'Выберите серию в загрузках',format:'Формат не поддерживается',missing:'Файл недоступен',ready:'Открываем…'}
 function snapshot(n,client){
  const top=winner(),size=items.length,at=Math.min(Math.max(0,n),Math.max(0,Math.ceil(size/pageSize)-1))
  const rows=items.slice(at*pageSize,(at+1)*pageSize).map(x=>({
   uid:x.uid,title:x.title,year:x.year,now:x===current(),next:x===top,played:played.has(x.uid),
   ready:ready(x),count:score(x),mine:votes.get(client)===x.uid,
   status:ready(x)?'':x.suggested&&!x.approved?'Предложение':(labels[x.state]||'В очереди')+(x.state==='active'?' '+x.percent+'%':''),
   action:client==='host'&&!ready(x)&&['new','saved','accept','error','paused','missing'].includes(x.state)?x.state:''
  }))
  return {rows,name,size,page:at,canSearch:!!bridge,hasNext:!!top,now:current()?.title||'',control:$('control').checked}
 }
 function render(data){
  if(!data)return
  page=data.page
  const sig=JSON.stringify(data);if(sig===lastDraw)return
  lastDraw=sig
  $('listName').textContent=data.name||'Очередь'
  $('total').textContent=data.size||''
  $('suggest').hidden=!data.canSearch
  $('next').hidden=!!guest||!data.hasNext
  $('sequence').hidden=!data.size&&!data.canSearch
  if(guest)$('remote').hidden=!data.control
  if(data.now)$('now').textContent=data.now
  $('pager').hidden=data.size<=pageSize
  $('earlier').disabled=page===0;$('later').disabled=(page+1)*pageSize>=data.size
  $('range').textContent=(page+1)+' / '+Math.ceil(data.size/pageSize)
  const focused=document.activeElement?.closest('#lineup button')
  const focusId=focused?.closest('li').dataset.uid,focusClass=focused?.className
  const list=$('lineup');list.replaceChildren()
  data.rows.forEach((x,i)=>{
   const row=element('li','',list);row.dataset.uid=x.uid
   row.className=x.now?'current':x.next?'upNext':''
   element('span',String(page*pageSize+i+1).padStart(2,'0'),row)
   const copy=element('div','',row)
   element('b',x.title,copy)
   element('small',[x.year,x.now?'Сейчас':x.next?'Следующий':x.played?'Уже смотрели':x.status].filter(Boolean).join(' · '),copy)
   if(!x.now&&!x.played){
    const vote=button(row,(x.mine?'✓ Голос · ':'↑ Голос · ')+x.count,()=>guest?send({vote:x.uid}):cast('host',x.uid),x.mine?'Убрать голос':'Голосовать за «'+x.title+'»','vote')
    vote.setAttribute('aria-pressed',String(x.mine))
   }
   if(!guest&&!x.now){
    const item=items.find(y=>y.uid===x.uid)
    if(x.ready)button(row,'▶',()=>switchFile(item.file),'Включить «'+x.title+'»','playItem')
    else if(x.action)button(row,x.action==='new'?'↓ Скачать':['accept','saved'].includes(x.action)?'Добавить':'Повторить',e=>download(item,e),'Добавить на компьютер · '+x.title,'getItem')
   }
   if(!guest&&x.status==='Предложение')button(row,'×',()=>remove(x.uid),'Убрать предложение','removeItem')
   if(focusId===String(x.uid))[...row.querySelectorAll('button')].find(b=>b.className===focusClass)?.focus({preventScroll:true})
  })
 }
 function transmit(pc,packet){
  const ch=channels.get(pc)
  if(ch?.readyState==='open'&&ch.bufferedAmount<64000)ch.send(JSON.stringify(packet))
 }
 function publishQueue(){
  if(guest)return
  render(snapshot(page,'host'))
  for(const [pc,ch] of channels){
   const deck=snapshot(ch.page||0,pc),sig=JSON.stringify(deck)
   if(ch.readyState==='open'&&ch.bufferedAmount<64000&&ch.lastDeck!==sig){transmit(pc,{deck});ch.lastDeck=sig}
  }
 }
 function cast(client,id){
  if(!items.some(x=>x.uid===id&&x!==current()&&!played.has(id)))return
  if(votes.get(client)===id)votes.delete(client);else votes.set(client,id)
  publishQueue()
 }
 function remove(id){
  const i=items.findIndex(x=>x.uid===id&&x.suggested&&!x.approved)
  if(i>=0){items.splice(i,1);for(const [pc,k] of votes)if(k===id)votes.delete(pc);publishQueue()}
 }
 function download(item,e){
  if(!e.isTrusted||!bridge||guest||!keyOK(item.key))return
  item.approved=true
  if(['missing','accept','saved'].includes(item.state)){item.state='check';poll();return}
  item.state='loading';item.start=Date.now();say('')
  if(window.iskraRoomBridge)bridge.postMessage('download:'+item.key)
  else window.open(location.origin+'/download/'+item.key,'_blank')
  publishQueue();setTimeout(poll,500)
 }
 function results(client,rows,failed){
  const list=rows.filter(x=>keyOK(x.key)&&typeof x.title==='string').slice(0,10)
  options.set(client,list)
  if(client!=='host')return transmit(client,{found:list,failed:!!failed})
  showResults(list,failed)
 }
 function showResults(rows,failed){
  const out=$('results');out.replaceChildren()
  searching=false;$('suggest').querySelector('button').disabled=false
  say(failed?'Каталог не ответил. Повторите поиск.':rows.length?'':'Ничего не найдено')
  for(const r of rows){
   const title=[r.title,r.year].filter(Boolean).join(' · ')
   button(out,'＋  '+title,()=>{
    if(guest)send({propose:r.key});else propose('host',r.key)
    out.replaceChildren();$('findFilm').value=''
   },'В очередь · '+title)
  }
 }
 function propose(client,key){
  const r=options.get(client)?.find(x=>x.key===key)
  if(!r)return
  let x=items.find(x=>x.key===key)
  if(!x){
   if(items.length>=1500||items.filter(y=>y.suggested&&!y.approved).length>=32){
    if(client==='host')say('Очередь предложений заполнена.')
    else transmit(client,{notice:'Очередь предложений заполнена.'})
    return
   }
   x=add({...r,suggested:true,approved:client==='host',state:'check'})
   poll()
  }
  if(x!==current()&&!played.has(x.uid))votes.set(client,x.uid)
  const target=Math.floor(items.indexOf(x)/pageSize)
  if(client==='host')page=target
  else{
   channels.get(client).page=target
   transmit(client,{notice:'В очереди · '+x.title})
   say('Гость предлагает «'+x.title+'»')
   page=target
  }
  publishQueue()
 }
 $('suggest').onsubmit=e=>{
  e.preventDefault()
  const query=$('findFilm').value.trim()
  if(!running||query.length<2||searching)return
  searching=true;$('suggest').querySelector('button').disabled=true;$('results').replaceChildren();say('Ищем…')
  if(guest)send({find:query});else search('host',query)
  const token=++lastSearch
  setTimeout(()=>{if(token===lastSearch&&searching)showResults([],true)},16000)
 }
 $('findFilm').oninput=()=>{if(!$('findFilm').value){$('results').replaceChildren();say('')}}
 function search(pc,text){
  const q=typeof text==='string'?text.trim().slice(0,80):''
  if(!bridge||q.length<2||[...requests.values()].includes(pc))return
  if(pc!=='host'){
   const ch=channels.get(pc)
   if(!ch||Date.now()-ch.searchTime<1200)return transmit(pc,{found:[],failed:true})
   ch.searchTime=Date.now()
  }
  query('search',{query:q},pc)
 }
 function packet(pc,data){
  if(guest){
   if(data.deck&&Array.isArray(data.deck.rows)&&data.deck.rows.length<=pageSize)render(data.deck)
   if(Array.isArray(data.found))showResults(data.found.slice(0,10),data.failed)
   if(typeof data.notice==='string')say(data.notice)
  }else if(data.find)search(pc,data.find)
  else if(data.propose)propose(pc,data.propose)
  else if(Number.isInteger(data.vote))cast(pc,data.vote)
  else if(Number.isInteger(data.page)){channels.get(pc).page=data.page;publishQueue()}
 }
 function turn(n){if(guest)send({page:n});else{page=n;publishQueue()}}
 $('earlier').onclick=()=>turn(page-1);$('later').onclick=()=>turn(page+1)
 function next(){const x=winner();if(x)switchFile(x.file)}
 $('next').onclick=next
 function start(){
  if(guest)return
  items.length=0;files.clear();played.clear();votes.clear();waitingFiles.clear();lastDraw=''
  playlist.forEach((f,file)=>add({file,job:jobOf(f),title:clean(f),approved:true}))
  syncFiles();publishQueue()
  if(bridge){
   if(initial)receive({data:initial})
   else if(!playlist.length)query('init',{ids:[]})
   timer=setInterval(poll,2500)
  }
 }
 function switched(old){
  const prior=items.find(x=>x.file===old)
  if(prior)played.add(prior.uid)
  if(current())played.delete(current().uid)
  votes.clear();publishQueue()
 }
 if(bridge)bridge.addEventListener('message',receive)
 return {start,next,switched,packet,publish:publishQueue,
  prime(){query('init',{ids:playlist.map(jobOf).filter(Boolean)})},
  leave(pc){votes.delete(pc);options.delete(pc);publishQueue()},
  stop(){clearInterval(timer);requests.clear();batches.clear();options.clear();votes.clear()}
 }
}
