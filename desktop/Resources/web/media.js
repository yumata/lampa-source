// Audio, subtitles and chapter data. No local file paths or loopback secrets are persisted.
window.IskraMedia=(()=>{
 let storage,records={}
 const pending=new Map()
 function init(profile){
  storage=profile+'-tracks'
  try{records=JSON.parse(localStorage.getItem(storage))||{}}catch{records={}}
 }
 const read=key=>records[key]||{}
 function patch(key,fields){
  if(!key||!storage)return
  records[key]={...read(key),...fields,at:Date.now()}
  const keys=Object.keys(records).sort((a,b)=>records[a].at-records[b].at)
  // Evict unselected metadata before explicit choices.
  const selected=k=>Number(records[k].audio>=0||records[k].sub>=0)
  keys.sort((a,b)=>selected(a)-selected(b))
  while(keys.length>300)delete records[keys.shift()]
  while(keys.length){
   const data=JSON.stringify(records)
   if(data.length<1300000)try{localStorage.setItem(storage,data);return}catch{}
   if(keys.length<2)return
   delete records[keys.shift()]
  }
 }
 const torrentKey=(hash,n)=>/^[a-f0-9]{40}$/i.test(hash)&&+n>0?'t:'+hash.toLowerCase()+':'+Number(n):''
 function fileKey(m){return torrentKey(m.Hash,m.Index)||'d:'+m.ID}
 const ext=path=>String(path).match(/\.(mp4|m4v|mov|mkv|webm|avi|ts|m2ts)$/i)?.[1]?.toLowerCase()
 function torrentURL(hash,n,path){
  const base=window.iskraAudioBase
  return base&&torrentKey(hash,n)&&ext(path)?base+hash+'/'+Number(n)+'.'+ext(path):''
 }
 function localURL(m){
  const base=window.iskraAudioBase
  return m.State==='ready'&&base&&/^[A-Za-z0-9_-]{16}$/.test(m.ID)&&ext(m.Name)?new URL('../'+m.ID+'.'+ext(m.Name),base).href:''
 }
 function locationOf(m){return localURL(m)||torrentURL(m.Hash,m.Index,m.Name)}
 const langNames={ru:'Русский',rus:'Русский',en:'Английский',eng:'Английский',uk:'Украинский',ukr:'Украинский',ja:'Японский',jpn:'Японский',korean:'Корейский',ko:'Корейский',kor:'Корейский',fr:'Французский',fra:'Французский',fre:'Французский',deu:'Немецкий',ger:'Немецкий',de:'Немецкий',es:'Испанский',spa:'Испанский',ita:'Итальянский',chi:'Китайский',zho:'Китайский',zh:'Китайский',pol:'Польский',por:'Португальский',bel:'Белорусский',kaz:'Казахский',tur:'Турецкий'}
 function normalize(x){
  const text=t=>String(t||'').trim().slice(0,180)
  const type=text(x.codec_type||x.CodecType||x.type).toLowerCase()
  const tags=x.tags||x.Tags||{},flags=x.disposition||x.Disposition||{}
  const lang=text(tags.language||tags.Language||tags.LANGUAGE||x.language).toLowerCase()
  const title=text(tags.title||tags.Title||tags.TITLE||x.title||x.label)
  const codec=text(x.codec_name||x.CodecName||x.codec).toLowerCase()
  return {type,codec_name:codec,channels:+(x.channels||x.Channels)||0,Tags:{Language:lang,Title:title},
   forced:!!(+flags.forced||+flags.Forced||x.forced),sdh:!!(+flags.hearing_impaired||x.sdh),standard:!!(+flags.default||x.standard)}
 }
 function parse(raw){
  const rows=(raw.streams||raw.Streams||[]).slice(0,256).map(normalize)
  const audio=rows.filter(x=>x.type==='audio'),sub=rows.filter(x=>x.type==='subtitle')
  const chapters=(raw.chapters||[]).slice(0,100).map(x=>({start:+x.start_time,end:+x.end_time,title:String(x.tags?.title||x.tags?.TITLE||'').slice(0,80)}))
  return {audio,sub,chapters,duration:+raw.format?.duration||0}
 }
 function label(t,i){
  const lang=t.Tags?.Language||'',title=t.Tags?.Title||''
  const language=langNames[lang]||(!lang||lang==='und'?'':lang.toUpperCase())
  const flags=[t.forced&&!/forced/i.test(title)?'Только надписи':'',t.sdh&&!/sdh/i.test(title)?'SDH':'']
  const main=[language,title,...flags].filter(Boolean).join(' · ')||'Дорожка '+(i+1)
  const detail=['№ '+(i+1),t.codec_name?.toUpperCase(),({1:'моно',2:'стерео',6:'5.1',8:'7.1'})[t.channels]].filter(Boolean).join(' · ')
  return {main,detail,full:[main,detail].filter(Boolean).join(' · ')}
 }
 const graphic=t=>/pgs|dvd_subtitle|dvb_subtitle|xsub/.test(t.codec_name||'')
 async function load(key,url,force=false){
  const row=read(key)
  if(!force&&row.info&&(row.info.local||!url||url.includes('/voice/')))return row.info
  const token=key+(url?.includes('/voice/')?'stream':'local')
  if(pending.has(token))return pending.get(token)
  const probe=async()=>{
   const match=key.match(/^t:([a-f0-9]{40}):(\d+)$/)
   const local=!!url&&!url.includes('/voice/')
   const sources=[]
   if(match&&window.iskraEndpoint&&!local&&(!force||!url))sources.push([window.iskraEndpoint+'/ffp/'+match[1]+'/'+match[2],5000])
   if(url)sources.push([url+'?iskra=media',local?15000:29000])
   let error=0,partial
   for(const [path,timeout] of sources){
    try{
     const res=await fetch(path,{signal:AbortSignal.timeout(timeout),cache:'no-store',credentials:'omit'})
     if(!res.ok){error=res.status;continue}
     const info=parse(await res.json())
     if(!info.audio.length&&!info.sub.length&&(!info.duration||path!==url+'?iskra=media'))continue
     info.local=local
     if(url&&path!==url+'?iskra=media'&&(!info.audio.length||info.audio.every(t=>!t.Tags.Title&&!t.Tags.Language))){
      partial=info;continue
     }
     if(!read(key).info?.local||local)patch(key,{info})
     return info
    }catch{}
   }
   if(partial&&!row.info?.local){patch(key,{info:partial});return partial}
   if(row.info)return row.info
   throw Error(error===503?'Не удалось запустить FFprobe. Проверь установку FFmpeg.':'Файл пока не ответил. Повтори после буферизации.')
  }
  const task=probe().finally(()=>pending.delete(token))
  pending.set(token,task)
  return task
 }
 function release(hash){
  if(!hash)return []
  const prefix='t:'+hash.toLowerCase()+':'
  return Object.keys(records).filter(k=>k.startsWith(prefix)&&records[k].info).map(k=>records[k].info)
 }
 function preference(key,info=read(key).info){
  const row=read(key)
  return {audio:info?.audio?.[row.audio]?row.audio:-1,sub:info?.sub?.[row.sub]?row.sub:-1}
 }
 function chooser(out,key,info,{external=false,save=false,onchange=()=>{}}={}){
  out.replaceChildren()
  const panel=document.createElement('div');panel.className='languageFields'
  const pref=preference(key,info)
  for(const kind of ['audio','sub']){
   const tracks=info[kind],audio=kind==='audio'
   const labelNode=document.createElement('label')
   labelNode.textContent=audio?'Аудио':'Субтитры'
   const select=document.createElement('select')
   select.className=audio?'chooseVoice':'chooseSubtitle'
   select.setAttribute('aria-label',labelNode.textContent)
   select.add(new Option(tracks.length?(audio?'Автоматически':'Отключены'):'Нет в файле',-1))
   tracks.forEach((t,i)=>{
    const option=new Option(label(t,i).full+(graphic(t)?' · VLC':''),i)
    option.disabled=graphic(t);select.add(option)
   })
   select.value=pref[kind];select.disabled=!tracks.length||external
   select.onchange=()=>{patch(key,{[kind]:+select.value});onchange()}
   labelNode.append(select);panel.append(labelNode)
  }
  out.append(panel)
  const note=document.createElement('div');note.className='languageNote'
  note.textContent=external?'Для переключения в VLC открой «Звук → Аудиодорожка» или «Субтитры».':save?'Скачается весь файл. При просмотре в ISKRA включится выбранный перевод.':'Выбор запоминается для этого файла.'
  if(external){
   for(const [kind,name] of [['audio','Аудио'],['sub','Субтитры']]){
    const sel=panel.querySelector(kind==='audio'?'.chooseVoice':'.chooseSubtitle')
    sel.replaceWith(document.createTextNode(info[kind].map((t,i)=>label(t,i).main).join(', ')||'Нет в файле'))
   }
  }
  out.append(note)
 }
 function cueTime(value){
  const parts=value.replace(',','.').split(':').map(Number)
  return parts.reduce((n,x)=>n*60+x,0)
 }
 function unpack(raw,offset=0){
  const cues=[]
  for(const block of raw.replace(/\r/g,'').split(/\n[ \t]*\n/)){
   const lines=block.split('\n'),idx=lines.findIndex(x=>x.includes('-->'))
   if(idx<0)continue
   const match=lines[idx].match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+)/)
   if(!match)continue
   const body=lines.slice(idx+1).join('\n').replace(/<[^>]{0,80}>/g,'').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&').slice(0,1800)
   cues.push({start:cueTime(match[1])+offset,end:cueTime(match[2])+offset,body})
  }
  return cues
 }
 function captions(v,container,url,notify,signal){
  const overlay=document.createElement('div')
  overlay.className='iskraCaption';container.append(overlay)
  let chosen=-1,windowStart=-1,cues=[],extra='',request
  function clear(){
   request?.abort();windowStart=-1;chosen=-1;extra='';cues=[];overlay.textContent=''
   for(const t of Array.from(v.textTracks||[]))if(t.mode==='showing')t.mode='disabled'
  }
  async function update(){
   if(chosen<0&&!extra)return
   const at=v.currentTime
   if(!extra&&(windowStart<0||at<windowStart||at>windowStart+133)){
    request?.abort();const ctrl=request=new AbortController()
    const start=windowStart=Math.max(0,Math.floor(at/120)*120-6)
    try{
     const response=await fetch(url+'?iskra=captions&track='+chosen+'&from='+start,{signal:ctrl.signal})
     if(!response.ok)throw Error()
     const payload=await response.text()
     if(!ctrl.signal.aborted)cues=unpack(payload,start)
    }catch{if(!ctrl.signal.aborted){clear();notify('Субтитры не открылись. Выбери другую дорожку или файл SRT.')}return}
   }
   const text=cues.filter(c=>c.start<=v.currentTime&&c.end>v.currentTime).map(c=>c.body).join('\n')
   if(overlay.textContent!==text)overlay.textContent=text
  }
  for(const e of ['timeupdate','seeked','loadedmetadata'])v.addEventListener(e,update,{signal})
  signal.addEventListener('abort',()=>{request?.abort();overlay.remove()},{once:true})
  return {clear,get index(){return chosen},get external(){return extra},
   select(i){clear();chosen=i;update()},
   async file(f){if(!f||f.size>4*1024*1024)return notify('Выбери SRT или VTT до 4 МБ')
    const list=unpack(await f.text());if(!list.length)return notify('Не удалось прочитать файл SRT или VTT')
    clear();extra=f.name;cues=list;update()
   }}
 }
 return {init,read,patch,release,fileKey,torrentKey,localURL,torrentURL,locationOf,normalize,parse,label,graphic,load,preference,chooser,captions}
})()
