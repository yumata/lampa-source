'use strict'
// Only the bundled, isolated setup page can change this choice. No renderer can
// supply an executable path, command line, process id or environment.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:delay}=require('node:timers/promises')
const LOCAL='http://127.0.0.1:8090'
const invalid='Проверьте адрес и порт Server.'
function normalize(raw){
 const input=String(raw||'').trim()
 const match=input.match(/^(?:(https?):\/\/)?(\[[a-f\d:]+\]|[a-z\d._-]+)(?::(\d{1,5}))?\/?$/i)
 if(!match||input.length>420||match[3]&&(+match[3]<1||+match[3]>65535))throw Error(invalid)
 const port=match[3]||(match[1]?'':'8090')
 let url
 try{url=new URL((match[1]||'http')+'://'+match[2]+(port?':'+port:''))}catch{throw Error(invalid)}
 if(/^\d+(\.\d+){3}$/.test(url.hostname)&&match[2]!==url.hostname||
  url.hostname==='0.0.0.0'||url.hostname==='setup.iskra.invalid'||
  url.port==='8181'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error(invalid)
 return url.origin
}
function probe(url,timeout=5000){
 return new Promise(resolve=>{
  const api=require(url.startsWith('https:')?'node:https':'node:http')
  let timer
  function done(result){clearTimeout(timer);resolve(result)}
  const req=api.get(url+'/echo',{agent:false,headers:{Accept:'text/plain'}},response=>{
   if(response.statusCode!==200){
    done([401,403].includes(response.statusCode)?'auth':'other')
    response.destroy();return
   }
   let data=''
   response.on('data',chunk=>{
    data+=chunk.toString('utf8')
    if(data.length>4096){done('other');response.destroy()}
   })
   response.on('end',()=>done(/^MatriX([.\s-]|$)/i.test(data.trim())?'ok':'other'))
   response.on('error',()=>done('timeout'))
  })
  timer=setTimeout(()=>{done('timeout');req.destroy()},timeout)
  req.on('error',err=>done(err.code==='ECONNREFUSED'?'offline':'timeout'))
 })
}
function check(status){
 if(status==='auth')throw Error('Server требует авторизацию. Пароль пока не поддерживается.')
 if(status==='other')throw Error('По этому адресу отвечает другая служба. Проверьте порт.')
 if(status!=='ok')throw Error('Server не отвечает. Проверьте, что он запущен и адрес указан верно.')
}
async function fingerprint(file){
 const invalid='Выберите исполняемый файл Server для этой системы.'
 if(!file||!path.isAbsolute(file)||!/^((torr?)?server)([-_. ][\w. ()-]+)?$/i.test(path.basename(file)))throw Error(invalid)
 const stat=await fsp.lstat(file).catch(()=>null)
 if(!stat?.isFile()||stat.mode&2||!stat.size||stat.size>512*1024*1024)throw Error(invalid)
 if(process.platform!=='win32'&&stat.uid!==process.getuid()&&stat.uid!==0)throw Error(invalid)
 await fsp.access(file,fs.constants.X_OK|fs.constants.R_OK).catch(()=>{throw Error('У файла нет разрешения на запуск.')})
 const hash=createHash('sha256')
 let signature
 for await(const chunk of fs.createReadStream(file,{flags:fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)})){
  if(!signature)signature=chunk.subarray(0,4).toString('hex')
  hash.update(chunk)
 }
 const format=process.platform==='darwin'?/^(cffaedfe|feedfacf|cafebabe|cafebabf)$/:/^7f454c46$/
 if(!format.test(signature))throw Error(invalid)
 return hash.digest('hex')
}
function read(file){
 const empty={address:LOCAL,auto:true,confirmed:false}
 try{
  if(fs.statSync(file).size>16384)return empty
  const data=JSON.parse(fs.readFileSync(file,'utf8'))
  const address=normalize(data.address)
  if(data.useFile&&(!data.file||!/^[a-f\d]{64}$/.test(data.digest)))return empty
  return {address,file:data.file,digest:data.digest,useFile:data.useFile===true,auto:data.auto===true,confirmed:data.confirmed===true}
 }catch{return empty}
}
function create(dir,changed){
 const settings=path.join(dir,'server-choice.json')
 let saved=read(settings),child=null,endpoint='',closing=false,busy=false
 function save(choice){
  const temp=settings+'.'+randomUUID()
  try{
   fs.writeFileSync(temp,JSON.stringify(choice),{flag:'wx',mode:0o600})
   fs.renameSync(temp,settings)
   saved=choice
  }finally{try{fs.unlinkSync(temp)}catch{}}
 }
 async function ownStop(){
  const proc=child
  child=null
  if(proc&&proc.exitCode===null&&proc.signalCode===null){
   const end=once(proc,'exit').catch(()=>{})
   proc.kill('SIGTERM')
   await Promise.race([end,delay(2000)])
   if(proc.exitCode===null&&proc.signalCode===null)proc.kill('SIGKILL')
  }
 }
 async function start(){
  const file=saved.file
  if(!file||!fs.existsSync(file))throw Error('Файл не найден. Выберите Server заново.')
  if(await fingerprint(file)!==saved.digest)throw Error('Файл изменился. Выберите его заново, если доверяете обновлению.')
  let status=await probe(LOCAL,1500)
  if(status==='offline'&&!closing){
   const cwd=path.join(dir,'Server')
   fs.mkdirSync(cwd,{recursive:true,mode:0o700})
   const proc=child=spawn(file,['--ip','127.0.0.1','--port','8090','--path',cwd],{cwd,stdio:'ignore',shell:false,windowsHide:true})
   const ended=()=>{
    if(child!==proc)return
    child=null
    if(endpoint){endpoint='';changed(endpoint)}
   }
   proc.on('error',ended);proc.once('exit',ended)
   const deadline=Date.now()+12000
   while(!closing&&child===proc&&Date.now()<deadline){
    await delay(250)
    status=await probe(LOCAL,900)
    if(status==='ok')break
   }
   if(child!==proc)throw Error('Не удалось запустить Server. Проверьте версию для вашей системы.')
  }
  check(status)
  return LOCAL
 }
 async function connect(value,remember){
  if(busy||closing||endpoint)return
  busy=true
  try{
   const useFile=value===null
   const address=useFile?await start():normalize(value)
   if(!useFile)check(await probe(address))
   if(closing)return
   save({...saved,address:useFile?saved.address:address,useFile,auto:remember,confirmed:true})
   endpoint=address;changed(endpoint)
  }catch(error){await ownStop();throw error}
  finally{busy=false}
 }
 return {
  get endpoint(){return endpoint},
  get busy(){return busy},
  async restore(){
   if(saved.auto&&saved.confirmed)await connect(saved.useFile?null:saved.address,true)
  },
  view(initial,problem){
   return {address:saved.address,file:saved.file||'',useFile:!!saved.useFile,connected:endpoint,
    remember:saved.auto,saved:saved.confirmed,owned:!!child,initial,problem}
  },
  connect,
  async choose(file){
   if(!file||busy||endpoint||closing)return
   busy=true
   try{
    const digest=await fingerprint(file)
    if(!closing)save({...saved,file,digest,useFile:true,confirmed:false})
   }finally{busy=false}
  },
  remember(value){if(endpoint&&!closing)save({...saved,auto:value})},
  forget(){if(!endpoint&&!busy){fs.rmSync(settings,{force:true});saved=read(settings)}},
  async disconnect(){
   if(busy||!endpoint)return
   save({...saved,auto:false})
   endpoint='';changed(endpoint);await ownStop()
  },
  async close(){closing=true;endpoint='';await ownStop()}
 }
}
module.exports={create,normalize,probe}
