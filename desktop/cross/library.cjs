'use strict'
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:delay}=require('node:timers/promises')
const allowed=new Set(['status','pause','resume','first','remove','play','room','smart','episodes','switchSource','add','clubInfo','clubStop','clubStart','measure','vlc'])
const network=new Set(['measure','add','switchSource','episodes','first','resume','vlcStream'])
const selection=new Set(['add','episodes','switchSource','smart','measure','vlc','vlcStream','chooseVlc','clubStart'])
const commands=new Set(['status','probeVlc','clubInfo','clubStop','play','room','folder','remove','pause','resume','first'])
const video=/\.(?:mp4|m4v|mov|webm|mkv|ts|m2ts|avi)$/i
function launch(exe,args,cwd){
 const proc=spawn(exe,args,{cwd,stdio:['pipe','pipe','ignore'],windowsHide:true,shell:false})
 proc.stdin.on('error',()=>{})
 return proc
}
async function stop(proc){
 if(!proc||proc.exitCode!==null||proc.signalCode!==null)return
 const end=once(proc,'exit').catch(()=>{})
 proc.stdin.end()
 await Promise.race([end,delay(1600)])
 if(proc.exitCode===null&&proc.signalCode===null)proc.kill()
}
function create({dir,exe,owner,dialog,endpoint,reply,room,append}){
 let service,closing=false,currentVlc=null
 const vlcFile=path.join(dir,'vlc.json')
 const available=file=>{
  try{
   if(!path.isAbsolute(file)||path.basename(file).toLowerCase()!=='vlc')return false
   fs.accessSync(file,fs.constants.X_OK)
   return fs.statSync(file).isFile()
  }catch{return false}
 }
 function vlc(){
  let saved
  try{saved=JSON.parse(fs.readFileSync(vlcFile,'utf8'))}catch{}
  return [saved,'/Applications/VLC.app/Contents/MacOS/VLC','/usr/bin/vlc','/usr/local/bin/vlc','/snap/bin/vlc'].find(available)
 }
 function emit(library,data){reply({library,data})}
 const error=text=>emit('error',text)
 async function chooseVlc(){
  const pick=await dialog.showOpenDialog(owner(),{title:'Выберите VLC',properties:['openFile']})
  if(pick.canceled)return
  let file=pick.filePaths[0]
  if(file.endsWith('/VLC.app'))file=path.join(file,'Contents','MacOS','VLC')
  if(!available(file))return emit('vlcInvalid')
  fs.writeFileSync(vlcFile,JSON.stringify(file),{mode:0o600})
  emit('vlcChosen')
 }
 function play(target){
  const player=vlc()
  if(!player)return emit('vlcMissing')
  const child=spawn(player,['--no-video-title-show','--play-and-exit','--',target],{stdio:'ignore',shell:false,windowsHide:true})
  child.on('error',()=>emit('vlcInvalid'))
  child.once('spawn',()=>emit('launched'));child.unref()
 }
 function send(message){
  if(closing)return
  if(!service){
   const child=service=launch(exe,['-library'],dir)
   const ended=()=>{
    if(service===child){
     service=null
     if(!closing)error('Служба медиатеки остановлена. Перезапустите ISKRA.')
    }
   }
   child.once('error',ended);child.once('exit',ended)
   readline.createInterface({input:child.stdout}).on('line',line=>{
    if(service!==child||closing||line.length>8388608)return
    try{
     const data=JSON.parse(line)
     if(data.library==='room'){
      if(Array.isArray(data.data)&&data.data.length&&data.data.length<=1500&&data.data.every(x=>path.isAbsolute(x)&&video.test(x)))
       room(data.data).catch(()=>error('Не удалось открыть совместный просмотр'))
     }else if(data.library==='roomAppend'){
      if(Array.isArray(data.data)&&data.data.length===1&&path.isAbsolute(data.data[0])&&video.test(data.data[0]))append(data.data)
     }else if(data.library==='vlc'){
      if(currentVlc&&currentVlc>Date.now()&&path.isAbsolute(data.data)&&video.test(data.data))play(data.data)
      currentVlc=null
     }else if(typeof data.library==='string')reply(data)
    }catch{error('Не удалось прочитать данные медиатеки.')}
   })
   if(endpoint())send({Cmd:'torOn',Endpoint:endpoint()})
  }
  if(service?.stdin.writable)service.stdin.write(JSON.stringify(message)+'\n')
 }
 async function folder(){
  const choice=await dialog.showOpenDialog(owner(),{title:'Папка для загрузок',properties:['openDirectory','createDirectory']})
  if(choice.canceled||!choice.filePaths.length){emit('cancelled');return false}
  send({Cmd:'folder',Path:choice.filePaths[0]})
  emit('chosen',choice.filePaths[0])
  return true
 }
 async function stream(data){
  if(!/^[a-f0-9]{40}$/i.test(data.Hash)||!Number.isSafeInteger(data.Index)||data.Index<0)return
  const base=endpoint()
  let index=data.Index
  if(!index){
   if(!/^[a-f0-9-]{36}$/i.test(data.Wait))return
   for(let n=0;n<210&&!closing&&endpoint()===base;n++){
    index=await owner().webContents.executeJavaScript('window.iskraStreamIndex?.('+JSON.stringify(data.Wait)+')')
    if(!Number.isSafeInteger(index)||index<0)return
    if(index)break
    await delay(350)
   }
  }
  if(index&&base&&endpoint()===base&&!closing)play(base+'/stream?link='+data.Hash+'&index='+index+'&play')
 }
 async function handle(message,gesture){
  const fromClick=message.startsWith('selection:')
  if(!fromClick&&!message.startsWith('lib:'))return
  const data=JSON.parse(message.slice(fromClick?10:4))
  const cmd=data?.Cmd
  if(!(fromClick?selection:commands).has(cmd))return
  if((fromClick||['folder','remove','resume','first','pause'].includes(cmd))&&!gesture)return error('Повторите действие в окне ISKRA.')
  if(network.has(cmd)&&!endpoint())return error('Сначала подключите Server.')
  if(cmd==='status'||cmd==='probeVlc'){
   emit('vlcState',!!vlc())
   if(cmd==='probeVlc')return
  }
  if(cmd==='chooseVlc')return chooseVlc()
  if(cmd==='vlcStream')return stream(data)
  if(cmd==='vlc')currentVlc=Date.now()+8000
  if(cmd==='folder')return folder()
  if(cmd==='remove'){
   const dialogResult=await dialog.showMessageBox(owner(),{message:'Удалить задание и видео с диска?',detail:'Восстановить файл из ISKRA не получится.',type:'warning',buttons:['Отмена','Удалить'],defaultId:0,cancelId:0})
   if(dialogResult.response!==1)return
  }
  if(!allowed.has(cmd))return
  const result={Cmd:cmd}
  if(typeof data.ID==='string')result.ID=data.ID
  if(typeof data.Group==='string')result.Group=data.Group
  if(['add','episodes','switchSource'].includes(cmd)){
   if(!Array.isArray(data.Rows)||!data.Rows.length||data.Rows.length>1500)return
   if(data.Choose&&!await folder())return
   result.Rows=data.Rows
  }
  send(result)
 }
 return {
  handle,folder,error,
  attach(id){if(/^[\w-]{16}$/.test(id))send({Cmd:'roomAppend',ID:id})},
  endpointChanged(value){if(service)send(value?{Cmd:'torOn',Endpoint:value}:{Cmd:'torOff'})},
  async close(){closing=true;await stop(service);service=null}
 }
}
module.exports={create,launch,stop,video}
