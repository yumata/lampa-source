// LAN and WebRTC share one profile protocol. Keys never go in a URL.
window.IskraDevices=(()=>{
 const utf8=new TextEncoder(),text=new TextDecoder()
 const json=JSON.stringify
 const parse=value=>JSON.parse(value,(key,v)=>{
  if(['__proto__','constructor','prototype'].includes(key))throw Error('field')
  return v
 })
 function encode(bytes){
  if(bytes.toBase64)return bytes.toBase64()
  let s=''
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(s)
 }
 const decode=s=>{
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s)
  const raw=atob(s),data=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i)
  return data
 }
 const check=id=>typeof id==='string'&&/^[a-zA-Z0-9+/]{43}=$/.test(id)&&encode(decode(id))===id
 const random=()=>encode(nacl.randomBytes(24))
 const digest=s=>nacl.hash(utf8.encode(s))
 const pin=(client,host,challenge)=>String(new DataView(digest(json([client,host,challenge])).buffer).getUint32(0)%1000000).padStart(6,'0')
 const address=raw=>{
  const url=window.IskraAddress.home(raw,true)
  if(!url)throw Error('address')
  return url
 }
 async function exchange(url,body){
  if(address(url)!==url)throw Error('address')
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000)
  try{
   const r=await fetch(url+'/sync',{method:'POST',headers:{'Content-Type':'text/plain'},body:json(body),signal:controller.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'})
   if(!r.ok)throw Error('offline')
   return parse(await r.text())
  }finally{clearTimeout(timeout)}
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

 function init({key,open,snapshot,merge,apply,hashOf,releaseLink}){
  const tv=window.iskraPlatform==='tv'&&location.origin==='http://localhost:8181'&&!new URLSearchParams(location.search).has('tv')
  const cross=!!window.iskraCross
  const pc=cross||!!window.iskraDeviceHost&&!!window.chrome?.webview&&location.origin==='http://localhost:8181'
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
    if(req.watch)return !peerHost()&&body.length<=8192?media.local(req):{error:'closed'}
    const known=Object.hasOwn(cfg.peers,id)
    if(!known&&!pairing())return {error:'closed'}
    for(const [k,v] of challenges)if(now>v.expires)challenges.delete(k)
    if(req.hello){
     if(!known&&(pending||challenges.size>=32))return {error:'busy'}
     if(!known)pairStep(2)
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
    if(msg.op==='read'){
     const playback=sameMode(cfg.peers[id])?{device:pc?'ПК':'ТВ',state:!cfg.peers[id].watch?'permission':window.iskraEndpoint?'ready':'server'}:null
     return answer({rev,data:rev===msg.rev?null:local,playback})
    }
    if(msg.rev!==rev)return answer({status:'stale'})
    validate(msg.data)
    apply(msg.data)
    return answer({status:'ok'})
   }catch(e){return {error:e.message==='limit'?'limit':'bad'}}
  }
  let lookup,shortCode='',countdown,stage=0
  function pairStep(next){
   if(!pairing()||pending||next<stage)return
   stage=next
   const label=panel.querySelector('.pairProgress')
   if(label){
    label.dataset.step=String(next)
    label.textContent=next===2?'Устройство на связи':next===1?'Ссылка открыта. Проверьте подключение на телефоне.':
     peerHost()?'Ждём подключения телефона':'Сервер запущен · Ждём телефон'
   }
  }
  function tick(){
   const label=panel?.querySelector('[data-pair-time]')
   if(!label)return
   const seconds=Math.max(0,Math.ceil((until-Date.now())/1000))
   label.textContent=(peerHost()?'Интернет':'Wi-Fi')+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  }
  function stopPair(){
   lookup?.close();lookup=null;shortCode=''
   pending=null;until=0;stage=0;clearTimeout(clock);clearInterval(countdown)
   for(const id of challenges.keys())if(!Object.hasOwn(cfg.peers,id))challenges.delete(id)
  }
  function invite(){
   const ttl=300000
   stopPair();until=Date.now()+ttl
   countdown=setInterval(tick,1000)
   if(peerHost())lookup=direct.invite(cfg.code,code=>{
    shortCode=code
    const target=panel?.querySelector('[data-short-code]')
    if(target){
     target.textContent=code?direct.format(code):''
     target.parentElement.hidden=!code
    }
   })
   clock=setTimeout(()=>{
    stopPair()
    if(!Object.values(cfg.peers).some(sameMode)){
     endHosting()
     notice='Срок действия QR истёк. Выберите способ подключения ещё раз.'
    }
    redraw()
   },ttl)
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
  const nativeMessage=s=>!cross&&window.chrome.webview.postMessage('devices:'+s)
  const redraw=()=>{if(visible()&&mode==='host')drawHost()}
  function setHost(url){
   host=url
   document.querySelector('#cinema .tools [data-go=devices]')?.classList.toggle('sharing',!!host)
  }
  function endHosting(switching=false){
   const mobile=peerHost()
   stopPair();challenges.clear();media.revoke();setHost('')
   if(mobile){
    mobileHost?.close();mobileHost=null;mobileState='';awaitInvite=false
    if(!switching&&paired()){cfg.mobileAuto=false;auto=false;save()}
    if(pc&&!cross&&!networks)nativeMessage('networks')
    redraw();return
   }
   if(pc)nativeMessage('stop')
   else prompt('ISKRA:stop','')
  }
  if(pc&&!cross)window.chrome.webview.addEventListener('message',({data})=>{
   if(!data?.devices)return
   const {devices:event,value}=data
   if(event==='networks'){
    networks=Object.entries(value||{})
    if(!networks.some(([ip])=>ip===selectedIP))selectedIP=networks[0]?.[0]||''
    if(!pending)redraw()
    return
   }
   if(peerHost()){if(event==='ready')nativeMessage('stop');return}
   if(event==='page'){if(host)pairStep(1);return}
   if(!['ready','failed','bindFailed','unavailable','stopped'].includes(event))return
   const wanted=starting&&visible()&&mode==='host'
   clearTimeout(startTimer);starting=false
   if(event==='ready'){
    if(!wanted){nativeMessage('stop');return}
    setHost(value)
    invite()
    return
   }
   setHost('');stopPair();challenges.clear()
   if(event!=='stopped')notice=event==='bindFailed'?'Не удалось открыть порт 18765. Закройте вторую копию ISKRA или выберите «Через интернет».':
    event==='unavailable'?'Сеть изменилась. Обновите список и попробуйте ещё раз.':
    'Сервер Wi-Fi не запустился или остановился. Повторите запуск.'
   redraw()
  })
  function startDesktop(ip){
   if(starting||!ip)return
   if(peerHost())endHosting(true)
   if(host)return
   starting=true;notice=''
   startTimer=setTimeout(()=>{
    if(!starting)return
    starting=false;notice='Не удалось открыть доступ. Повторите попытку.'
    nativeMessage('stop');redraw()
   },12000)
   window.open(location.origin+'/devices/open/'+ip,'_blank')
   redraw()
  }
  const direct=window.IskraLink
  const web=!!window.iskraPWA
  const mobileSite=web||window.iskraPlatform==='phone'||window.iskraPlatform==='tv'&&location.protocol==='https:'
  // Bind the QR and the typed code to the host identity before sending any profile data.
  const publicCode=id=>[...digest(id).subarray(0,8)].map(n=>n.toString(16).padStart(2,'0')).join('')
  const peerHost=()=>direct.known(host)
  const paired=()=>Object.values(cfg.peers||{}).some(p=>p.mobile)
  let mobileHost,mobileState='',awaitInvite=false,auto=cfg.mobileAuto!==false
  const channel=direct.client(()=>{if(!active&&cfg.host)schedule(150)})
  const sameMode=peer=>!!host&&!!peer&&!!peer.mobile===peerHost()
  const linkedTarget=()=>cfg.host&&cfg.url?{id:cfg.host,url:cfg.url}:null
  const media=window.IskraMediaLink.init({
   direct,encode,decode,random,parse,check,seal,unseal,hashOf,releaseLink,
   me:()=>me,target:linkedTarget,exchange,
   allowed:id=>sameMode(cfg.peers?.[id])&&cfg.peers[id].watch===true
  })
  function watchPermission(parent,checked,change){
   const label=add('label','',parent);label.className='pairAuto watchGrant'
   const input=add('input','',label);input.type='checkbox';input.checked=checked
   label.append(document.createTextNode('Разрешить просмотр через '+(tv?'ТВ':'ПК')))
   if(change)input.onchange=()=>change(input.checked)
   return input
  }
  function enableMobile(invitation){
   if(host||starting)return
   identity();notice=''
   cfg.code=publicCode(me)
   setHost('p2p:'+cfg.code)
   awaitInvite=invitation
   mobileHost=direct.listen(cfg.code,body=>window.iskraHandle(body),value=>{
    mobileState=value
    if(value==='ready'&&awaitInvite&&visible()){
     awaitInvite=false;invite()
    }else redraw()
   },media.receive)
  }
  function wifiOption(){
   if(cross||pc&&!networks?.length)return
   if(pc&&networks.length>1){
    const adapter=add('select','')
    adapter.setAttribute('aria-label','Домашняя сеть')
    for(const [ip,name] of networks)adapter.add(new Option(name+' · '+ip,ip))
    adapter.value=selectedIP;adapter.onchange=()=>{selectedIP=adapter.value}
   }
   const wifi=button('QR по Wi-Fi',()=>{
    if(pc)return startDesktop(selectedIP)
    const result=prompt('ISKRA:start','')
    if(result===null)return
    if(!result){add('p','Проверьте соединение ТВ с роутером.');return}
    if(peerHost())endHosting(true)
    setHost(address(result));invite()
   },!peerHost())
   wifi.dataset.pair='start';panel.appendChild(wifi)
   if(peerHost()&&paired())add('small','При переходе на Wi-Fi связь через интернет приостановится.').className='pairNote'
  }
  function mobileOption(){
   const a=button(cross?'Связать телефон':'Через интернет',()=>enableMobile(true),cross||pc&&!networks?.length)
   a.dataset.pair='mobile';panel.appendChild(a)
   const details=add('details','')
   add('summary','О подключении',details)
   add('p',(cross?'':'Wi-Fi открывает доступ в домашней сети. ')+'При подключении через интернет PeerJS и Google STUN видят сетевые адреса.',details)
  }
  function mobileAuto(){
   const label=add('label','');label.className='pairAuto'
   const input=add('input','',label);input.type='checkbox';input.checked=auto
   label.appendChild(document.createTextNode('Синхронизировать при запуске ISKRA'))
   input.onchange=()=>{auto=input.checked;if(paired()){cfg.mobileAuto=auto;save()}}
  }
  let os=localStorage.getItem('iskra-qr-os')==='android'?'android':'iphone'
  function qrGuide(local){
   const qr=qrcode(0,'M')
   qr.addData(local?host+'/#pair':direct.url(cfg.code));qr.make()
   const tabs=add('div','');tabs.className='methodTabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Телефон')
   const row=add('div','');row.className='pairRow'
   const visual=add('div','',row);visual.className='pairVisual'
   visual.innerHTML=qr.createImgTag(7,28,'Открыть ISKRA на телефоне')
   if(!local)visual.querySelector('img').dataset.invitation=cfg.code
   add('small','',visual).dataset.pairTime='';tick()
   const how=add('div','',row);how.className='pairGuide';how.setAttribute('aria-live','polite')
   function describe(){
    const ios=os==='iphone'
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.os===os))
    how.replaceChildren()
    const list=add('ol','',how)
    if(local)add('li','Подключите телефон к тому же роутеру.',list)
    add('li',ios?'Сканируйте QR и откройте ссылку в Safari.':'Сканируйте QR и откройте ссылку в Chrome.',list)
    add('li','Нажмите «Подключить» на телефоне.',list)
    add('li','Сверьте цифры и нажмите «Разрешить» здесь.',list)
    if(local){
     add('small','Или откройте в браузере телефона',how)
     add('b',new URL(host).host,how).className='pairAddress'
    }else{
     const alternate=add('div','',how);alternate.hidden=!shortCode
     add('small','Или введите код в ISKRA на телефоне',alternate)
     const short=add('b',shortCode?direct.format(shortCode):'',alternate)
     short.className='pairAddress';short.dataset.shortCode=''
     const more=add('details','',how)
     add('summary',ios?'Как установить на iPhone':'Как установить на Android',more)
     add('p',(ios?'В Safari выберите «Поделиться» → «На экран Домой».':'В меню Chrome выберите «Добавить на главный экран».')+ ' Откройте ISKRA с главного экрана и введите код.',more)
    }
   }
   for(const [id,label] of [['iphone','iPhone'],['android','Android']]){
    const b=button(label,()=>{
     os=id;localStorage.setItem('iskra-qr-os',os);describe()
    })
    b.dataset.os=id;tabs.append(b)
   }
   describe()
   const state=add('p','');state.className='pairProgress';state.setAttribute('role','status')
   pairStep(stage)
  }
  function mobileStatePanel(){
   if(mobileState!=='ready'){
    const why={webrtc:'Этот браузер не поддерживает WebRTC. Используйте домашнюю сеть.',opening:'Устанавливаем связь…',occupied:'Адрес пока занят. Повторим автоматически.'}
    add('p',why[mobileState]||'Не удаётся установить прямое соединение. Повторим автоматически.').className='pairStatus'
   }else if(pairing())qrGuide(false)
   else{
    add('p','Синхронизация с телефоном включена').className='pairStatus'
    panel.appendChild(button('Показать QR',invite,true))
   }
   mobileAuto()
   wifiOption()
  }
  const linkErrors={
   webrtc:'В этом браузере недоступна прямая связь.',
   signal:'Сервис подключения недоступен.',
   script:'Не удалось загрузить модуль подключения.',
   route:'Устройства не смогли установить прямую связь.',
   missing:'Второе устройство недоступно. Проверьте, что QR ещё открыт.',
   reply:'Второе устройство не ответило.',
   offline:'Связь прервалась.'
  }
  function linkFailure(reason){
   const text=linkErrors[reason]||'Не удалось подключиться.'
   message(text)
   if(!visible()||cfg.host||!panel.querySelector('[data-mobile-code]'))return
   const scan=panel.querySelector('[data-scan]')
   if(!scan)return
   progress.textContent=text+' На ПК или ТВ выберите «QR по Wi-Fi».'
   scan.hidden=false;scan.textContent='Сканировать QR по Wi-Fi'
   panel.appendChild(scan)
  }
  function mobileForm(){
   const field=add('input','')
   field.dataset.mobileCode='';field.className='clubField'
   field.setAttribute('aria-label','Код устройства')
   field.placeholder='Код с ПК или ТВ';field.inputMode='numeric';field.enterKeyHint='go'
   field.autocomplete='off';field.spellcheck=false;field.maxLength=96
   field.oninput=()=>{panel.querySelector('[data-home-link]')?.remove();message('')}
   if(window.iskraInvitation){
    try{field.value=direct.format(direct.code(window.iskraInvitation))}catch{}
   }
   const start=button('Подключить',async()=>{
    if(active)return
    start.disabled=true
    try{
     const local=window.IskraAddress.home(field.value)
     if(local)return await joinHome(local)
     message('Подключаемся…')
     const value=field.value
     const destination=await direct.resolve(value)
     if(field.isConnected&&visible()&&field.value===value)await connect('p2p:'+destination)
    }catch(e){
     if(!field.isConnected)return
     if(e.message==='invitation'||e.message==='ip')message('Введите код с ПК или ТВ.')
     else linkFailure(e.message)
    }
    finally{start.disabled=false}
   },true)
   field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();start.click()}}
   panel.appendChild(start)
   if(window.iskraInvitation&&field.value){
    field.hidden=true
    const edit=button('Ввести другой код',()=>{window.iskraInvitation='';status='';drawClient();panel.querySelector('[data-mobile-code]').focus()})
    edit.dataset.editCode=''
    panel.appendChild(edit)
   }
   if(!cross&&(web||window.iskraPlatform==='phone')){
    const photo=add('input','')
    photo.type='file';photo.accept='image/*';photo.setAttribute('capture','environment');photo.hidden=true
    photo.onchange=async()=>{
     if(!photo.files?.length)return
     message('Читаем QR…')
     try{
      const value=await direct.scan(photo.files[0])
      if(!field.isConnected)return
      if(window.IskraAddress.home(value))return await joinHome(value)
      window.iskraInvitation=value
      status='';drawClient()
     }catch{message('QR не распознан. Введите код вручную.')}
     finally{photo.value=''}
    }
    const scan=button('Сканировать QR',()=>photo.click())
    scan.dataset.scan='';scan.hidden=field.hidden
    panel.appendChild(scan)
   }
  }

  function drawDesktop(){
   if(cross){
    mobileOption()
    panel.appendChild(button(cfg.host?'Управлять подключением':'Ввести код другого устройства',()=>{mode='client';drawClient()}))
    return
   }
   if(starting||networks===null){
    add('p',starting?'Открываем доступ…':'Проверяем подключение…').setAttribute('role','status')
    return
   }
   if(notice)add('p',notice).className='pairStatus'
   if(networks.length){
    wifiOption()
   }else add('p','Домашняя сеть недоступна.').className='pairStatus'
   mobileOption()
   if(!networks.length||notice)panel.appendChild(button('Обновить сети',()=>{notice='';nativeMessage('networks')}))
   const client=manual(()=>{mode='client';drawClient()})
   if(cfg.host)client.textContent='Управлять подключением'
   panel.appendChild(client)
  }
  function drawHost(){
   panel.replaceChildren()
   if(!host){
    if(pc)drawDesktop()
    else{wifiOption();mobileOption()}
   }else if(pending){
    add('p','Совпадает код на обоих экранах?')
    add('strong',pending.code).className='pairPin'
    add('p',pending.name+' сможет читать и изменять этот профиль.')
    const grant=watchPermission(panel,!!window.iskraEndpoint)
    const id=pending.id
    const reject=button('Отклонить',()=>{stopPair();drawHost()})
    panel.appendChild(reject)
    panel.appendChild(button('Разрешить',()=>{
     if(id!==pending?.id||!pairing())return
     cfg.peers[id]={date:Date.now(),name:pending.name,mobile:peerHost(),watch:!!grant?.checked}
     if(peerHost())cfg.mobileAuto=auto
     save();stopPair();drawHost()
    },true))
    reject.focus()
    return
   }else if(peerHost())mobileStatePanel()
   else if(pairing()){
    qrGuide(true)
    if(pc){
     const more=add('details','')
     add('summary','QR не открывается?',more)
     add('p','Оставьте QR открытым. Подключите телефон к домашней сети без гостевой изоляции. Если включён VPN, проверьте доступ к локальной сети. В Windows проверьте доступ LampaRoom к частной сети.',more)
    }
    if(Object.values(cfg.peers).some(sameMode))panel.appendChild(button('Закончить подключение',()=>{stopPair();drawHost()}))
   }else{
    add('p','Синхронизация включена').className='pairStatus'
    add('small','Адрес для браузера телефона')
    add('b',new URL(host).host).className='pairAddress'
    panel.appendChild(button('Показать QR',invite,true))
   }
   for(const [id,peer] of Object.entries(cfg.peers)){
    const row=add('div','');row.className='pairPeer'
    const info=add('div','',row)
    add('span',(peer.name||'Устройство')+' · '+id.slice(0,6)+' · '+new Date(peer.date||peer).toLocaleDateString('ru'),info)
    if(sameMode(peer))watchPermission(info,!!peer.watch,on=>{
     peer.watch=on
     if(!on)media.revoke(id)
     save();mobileHost?.changed()
    })
    row.appendChild(button('Отключить',()=>{
     delete cfg.peers[id];challenges.delete(id);media.revoke(id);save()
     if(peerHost()&&!paired()){endHosting();delete cfg.code;delete cfg.mobileAuto;save()}
     drawHost()
    }))
   }
   if(host)panel.appendChild(button('Выключить доступ',()=>{
    endHosting()
    if(!pc)drawHost()
   }))
  }

  let active=false,epoch=0,status='',timer,progress,offlineAttempts=0,codeMode=cross||window.iskraPlatform==='phone'&&!window.iskraHome,notifyTimer
  let pinLabel,playback,linkState='checking',renewing=false
  const otherInvite=()=>web&&window.iskraInvitation&&'p2p:'+window.iskraInvitation!==cfg.url
  function playbackHint(){
   if(!playback)return playback===null?'Для просмотра обновите ISKRA на обоих устройствах.':'Проверяем подключение…'
   const source=playback.device==='ТВ'?'ТВ':'ПК'
   if(playback.state==='permission')return 'Откройте «Мои устройства» на '+source+' и разрешите просмотр для этого телефона.'
   if(playback.state==='server')return 'На '+source+' откройте настройки и подключите Server.'
   return 'Просмотр через '+source+' доступен'
  }
  const message=(s,code)=>{
   status=s;pinLabel?.remove();pinLabel=null
   if(!progress?.isConnected)return
   panel.classList.toggle('showPin',!!code)
   progress.textContent=s
   if(code){pinLabel=add('strong',code);pinLabel.className='pairPin'}
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function connect(url,renew=false){
   if(active)return
   const serial=epoch
   active=true
   clearTimeout(timer)
   try{
    const viaPeer=direct.known(url)
    if(!viaPeer)url=address(url)
    identity()
    const first=!cfg.host||renew
    renewing=renew
    const guard=()=>{if(serial!==epoch||first&&!visible())throw Error('cancel')}
    async function send(data){
     guard()
     if(viaPeer){
      const result=parse(await channel.send(url,json(data)))
      guard()
      if(result.error)throw Error(result.error)
      return result
     }
     const result=await exchange(url,data)
     guard()
     if(result.error)throw Error(result.error)
     return result
    }
    if(first)message('Подключаемся…')
    // Only replay the initial hello. Never repeat approval or profile writes.
    let hello
    try{hello=await send({id:me,hello:true})}
    catch(e){
     if(!first||!viaPeer||!['signal','route','reply','offline'].includes(e.message))throw e
     guard();channel.close()
     message('Повторяем подключение…')
     await wait(550)
     guard()
     hello=await send({id:me,hello:true})
    }
    const id=hello.id
    if(!check(id)||id===me||!hello.challenge||cfg.host&&cfg.host!==id||viaPeer&&publicCode(id)!==url.slice(4))throw Error('changed')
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
     message((fromPC||viaPeer&&!tv)?'Сверьте код и нажмите «Разрешить» на втором экране':'Сверьте код на втором экране',code)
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
     const restored=linkState!=='online'
     linkState='online'
     if(viaPeer){if(!otherInvite())window.iskraInvitation='';offlineAttempts=0}
     message('Обновлено в '+new Date().toLocaleTimeString('ru'))
     playback=r.playback||null
     if(visible()&&mode==='client'&&(first||restored||panel.onLinked&&playback?.state==='ready')){
      const resume=panel.onLinked
      if(resume&&playback?.state==='ready'){
       panel.onLinked=null;panel.closest('dialog').close()
       queueMicrotask(resume)
      }else drawClient()
     }else if(visible()&&mode==='client'){
      const hint=panel.querySelector('.pairPlayback')
      if(hint)hint.textContent=playbackHint()
     }
     return
    }
    throw Error('busy')
   }catch(e){
    if(serial!==epoch||e.message==='cancel')return
    if(direct.known(url)){
     channel.close()
     offlineAttempts++
     if(!cfg.host&&Object.hasOwn(linkErrors,e.message))return linkFailure(e.message)
    }
    const needsApproval=cfg.host&&e.message==='closed'
    if(cfg.host){
     const next=needsApproval?'revoked':'offline'
     if(needsApproval&&linkState==='checking'&&window.iskraHome&&!window.iskraHomeInvite&&!panel){
      // Some browsers reopen the bare home address without the QR fragment.
      setTimeout(()=>{if(!panel&&linkState==='revoked'&&!document.querySelector('dialog[open]'))show()},300)
     }
     if(linkState!==next||renew){
      linkState=next
      playback=undefined
      if(visible()&&mode==='client')drawClient()
     }
    }
    message(({closed:needsApproval?'Нет доступа. Откройте QR на ПК или ТВ и нажмите «Связать заново».':'Нет доступа. Откройте QR на ПК или ТВ и повторите подключение.',
     bad:'Не удалось прочитать данные профиля. Обновите ISKRA на обоих устройствах.',
     data:'Формат профиля не поддерживается. Обновите ISKRA на обоих устройствах.',
     key:'Не удалось подтвердить устройство. Проверьте профиль на ПК или ТВ.',
     expired:'Запрос истёк или отклонён.',changed:'Выбран другой профиль. Отключите устройство и свяжите заново.',address:'Введите IP из домашней сети.',busy:'Устройство занято. Повторите через минуту.',limit:'Профиль больше 1 МБ. Обмен приостановлен.',QuotaExceededError:'Закончилось место в хранилище.'})[e.name==='QuotaExceededError'?e.name:e.message]||(direct.known(url)?(cfg.host?'Второе устройство недоступно. Изменения сохраняются здесь.':'Не удалось завершить привязку. Выберите «QR по Wi-Fi» на ПК или ТВ.'):'Нет связи. Проверьте адрес и доступ к домашней сети.'))
   }finally{
    active=false;renewing=false
    if(cfg.host&&serial===epoch)schedule(direct.known(cfg.url)&&offlineAttempts?Math.min(60000,3000*2**Math.min(5,offlineAttempts)):12000)
   }
  }
  function schedule(delay=12000){
   clearTimeout(timer)
   if(!document.hidden&&cfg.host)timer=setTimeout(()=>connect(cfg.url),delay)
  }
  function drawClient(){
   panel.classList.remove('showPin');panel.replaceChildren();pinLabel=null
   const lan=!!window.iskraHome
   if(cfg.host){
    const online=linkState==='online',repair=linkState==='revoked'
    const peer=direct.known(cfg.url)?(playback?.device||'ПК или ТВ'):new URL(cfg.url).hostname
    if(otherInvite())add('p','Этот QR ведёт к другому профилю. Чтобы сменить профиль, отключите прежний.')
    else{
     add('p',online?'Подключено · '+peer:linkState==='checking'?'Проверяем связь · '+peer:peer)
     if(online&&!pc)add('p',playbackHint()).className='pairPlayback'
     panel.appendChild(button(repair?'Связать заново':'Обновить',()=>{
      if(!active){message('Подключаемся…');connect(cfg.url,repair)}
     },true))
    }
    panel.appendChild(button('Отключить',()=>{
     ++epoch;clearTimeout(timer);status='';channel.close();media.close();playback=undefined;linkState='checking'
     if(!otherInvite())window.iskraInvitation=''
     localStorage.removeItem(baseKey)
     if(pc){
      delete cfg.host;delete cfg.url;save()
     }else{
      cfg={};keys=me=null;localStorage.removeItem(store);identity()
     }
     drawClient()
    }))
   }else if(web||codeMode){
    add('p',window.iskraInvitation?'Объединить историю, оценки и плейлисты?':'Введите код с ПК или ТВ либо отсканируйте QR.')
    mobileForm()
    if(!web&&!cross)panel.appendChild(manual(()=>{codeMode=false;drawClient()}))
   }else{
    add('p',lan?'Объединить историю, оценки и плейлисты с '+homeProfile+'?':'Введите IP компьютера или ТВ.')
    let field
    if(lan){
     add('b',(fromPC?'Компьютер':'Телевизор')+' · '+location.host).className='pairAddress'
    }else{
     field=window.IskraAddress.segments(panel,{submit:()=>start.click(),edit:msg=>message(msg||'')})
    }
    const start=button('Подключить',async()=>{
     if(active)return
     start.disabled=true
     try{await connect(address(lan?location.origin:field.read()))}catch{message('Введите IP из домашней сети.')}
     finally{start.disabled=false}
    },true)
    panel.appendChild(start)
    if(!lan&&(mobileSite||pc))panel.appendChild(button('По коду устройства',()=>{codeMode=true;drawClient()}))
   }
   if(panel.manual){
    const alternate=button('Свой Server',panel.manual)
    alternate.dataset.manualServer=''
    panel.appendChild(alternate)
   }
   if(pc)panel.appendChild(button('Назад',()=>{if(!cfg.host)epoch++;mode='host';drawHost()}))
   progress=add('p',status);progress.className='pairStatus';progress.setAttribute('role','status')
   progress.hidden=!!(cfg.host&&otherInvite())
  }
  function joinHome(url){
   if(window.IskraAddress.locked||window.iskraHome&&url!==location.origin){
    message('Подключите телефон к тому же роутеру.')
    const scan=panel.querySelector('[data-scan]')
    if(scan)scan.hidden=true
    panel.querySelector('[data-home-link]')?.remove()
    const link=add('a','Открыть '+new URL(url).host)
    link.dataset.homeLink='';link.href=url+'/#pair';link.rel='noreferrer';link.className='primary'
    return
   }
   return connect(address(url))
  }
  function show(onLinked,manual,local){
   identity()
   mode=pc||tv?'host':'client'
   panel=open('<div class="devicePanel"></div>').querySelector('.devicePanel')
   panel.onLinked=typeof onLinked==='function'?onLinked:null
   panel.manual=typeof manual==='function'?manual:null
   panel.closest('dialog').addEventListener('close',()=>{
    stopPair()
    if(!cfg.host||renewing){
     epoch++;status='';channel.close()
     if(cfg.host)schedule(2000)
    }
    if(pc&&starting){clearTimeout(startTimer);starting=false;nativeMessage('stop')}
    if(host&&!Object.values(cfg.peers).some(sameMode))endHosting()
   },{once:true})
   if(pc&&!cross&&(!host||peerHost())){networks=null;notice='';nativeMessage('networks')}
   if(mode==='host')drawHost()
   else{
    drawClient()
    if(local&&(!cfg.host||local!==cfg.url)){
     if(cfg.host&&!window.IskraAddress.locked)message('Сначала отключите прежнее устройство.')
     else joinHome(local)
    }
    else if(cfg.host&&panel.onLinked&&!active&&linkState!=='revoked')connect(cfg.url)
   }
  }

  if((pc||tv)&&cfg.mobileAuto&&paired())enableMobile(false)
  if(!tv){
   window.addEventListener('online',()=>{if(cfg.host)schedule(100)})
   window.addEventListener('offline',()=>{
    if(!direct.known(cfg.url))return
    channel.close();clearTimeout(timer)
    linkState='offline';playback=undefined
    if(visible()&&mode==='client')drawClient()
    message('Нет сети. Изменения сохраняются здесь.')
   })
   window.addEventListener('pagehide',()=>{channel.close();media.close()})
   document.addEventListener('visibilitychange',()=>{if(!document.hidden&&cfg.host)connect(cfg.url);else clearTimeout(timer)})
   if(cfg.host)schedule(1500)
   function openInvitation(){
    if(visible())return
    const dialog=document.querySelector('dialog[open]')
    if(dialog){dialog.addEventListener('close',openInvitation,{once:true});return}
    show()
   }
   if(window.iskraHomeInvite||window.iskraHome&&!cfg.host||web&&window.iskraInvitation)setTimeout(openInvitation,1800)
   if(window.iskraHome||web)window.addEventListener('hashchange',event=>{
    const hash=new URL(event.newURL).hash
    if(web&&/^#pair=[a-f0-9]{16}$/i.test(hash))window.iskraInvitation=hash.slice(6).toLowerCase()
    else if(!window.iskraHome||hash!=='#pair')return
    history.replaceState(history.state,'',location.pathname+location.search)
    if(visible()){if(!active)drawClient()}else setTimeout(openInvitation,100)
    if(cfg.host&&!active&&!otherInvite())connect(cfg.url)
   })
  }
  return {show,linked:()=>!!cfg.host,source:()=>playback?.device==='ТВ'?'ТВ':playback?.device==='ПК'?'ПК':'устройство',remote:()=>linkState==='online'&&linkedTarget()&&!pc&&!tv?media:null,edited(){
   if(mobileHost){clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>mobileHost?.changed(),300)}
   if(!active&&cfg.host)schedule(650)
  }}
 }
 return {init,merge}
})()
