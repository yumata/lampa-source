// Pair with the active TV profile on the same LAN. Keys never go in a URL.
window.IskraDevices=(()=>{
 const utf8=new TextEncoder(),text=new TextDecoder()
 const json=JSON.stringify
 const parse=value=>JSON.parse(value,(key,v)=>{
  if(['__proto__','constructor','prototype'].includes(key))throw Error('field')
  return v
 })
 function encode(bytes){
  let s=''
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(s)
 }
 const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 const check=id=>typeof id==='string'&&/^[a-zA-Z0-9+/]{43}=$/.test(id)&&encode(decode(id))===id
 const random=()=>encode(nacl.randomBytes(24))
 const digest=s=>nacl.hash(utf8.encode(s))
 const pin=(client,host,challenge)=>String(new DataView(digest(json([client,host,challenge])).buffer).getUint32(0)%1000000).padStart(6,'0')
 const address=raw=>{
  const match=String(raw).trim().match(/^(?:http:\/\/)?((?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3})(?::18765)?\/?(?:#pair)?$/)
  if(!match||match[1].split('.').length!==4||match[1].split('.').some(n=>+n>255||String(+n)!==n))throw Error('address')
  return 'http://'+match[1]+':18765'
 }
 const validate=data=>{
  for(const k of ['seen','later','skip','lists','shows','following','actors','positions','history','prefs','boards','playlists']){
   if(!data[k]||typeof data[k]!=='object'||Array.isArray(data[k]))throw Error('data')
  }
  if(!Array.isArray(data.prefs.filters)||typeof data.prefs.name!=='string'||Object.values(data.playlists).some(l=>typeof l?.name!=='string'||!Array.isArray(l.items)))throw Error('data')
  if(utf8.encode(json(data)).length>1000000)throw Error('limit')
  return data
 }
 function init({key,open,snapshot,merge,apply}){
  const tv=window.iskraPlatform==='tv'&&location.origin==='http://localhost:8181'&&!new URLSearchParams(location.search).has('tv')
  const store=key+'-devices',baseKey=store+'-base'
  let cfg=JSON.parse(localStorage.getItem(store)||'{}'),keys,me
  const save=()=>localStorage.setItem(store,json(cfg))
  function identity(){
   if(keys)return
   keys=cfg.secret?nacl.box.keyPair.fromSecretKey(decode(cfg.secret)):nacl.box.keyPair()
   me=encode(keys.publicKey)
   cfg.secret=encode(keys.secretKey);cfg.peers ||= {};save()
  }
  function seal(id,payload){
   const nonce=nacl.randomBytes(nacl.box.nonceLength)
   const box=nacl.box(utf8.encode(json(payload)),nonce,decode(id),keys.secretKey)
   return {id:me,nonce:encode(nonce),box:encode(box)}
  }
  function unseal(packet){
   const raw=nacl.box.open(decode(packet.box),decode(packet.nonce),decode(packet.id),keys.secretKey)
   if(!raw)throw Error('key')
   return parse(text.decode(raw))
  }
  let host='',panel=null,pending=null,until=0,clock=0
  const challenges=new Map()
  const visible=()=>panel?.isConnected&&panel.closest('dialog')?.open
  function pairing(){return visible()&&Date.now()<until}
  // One live challenge per device. Encrypted replies bind to the exact request.
  window.iskraHandle=body=>{
   try{
    if(!tv||!host||typeof body!=='string'||body.length>1500000)return {error:'closed'}
    const req=parse(body),id=req.id,now=Date.now()
    if(!check(id)||id===me)return {error:'id'}
    const known=Object.hasOwn(cfg.peers,id)
    if(!known&&!pairing())return {error:'closed'}
    for(const [k,v] of challenges)if(now>v.expires)challenges.delete(k)
    if(req.hello){
     if(!known&&(pending||challenges.size>=32))return {error:'busy'}
     const challenge=random()
     challenges.set(id,{challenge,expires:now+120000})
     return {id:me,challenge,known}
    }
    const current=challenges.get(id)
    if(!current)return {error:'expired'}
    const msg=unseal(req)
    if(msg.challenge!==current.challenge)return {error:'expired'}
    const answer=value=>{
     const next=random()
     challenges.set(id,{challenge:next,expires:now+120000})
     return seal(id,{...value,reply:msg.challenge,next})
    }
    if(!known){
     if(!pending&&msg.op==='pair'){
      pending={id,code:pin(id,me,msg.challenge)}
      drawHost()
     }
     return answer({status:pending?.id===id?'wait':'closed'})
    }
    if(msg.op==='pair')return answer({status:'ok'})
    if(!['read','write'].includes(msg.op))return {error:'bad'}
    const local=validate(snapshot()),rev=encode(digest(json(local)))
    if(msg.op==='read')return answer({rev,data:rev===msg.rev?null:local})
    if(msg.rev!==rev)return answer({status:'stale'})
    validate(msg.data)
    apply(msg.data)
    return answer({status:'ok'})
   }catch(e){return {error:e.message==='limit'?'limit':'bad'}}
  }
  function stopPair(){
   pending=null;until=0;clearTimeout(clock)
   for(const id of challenges.keys())if(!Object.hasOwn(cfg.peers,id))challenges.delete(id)
  }
  function invite(){
   stopPair();until=Date.now()+120000
   clock=setTimeout(()=>{stopPair();if(visible())drawHost()},120000)
   drawHost()
  }
  function button(label,fn,primary=false){
   const b=document.createElement('button')
   b.type='button';b.className=primary?'primary':'secondary';b.textContent=label
   b.onclick=fn;return b
  }
  function add(tag,value,parent=panel){
   const el=document.createElement(tag);el.textContent=value;parent.appendChild(el);return el
  }
  function drawHost(){
   panel.replaceChildren()
   if(!host){
    add('p','Подключите телефон или компьютер в домашней сети. История, оценки, плейлисты и прогресс будут общими.')
    panel.appendChild(button('Включить и показать QR',()=>{
     const result=prompt('ISKRA:start','')
     if(result===null)return
     if(!result){add('p','Проверьте подключение телевизора к Wi-Fi или кабелю.');return}
     host=address(result);invite()
    },true))
   }else if(pending){
    add('p','Совпадает код на обоих экранах?')
    add('strong',pending.code).className='pairPin'
    add('p','Устройство сможет читать и изменять этот профиль.')
    const id=pending.id
    const reject=button('Отклонить',()=>{stopPair();drawHost()})
    panel.appendChild(reject)
    panel.appendChild(button('Разрешить',()=>{
     if(id!==pending?.id||!pairing())return
     cfg.peers[id]=Date.now();save();stopPair();drawHost()
    },true))
    reject.focus()
    return
   }else if(pairing()){
    const link=host+'/#pair',qr=qrcode(0,'M')
    qr.addData(link);qr.make()
    const row=add('div','');row.className='pairRow'
    const img=add('div','',row);img.innerHTML=qr.createImgTag(6,24,'Открыть ISKRA')
    const how=add('div','',row)
    add('p','Сканируйте камерой или откройте в браузере',how)
    add('b',host,how)
    add('p','В приложении выберите значок телефона и введите IP',how)
    add('b',new URL(host).hostname,how)
    add('small','Запросы принимаются 2 минуты',how)
    panel.appendChild(button('Закончить подключение',()=>{stopPair();drawHost()}))
   }else{
    add('p','Синхронизация включена · '+host)
    panel.appendChild(button('Показать QR',invite,true))
   }
   for(const id of Object.keys(cfg.peers)){
    const row=add('div','');row.className='pairPeer'
    add('span','Устройство '+id.slice(0,6)+' · '+new Date(cfg.peers[id]).toLocaleDateString('ru'),row)
    row.appendChild(button('Отключить',()=>{delete cfg.peers[id];challenges.delete(id);save();drawHost()}))
   }
   if(host)panel.appendChild(button('Выключить доступ',()=>{
    host='';stopPair();challenges.clear();prompt('ISKRA:stop','');drawHost()
   }))
  }
  let active=false,epoch=0,status='',timer,progress
  const message=s=>{status=s;if(progress?.isConnected)progress.textContent=s}
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function connect(url){
   if(active)return
   const serial=epoch
   active=true
   clearTimeout(timer)
   try{
    url=address(url)
    identity()
    const first=!cfg.host
    const guard=()=>{if(serial!==epoch||first&&!cfg.host&&!visible())throw Error('cancel')}
    async function send(data){
     guard()
     const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000)
     try{
      const r=await fetch(url+'/sync',{method:'POST',headers:{'Content-Type':'text/plain'},body:json(data),signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'})
      if(!r.ok)throw Error('offline')
      const result=await r.json()
      guard()
      if(result.error)throw Error(result.error)
      return result
     }finally{clearTimeout(timeout)}
    }
    if(first)message('Подключаемся к телевизору…')
    const hello=await send({id:me,hello:true}),id=hello.id
    if(!check(id)||id===me||!hello.challenge||cfg.host&&cfg.host!==id)throw Error('changed')
    let challenge=hello.challenge
    async function request(fields){
     const reply=await send(seal(id,{...fields,challenge}))
     if(reply.id!==id)throw Error('key')
     const res=unseal(reply)
     if(res.reply!==challenge||!res.next)throw Error('key')
     challenge=res.next
     return res
    }
    if(!hello.known){
     if(!first)throw Error('closed')
     const code=pin(me,id,challenge),deadline=Date.now()+120000
     message('Сверьте код на телевизоре · '+code)
     for(;;){
      const response=await request({op:'pair'})
      if(response.status==='ok')break
      if(response.status!=='wait'||Date.now()>deadline)throw Error('closed')
      await wait(1600)
     }
    }
    const base=JSON.parse(localStorage.getItem(baseKey)||'{}')
    const rev=base.prefs?encode(digest(json(base))):''
    for(let i=0;i<3;i++){
     const r=await request({op:'read',rev}),theirs=validate(r.data||base),mine=validate(snapshot())
     const combined=merge(base,mine,theirs)
     if(!base.prefs)combined.prefs=theirs.prefs
     validate(combined)
     if(json(combined)!==json(theirs)){
      const w=await request({op:'write',data:combined,rev:r.rev})
      if(w.status==='stale')continue
      if(w.status!=='ok')throw Error('offline')
     }
     guard()
     const latest=snapshot(),final=merge(mine,latest,combined)
     if(json(latest)!==json(final))apply(final)
     if(json(base)!==json(combined))localStorage.setItem(baseKey,json(combined))
     cfg.host=id;cfg.url=url;save()
     message('Обновлено в '+new Date().toLocaleTimeString('ru'))
     if(first&&visible())drawClient()
     return
    }
    throw Error('busy')
   }catch(e){
    if(serial!==epoch)return
    message(({closed:'Нет доступа. Откройте QR на ТВ и подключитесь заново.',expired:'Запрос истёк или отклонён.',changed:'Профиль ТВ изменился. Отключите устройство и свяжите заново.',address:'Введите IP телевизора из домашней сети.',busy:'Телевизор занят. Повторите через минуту.',limit:'Профиль больше 1 МБ. Обмен приостановлен.',QuotaExceededError:'Закончилось место в хранилище.'})[e.name==='QuotaExceededError'?e.name:e.message]||'Нет связи. Проверьте адрес и доступ к домашней сети.')
   }finally{
    active=false
    if(cfg.host&&serial===epoch)schedule()
   }
  }
  function schedule(){
   clearTimeout(timer)
   if(!document.hidden&&cfg.host)timer=setTimeout(()=>connect(cfg.url),12000)
  }
  function drawClient(){
   panel.replaceChildren()
   add('p','История, оценки, плейлисты и прогресс объединятся с профилем телевизора.')
   if(cfg.host){
    add('b',new URL(cfg.url).hostname+' · Устройство '+me.slice(0,6))
    panel.appendChild(button('Обновить',()=>{if(!active){message('Синхронизация…');connect(cfg.url)}},true))
    panel.appendChild(button('Отключить',()=>{
     ++epoch;clearTimeout(timer);cfg={};keys=me=null;status=''
     localStorage.removeItem(store);localStorage.removeItem(baseKey)
     identity();drawClient()
    }))
   }else{
    const field=add('input','')
    field.className='clubField';field.placeholder='IP телевизора · 192.168.1.10'
    field.setAttribute('aria-label','IP телевизора')
    if(window.iskraHome)field.value=location.hostname
    const start=button('Подключить',async()=>{
     if(active)return
     start.disabled=true
     try{await connect(address(field.value))}catch{message('Введите IP телевизора из домашней сети.')}
     finally{start.disabled=false}
    },true)
    field.onkeydown=e=>{if(e.key==='Enter')start.click()}
    panel.appendChild(start)
   }
   progress=add('p',status);progress.className='pairStatus';progress.setAttribute('role','status')
  }
  function show(){
   identity()
   panel=open('<div class="devicePanel"></div>').querySelector('.devicePanel')
   panel.closest('dialog').addEventListener('close',()=>{stopPair();if(!cfg.host)epoch++},{once:true})
   if(tv)drawHost();else drawClient()
  }
  if(!tv){
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cfg.host)connect(cfg.url);else clearTimeout(timer)})
   if(cfg.host)setTimeout(()=>{if(cfg.host)connect(cfg.url)},1800)
   if(window.iskraHome&&!cfg.host)setTimeout(()=>{if(!document.querySelector('dialog[open]'))show()},1800)
  }
  return {show}
 }
 return {init}
})()
