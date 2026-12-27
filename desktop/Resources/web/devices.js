// Pair with the active PC or TV profile on the same LAN. Keys never go in a URL.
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
 // Merge against the last acknowledged state. Resolve item edits individually
 // so adding different movies to one playlist on two devices preserves both.
 function merge(base,mine,theirs,id){
  const equal=(a,b)=>json(a)===json(b)
  const index=list=>Object.fromEntries((list?.items||[]).map(c=>[id(c),c]))
  function records(a={},b={},c={},section=''){
   const out=Object.create(null)
   for(const k of new Set([...Object.keys(c),...Object.keys(b)])){
    if(['__proto__','prototype','constructor'].includes(k))continue
    const local=Object.hasOwn(b,k)?b[k]:undefined,remote=Object.hasOwn(c,k)?c[k]:undefined
    let value=equal(local,a[k])?remote:local
    if(local&&remote){
     if(section==='positions'&&local.updated<remote.updated)value=remote
     if((section==='playlists'||section==='boards')&&!equal(local,a[k])&&!equal(remote,a[k])&&!equal(local,remote)){
      value=records(a[k],local,remote)
      if(section==='playlists')value.items=Object.values(records(index(a[k]),index(local),index(remote)))
      else value.scores=records(a[k]?.scores,local.scores,remote.scores)
     }
    }
    if(value!==undefined)out[k]=value
   }
   return out
  }
  const merged={}
  for(const section of Object.keys(mine))merged[section]=records(base[section],mine[section],theirs[section],section)
  return merged
 }

 function init({key,open,snapshot,merge,apply}){
  const tv=window.iskraPlatform==='tv'&&location.origin==='http://localhost:8181'&&!new URLSearchParams(location.search).has('tv')
  const pc=!!window.iskraDeviceHost&&!!window.chrome?.webview&&location.origin==='http://localhost:8181'
  const fromPC=window.iskraHomeKind==='pc',homeProfile=fromPC?'профилем на ПК':'профилем телевизора'
  const clientName=/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)?'iPad':/Android/.test(navigator.userAgent)?'Android':pc?'ПК':'Браузер'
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
    if(!(tv||pc)||!host||typeof body!=='string'||body.length>1500000)return {error:'closed'}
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
      pending={id,code:pin(id,me,msg.challenge),name:['iPhone','iPad','Android','ПК','Браузер'].includes(msg.name)?msg.name:'Устройство'}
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
   clock=setTimeout(()=>{stopPair();if(pc&&!Object.keys(cfg.peers).length)endHosting();redraw()},120000)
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
  const manual=fn=>button('Подключиться по IP',fn)
  let mode='host',networks=null,starting=false,startTimer=0,notice='',selectedIP=''
  const nativeMessage=s=>window.chrome.webview.postMessage('devices:'+s)
  const redraw=()=>{if(visible()&&mode==='host')drawHost()}
  function setHost(url){
   host=url
   document.querySelector('#cinema .tools [data-go=devices]')?.classList.toggle('sharing',!!host)
  }
  function endHosting(){
   stopPair();challenges.clear();setHost('')
   if(pc)nativeMessage('stop')
   else prompt('ISKRA:stop','')
  }
  if(pc)window.chrome.webview.addEventListener('message',({data})=>{
   if(!data?.devices)return
   const {devices:event,value}=data
   if(event==='networks'){
    networks=Object.entries(value||{})
    redraw()
    return
   }
   if(!['ready','failed','unavailable','stopped'].includes(event))return
   const wanted=starting&&visible()&&mode==='host'
   clearTimeout(startTimer);starting=false
   if(event==='ready'){
    if(!wanted){nativeMessage('stop');return}
    setHost(value)
    invite()
    return
   }
   setHost('');stopPair();challenges.clear()
   notice=event==='failed'?'Нет связи. Проверьте домашнюю сеть и доступность порта 18765.':
          event==='unavailable'?'Сеть изменилась. Обновите список и попробуйте ещё раз.':''
   redraw()
  })
  function startDesktop(ip){
   if(starting||host||!ip)return
   starting=true;notice=''
   startTimer=setTimeout(()=>{
    if(!starting)return
    starting=false;notice='Не удалось открыть доступ. Повторите попытку.'
    nativeMessage('stop');redraw()
   },12000)
   window.open(location.origin+'/devices/open/'+ip,'_blank')
   redraw()
  }
  function drawDesktop(){
   add('p','Телефон и ПК должны быть в одной домашней сети.')
   if(starting){
    add('p','Открываем доступ…').setAttribute('role','status')
    return
   }
   if(networks===null){
    add('p','Проверяем подключение…')
    return
   }
   if(notice)add('p',notice).className='pairStatus'
   if(networks.length>0){
    if(!networks.some(([ip])=>ip===selectedIP))selectedIP=networks[0][0]
    if(networks.length>1){
     const adapter=add('select','')
     adapter.setAttribute('aria-label','Домашняя сеть')
     for(const [ip,name] of networks)adapter.add(new Option(name+' · '+ip,ip))
     adapter.value=selectedIP;adapter.onchange=()=>{selectedIP=adapter.value}
    }
    if(cfg.host)add('p','Этот профиль уже связан с другим устройством. Изменения появятся на обоих.')
    const start=button('Показать QR',()=>startDesktop(selectedIP),true)
    start.dataset.pair='start';panel.appendChild(start)
   }else{
    add('p','Нет домашней сети. Подключите ПК к роутеру по Wi-Fi или кабелю.').className='pairStatus'
   }
   if(!networks.length||notice)panel.appendChild(button('Обновить сети',()=>{notice='';nativeMessage('networks')}))
   const client=manual(()=>{mode='client';drawClient()})
   if(cfg.host)client.textContent='Управлять подключением'
   panel.appendChild(client)
   if(networks.length)add('small','Веб-версия будет доступна в этой сети до отключения или выхода из ISKRA. Доступ к профилю нужно подтвердить.').className='pairNote'
  }
  function drawHost(){
   panel.replaceChildren()
   if(!host){
    if(pc)drawDesktop()
    else{
     add('p','Подключите телефон или компьютер в домашней сети. История, оценки, плейлисты и прогресс будут общими.')
     panel.appendChild(button('Включить и показать QR',()=>{
      const result=prompt('ISKRA:start','')
      if(result===null)return
      if(!result){add('p','Проверьте подключение телевизора к Wi-Fi или кабелю.');return}
      setHost(address(result));invite()
     },true))
    }
   }else if(pending){
    add('p','Совпадает код на обоих экранах?')
    add('strong',pending.code).className='pairPin'
    add('p',pending.name+' сможет читать и изменять этот профиль.')
    const id=pending.id
    const reject=button('Отклонить',()=>{stopPair();drawHost()})
    panel.appendChild(reject)
    panel.appendChild(button('Разрешить',()=>{
     if(id!==pending?.id||!pairing())return
     cfg.peers[id]={date:Date.now(),name:pending.name}
     save();stopPair();drawHost()
    },true))
    reject.focus()
    return
   }else if(pairing()){
    const qr=qrcode(0,'M')
    qr.addData(host+'/#pair');qr.make()
    const row=add('div','');row.className='pairRow'
    const img=add('div','',row);img.innerHTML=qr.createImgTag(7,28,'Открыть ISKRA')
    const how=add('div','',row)
    if(pc){
     add('b','Откройте камеру на телефоне',how)
     add('p','Сканируйте QR, нажмите «Подключить» и сверьте код на обоих экранах.',how)
     add('small','Адрес для браузера',how)
     add('b',host,how).className='pairAddress'
    }else{
     add('p','Сканируйте камерой или откройте в браузере',how)
     add('b',host,how)
     add('p','В приложении выберите значок телефона и введите IP',how)
     add('b',new URL(host).hostname,how)
    }
    add('small','На подключение есть 2 минуты',how)
    if(pc){
     const more=add('details','')
     add('summary','Не открывается на iPhone?',more)
     add('p','Откройте адрес в Safari. Проверьте, что оба устройства подключены к одному роутеру без гостевого режима. Если Windows спросит о LampaRoom, разрешите доступ только в доверенной частной сети.',more)
    }
    if(!pc||Object.keys(cfg.peers).length)panel.appendChild(button('Закончить подключение',()=>{stopPair();drawHost()}))
   }else{
    add('p','Синхронизация включена').className='pairStatus'
    add('b',host).className='pairAddress'
    panel.appendChild(button('Показать QR',invite,true))
   }
   for(const [id,peer] of Object.entries(cfg.peers)){
    const row=add('div','');row.className='pairPeer'
    add('span',(peer.name||'Устройство')+' · '+id.slice(0,6)+' · '+new Date(peer.date||peer).toLocaleDateString('ru'),row)
    row.appendChild(button('Отключить',()=>{delete cfg.peers[id];challenges.delete(id);save();drawHost()}))
   }
   if(host)panel.appendChild(button('Выключить доступ',()=>{
    endHosting()
    if(!pc)drawHost()
   }))
  }

  let active=false,epoch=0,status='',timer,progress
  let pinLabel
  const message=(s,code)=>{
   status=s;pinLabel?.remove();pinLabel=null
   if(!progress?.isConnected)return
   progress.textContent=s
   if(code){pinLabel=add('strong',code);pinLabel.className='pairPin'}
  }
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
    if(first)message('Подключаемся…')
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
     message(fromPC?'Сверьте код и нажмите «Разрешить» на ПК':'Сверьте код на втором экране',code)
     for(;;){
      const response=await request({op:'pair',name:clientName})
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
     if(cfg.host!==id||cfg.url!==url){cfg.host=id;cfg.url=url;save()}
     message('Обновлено в '+new Date().toLocaleTimeString('ru'))
     if(first&&visible())drawClient()
     return
    }
    throw Error('busy')
   }catch(e){
    if(serial!==epoch)return
    message(({closed:'Нет доступа. Откройте QR ещё раз и повторите подключение.',expired:'Запрос истёк или отклонён.',changed:'Выбран другой профиль. Отключите устройство и свяжите заново.',address:'Введите IP из домашней сети.',busy:'Устройство занято. Повторите через минуту.',limit:'Профиль больше 1 МБ. Обмен приостановлен.',QuotaExceededError:'Закончилось место в хранилище.'})[e.name==='QuotaExceededError'?e.name:e.message]||'Нет связи. Проверьте адрес и доступ к домашней сети.')
   }finally{
    active=false
    if(cfg.host&&serial===epoch)schedule()
   }
  }
  function schedule(delay=12000){
   clearTimeout(timer)
   if(!document.hidden&&cfg.host)timer=setTimeout(()=>connect(cfg.url),delay)
  }
  function drawClient(){
   panel.replaceChildren();pinLabel=null
   const direct=!!window.iskraHome
   if(cfg.host){
    add('p','Подключено · '+new URL(cfg.url).hostname)
    add('small',clientName+' · '+me.slice(0,6)).className='pairNote'
    panel.appendChild(button('Обновить',()=>{if(!active){message('Синхронизация…');connect(cfg.url)}},true))
    panel.appendChild(button('Отключить',()=>{
     ++epoch;clearTimeout(timer);status=''
     localStorage.removeItem(baseKey)
     if(pc){
      delete cfg.host;delete cfg.url;save()
     }else{
      cfg={};keys=me=null;localStorage.removeItem(store);identity()
     }
     drawClient()
    }))
   }else{
    add('p','История, оценки, плейлисты и прогресс объединятся с '+(direct?homeProfile:'выбранным профилем')+'.')
    let field
    if(direct){
     add('b',(fromPC?'Компьютер':'Телевизор')+' · '+location.hostname).className='pairAddress'
    }else{
     field=add('input','')
     field.className='clubField';field.placeholder='IP устройства · 192.168.1.10'
     field.setAttribute('aria-label','IP устройства')
    }
    const start=button('Подключить',async()=>{
     if(active)return
     start.disabled=true
     try{await connect(address(direct?location.origin:field.value))}catch{message('Введите IP из домашней сети.')}
     finally{start.disabled=false}
    },true)
    if(field)field.onkeydown=e=>{if(e.key==='Enter')start.click()}
    panel.appendChild(start)
   }
   if(pc)panel.appendChild(button('Назад',()=>{if(!cfg.host)epoch++;mode='host';drawHost()}))
   progress=add('p',status);progress.className='pairStatus';progress.setAttribute('role','status')
  }
  function show(){
   identity()
   mode=pc||tv?'host':'client'
   panel=open('<div class="devicePanel"></div>').querySelector('.devicePanel')
   panel.closest('dialog').addEventListener('close',()=>{
    stopPair()
    if(!cfg.host){epoch++;status=''}
    if(pc&&starting){clearTimeout(startTimer);starting=false;nativeMessage('stop')}
    if(pc&&host&&!Object.keys(cfg.peers).length)endHosting()
   },{once:true})
   if(pc&&!host){networks=null;notice='';nativeMessage('networks')}
   if(mode==='host')drawHost();else drawClient()
  }

  if(!tv){
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cfg.host)connect(cfg.url);else clearTimeout(timer)})
   if(cfg.host)schedule(1500)
   if(window.iskraHome&&!cfg.host)setTimeout(()=>{if(!document.querySelector('dialog[open]'))show()},1800)
  }
  return {show,edited(){if(!active&&cfg.host)schedule(650)}}
 }
 return {init,merge}
})()
