// Shared by the Server setup screen and the optional local profile connection.
window.IskraAddress=(()=>{
 const locked=location.protocol==='https:'
 function ipv4(raw){
  const parts=raw.trim().split('.')
  if(parts.length!==4||parts.some(n=>!/^\d{1,3}$/.test(n)||+n>255))throw Error('ip')
  return parts.map(Number).join('.')
 }
 function home(raw,implicit=false){
  const m=String(raw).trim().match(/^(?:https?:\/\/)?((?:\d{1,3}\.){3}\d{1,3}|\d{12})(:18765)?\/?(?:#pair)?$/i)
  if(!m||!implicit&&!m[2])return ''
  const ip=ipv4(m[1].includes('.')?m[1]:m[1].match(/.../g).join('.'))
  if(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))throw Error('ip')
  return 'http://'+ip+':18765'
 }
 function normalize(raw){
  let input=String(raw).trim()
  if(!input||input.length>420||/[\s\\@?#%]/.test(input))throw Error('invalid')
  const bare=!input.includes('://')
  const match=input.match(/^(?:(https?):\/\/)?(\[[a-f\d:]+\]|[a-z\d._-]+)(?::(\d{1,5}))?\/?$/i)
  if(!match||match[3]&&(+match[3]<1||+match[3]>65535))throw Error('invalid')
  let host=match[2]
  const scheme=(match[1]|| (locked?'https':'http')).toLowerCase()
  if(/^[\d.]+$/.test(host)){
   if(/^\d{12}$/.test(host))host=host.match(/.../g).join('.')
   host=ipv4(host)
  }
  if(locked&&scheme!=='https')throw Error('https')
  const port=match[3]||(bare&&!locked?'8090':'')
  const url=new URL(scheme+'://'+host+(port?':'+port:''))
  if(url.origin===location.origin||url.hostname==='0.0.0.0'||/^\d+(\.\d+){3}$/.test(url.hostname)&&host!==url.hostname)throw Error('invalid')
  return url.origin
 }
 function restore(){
  if(!window.iskraPlatform||window.iskraEndpoint)return
  try{
   const choice=localStorage.getItem('iskra-server-remember')
   // Old Android builds persisted only verified addresses, without a toggle.
   if(choice!=='yes'&&(choice!==null||!['phone','tv'].includes(window.iskraPlatform)||location.origin!=='http://localhost:8181'))return
   const saved=localStorage.getItem('iskra-server-url')
   if(saved&&normalize(saved)===saved)window.iskraEndpoint=saved
  }catch{}
 }
 // Choosing a paired source for a film never discards a previously verified address.
 let manual=''
 function choose(linked){
  if(!window.iskraPlatform)return
  window.iskraEndpoint=linked?'':manual;window.iskraServer=!!window.iskraEndpoint
 }
 function save(origin,reuse){
  manual=origin;choose(false)
  localStorage.removeItem('iskra-server-remember')
  if(!origin)localStorage.removeItem('iskra-server-url')
  else{
   localStorage.setItem('iskra-server-url',origin)
   localStorage.setItem('iskra-server-remember',reuse?'yes':'no')
  }
 }
 function segments(parent,{port=false,value='',name='IP устройства',submit,edit}={}){
  const group=document.createElement('div')
  group.className='ipEntry'
  group.setAttribute('role','group');group.setAttribute('aria-label',name)
  const fields=[]
  const move=i=>{fields[i]?.focus();fields[i]?.select()}
  function fill(raw){
   let input=raw.trim().replace(/^https?:\/\//i,'').replace(/\/?(?:#pair)?$/,'')
   const list=input.split(':')
   if(list.length>2||list[1]&&!/^\d{1,5}$/.test(list[1]))return false
   if(!port&&list[1]&&list[1]!=='18765')return false
   let host=list[0]
   if(/^\d{12}$/.test(host))host=host.match(/.../g).join('.')
   try{host=ipv4(host)}catch{return false}
   host.split('.').forEach((v,i)=>fields[i].value=v)
   if(port)fields[4].value=list[1]||'8090'
   return true
  }
  for(let i=0;i<(port?5:4);i++){
   if(i)group.append(document.createTextNode(i===4?':':'.'))
   const field=document.createElement('input')
   fields.push(field)
   field.type='text';field.inputMode='numeric';field.autocomplete='off';field.spellcheck=false
   field.setAttribute('aria-label',i===4?'Порт Server':name+' · '+(i+1))
   field.placeholder=['192','168','1','10','8090'][i]
   field.enterKeyHint=i===(port?4:3)?'go':'next'
   let advance
   field.onfocus=()=>field.select()
   field.onblur=()=>clearTimeout(advance)
   field.onkeydown=e=>{
    if(e.key==='Backspace'&&!field.value&&i){e.preventDefault();move(i-1)}
    if(['Enter','.',',',':'].includes(e.key)){
     e.preventDefault()
     if(i<fields.length-1&&!(i===3&&fields[4]?.value&&e.key==='Enter'))move(i+1)
     else if(e.key==='Enter')submit?.()
    }
   }
   field.onpaste=e=>{
    const v=e.clipboardData?.getData('text')||''
    if(v.length<=3||i===4&&/^\d{1,5}$/.test(v))return
    e.preventDefault()
    if(fill(v)){edit?.();move(port?4:3)}
    else edit?.('Вставьте IP целиком или заполните четыре поля.')
   }
   field.oninput=e=>{
    clearTimeout(advance)
    edit?.()
    const raw=field.value
    if(raw.length>5&&fill(raw)){move(port?4:3);return}
    const digits=raw.replace(/\D/g,'')
    field.value=digits.slice(0,i===4?5:3)
    const next=fields[i+1]
    if(!next||e.inputType?.startsWith('delete'))return
    if(digits.length>3)next.value=digits.slice(3,i===3?8:6)
    if((digits.length>=3&&+field.value<=255)||digits.length===2&&+digits>25||/[.,:]$/.test(raw))move(i+1)
    else if(digits.length>0&&digits.length<3)advance=setTimeout(()=>{
     if(document.activeElement===field&&field.value===digits)move(i+1)
    },750)
   }
   group.append(field)
  }
  if(!fill(value)){
   fields[0].value='192';fields[1].value='168'
   if(port)fields[4].value='8090'
  }
  parent.append(group)
  return {group,fill,read(){
   const host=ipv4(fields.slice(0,4).map(x=>x.value).join('.'))
   if(!port)return host
   const p=fields[4].value||'8090'
   if(!/^\d+$/.test(p)||+p<1||+p>65535)throw Error('port')
   return host+':'+p
  }}
 }
 async function probe(address,controller){
  const timer=setTimeout(()=>controller.abort(),8000)
  try{
   const r=await fetch(address+'/echo',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal})
   if(r.status===401||r.status===403)throw Error('auth')
   if(!r.ok||Number(r.headers.get('content-length'))>4096||!/^MatriX([.\s-]|$)/i.test((await r.text()).trim()))throw Error('other')
  }finally{clearTimeout(timer)}
 }
 const errors={
  ip:'Заполните четыре поля числами от 0 до 255.',
  port:'Укажите порт от 1 до 65535.',
  invalid:'Проверьте адрес. Укажите только имя или IP и порт.',
  https:'В браузере нужен HTTPS. Для просмотра через ПК выберите «По коду».',
  auth:'Server требует авторизацию. Подключение с паролем пока не поддерживается.',
  other:'По этому адресу отвечает другая служба. Проверьте порт Server, обычно 8090.'
 }
 function message(e){
  if(errors[e.message])return errors[e.message]
  if(!navigator.onLine)return 'Нет сети. Подключитесь к Wi-Fi и повторите попытку.'
  return locked?'Server не отвечает. Проверьте HTTPS и доступ из браузера. Для локального Server выберите «По коду».':'Нет ответа от Server. Проверьте порт и подключение к одной сети Wi-Fi.'
 }
 restore();manual=window.iskraEndpoint||''
 return {home,segments,normalize,probe,save,message,locked,choose,hasManual:()=>!!manual}
})()
