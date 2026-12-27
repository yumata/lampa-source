'use strict'
const {app,BrowserWindow,Menu,dialog,ipcMain,net,session,shell}=require('electron')
const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline')
const {randomUUID}=require('node:crypto')
const tools=require('./library.cjs')
const serverSettings=require('./server.cjs')
const HOME='http://localhost:8181',SETUP='http://setup.iskra.invalid/'
const web=path.join(__dirname,'site')
const updateOS=process.platform==='darwin'?'macOS':'Linux'
const updateTarget=updateOS+'-'+process.arch
const dir=app.getPath('userData')
const colors=path.join(dir,'appearance.txt')
const validLook=s=>/^(?:ember|ocean|pine|iris|rose|slate),(?:#[0-9a-f]{6})?(?:,#[0-9a-f]{6}){3}$/i.test(s)
function look(){
 try{
  const value=fs.readFileSync(colors,'utf8')
  if(validLook(value))return 'window.iskraLook='+JSON.stringify(value)+';'
 }catch{}
 return ''
}
const icon=path.join(__dirname,'icon.png')
const exe=path.join(__dirname,'iskra-library'+(process.platform==='win32'?'.exe':''))
const mime={js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png',ico:'image/x-icon',jpg:'image/jpeg',webp:'image/webp',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',wasm:'application/wasm',ogg:'audio/ogg',json:'application/json'}
const prefs={sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,webSecurity:true,webviewTag:false,devTools:false,allowRunningInsecureContent:false}
const preload=path.join(__dirname,'preload.cjs')
let main,settings,player,helper,popup,busy=false,problem='',closing=false,finished=false
app.enableSandbox()
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>{
  const win=settings||player||main
  if(win&&!win.isDestroyed()){
   if(win.isMinimized())win.restore()
   win.show();win.focus()
  }
 })
 app.whenReady().then(start).catch(err=>{dialog.showErrorBox('ISKRA',err.message);app.quit()})
 app.on('window-all-closed',()=>app.quit())
 app.on('before-quit',event=>{
  if(finished)return
  event.preventDefault()
  if(closing)return
  closing=true
  Promise.allSettled([library.close(),server.close(),tools.stop(helper)]).finally(()=>{finished=true;app.quit()})
 })
}
function catalogue(){
 return main&&!main.isDestroyed()&&main.webContents.getURL().startsWith(HOME+'/')
}
function reply(data){if(!closing&&catalogue())main.webContents.send('iskra:reply',data)}
const server=serverSettings.create(dir,value=>{
 library.endpointChanged(value)
 reply({library:'server',data:value})
})
const library=tools.create({dir,exe,owner:()=>main,dialog,endpoint:()=>server.endpoint,reply,room,
 append:files=>{if(player&&helper?.stdin.writable)helper.stdin.write(JSON.stringify(files)+'\n')}
})
function lock(s){
 s.setPermissionRequestHandler((_wc,permission,cb)=>cb(permission==='clipboard-sanitized-write'||permission==='fullscreen'))
 s.setPermissionCheckHandler((_wc,p)=>p==='clipboard-sanitized-write'||p==='fullscreen')
 s.on('will-download',event=>event.preventDefault())
}
// Use the same virtual origin as the Windows build. There is no listening port
// for the catalogue. The isolated room has its own restricted message channel.
async function respond(request){
 const url=new URL(request.url)
 const start=url.origin===new URL(SETUP).origin
 if(!start&&url.origin!==HOME)return net.fetch(request,{bypassCustomProtocolHandlers:true})
 const deny=()=>new Response(null,{status:404})
 if(!['GET','HEAD'].includes(request.method))return deny()
 const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','X-Frame-Options':'DENY'}
 try{
  if(start){
   if(url.href!==SETUP)return deny()
   return new Response(fs.readFileSync(path.join(__dirname,'start.html'),'utf8').replace('/*LOOK*/',look()),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
  }
  const name=decodeURIComponent(url.pathname.slice(1))||'index.html'
  if(name==='session.js'){
   const body='window.iskraUpdateTarget='+JSON.stringify(updateTarget)+';window.iskraCross=true;window.iskraDeviceHost=true;window.iskraEndpoint='+JSON.stringify(server.endpoint)+';'
   return new Response(body,{headers:{...headers,'Content-Type':'application/javascript'}})
  }
  if(/[:\\\0]/.test(name)||name.split('/').some(part=>!part||part.startsWith('.')))return deny()
  const custom=/^plugins\/[\w.-]{1,100}\.js$/.test(name)
  const file=path.join(custom?dir:web,name)
  const stat=await fs.promises.lstat(file)
  if(!stat.isFile()||stat.size>32*1024*1024)return deny()
  headers['Content-Type']=mime[path.extname(name).slice(1)]||'application/octet-stream'
  headers['Content-Length']=String(stat.size)
  return new Response(request.method==='HEAD'?null:await fs.promises.readFile(file),{headers})
 }catch{return deny()}
}
function windowOptions(extra={}){
 return {width:1390,height:880,minWidth:720,minHeight:460,title:'ISKRA',show:false,icon,
  backgroundColor:'#121113',autoHideMenuBar:true,webPreferences:{...prefs,preload},...extra}
}
function protect(win){
 const wc=win.webContents
 wc.on('will-attach-webview',event=>event.preventDefault())
 wc.on('will-navigate',event=>event.preventDefault())
 wc.on('will-redirect',event=>event.preventDefault())
 wc.setWindowOpenHandler(({url})=>{
  if(win===main&&catalogue()&&url==='https://www.videolan.org/vlc/')shell.openExternal(url)
  return {action:'deny'}
 })
 win.on('page-title-updated',e=>e.preventDefault())
 win.once('ready-to-show',()=>{if(!closing&&!win.isDestroyed())win.show()})
 wc.on('before-input-event',(event,input)=>{
  if(input.type!=='keyDown')return
  if(input.key==='F11'){event.preventDefault();win.setFullScreen(!win.isFullScreen())}
  if(win===main&&catalogue()&&input.key==='F10'){event.preventDefault();popup.popup({window:main})}
 })
}
async function start(){
 const ses=session.defaultSession
 lock(ses)
 ses.protocol.handle('http',respond)
 const commands=[
  {label:'Управление Server…',click:openSettings},
  {label:'Папка загрузок…',click:()=>library.folder().catch(()=>library.error('Не удалось открыть папку.'))},
  {label:'Добавить плагин из файла…',click:importPlugin},
  {type:'separator'},
  {label:'Во весь экран',role:'togglefullscreen'},
  {label:'Обновить',role:'reload'},
  {type:'separator'},
  {label:'Лицензии и исходный код',click:()=>shell.showItemInFolder(path.join(__dirname,'SOURCES.txt'))},
  {label:'О приложении',click:()=>dialog.showMessageBox(main,{message:'ISKRA '+app.getVersion(),detail:'Lampa 3.5.5 · '+process.platform+' '+process.arch+'\n'+dir,buttons:['ОК']})},
  {label:'Выйти',role:'quit'}
 ]
 popup=Menu.buildFromTemplate(commands)
 Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([
  {label:'ISKRA',submenu:commands},{role:'editMenu'},{role:'windowMenu'}
 ]):null)
 ipcMain.on('iskra:request',(event,message,gesture)=>{
  if(closing||typeof message!=='string'||message.length>4194304||event.senderFrame!==event.sender.mainFrame)return
  const sender=BrowserWindow.fromWebContents(event.sender),url=event.senderFrame.url
  if(url===SETUP&&(sender===main||sender===settings)){
   if(message==='ready'||gesture)setup(sender,message)
  }else if(sender===main&&url.startsWith(HOME+'/')){
   if(message.startsWith('theme:')&&message.length<80&&validLook(message.slice(6))) {
    try{fs.writeFileSync(colors,message.slice(6),{mode:0o600})}catch{library.error('Не удалось сохранить оформление.')}
   }
   else if(message.startsWith('roomResult:')&&player&&!player.isDestroyed()&&message.length<1048576){
    try{player.webContents.send('iskra:queue',JSON.parse(message.slice(11)))}catch{}
   }
   else if(gesture&&/^update:\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(message)){
    const v=message.slice(7),installed=require('./package.json').version.split('.').map(Number)
    const change=v.split('.').map((part,i)=>Number(part)-installed[i]).find(n=>n!==0)
    if(!(change>0))return
    const file='ISKRA-'+v+'-'+updateTarget+(updateOS==='macOS'?'.zip':'.tar.gz')
    shell.openExternal('https://github.com/CyberRat-blip/ISKRA/releases/download/v'+v+'/'+file)
     .catch(()=>library.error('Не удалось открыть браузер для загрузки ISKRA.'))
   }
   else if(gesture&&message==='server')openSettings()
   else if(gesture&&message==='desktop-menu')popup.popup({window:main})
   else if(gesture&&message==='watch-together')selectRoom()
   else library.handle(message,gesture===true).catch(()=>library.error('Не удалось выполнить действие.'))
  }
 })
 main=new BrowserWindow(windowOptions())
 protect(main)
 main.once('closed',()=>{main=null;app.quit()})
 main.on('close',e=>{if(busy&&!closing)e.preventDefault()})
 try{await server.restore()}catch(e){problem=e.message}
 if(!closing)await main.loadURL(server.endpoint?HOME+'/':SETUP)
}
function openSettings(){
 if(!catalogue()||settings||busy||closing)return
 const win=settings=new BrowserWindow(windowOptions({parent:main,modal:true,...main.getBounds(),title:'ISKRA · Server'}))
 win.setMenu(null);protect(win)
 win.on('close',e=>{if(busy&&!closing)e.preventDefault()})
 win.once('closed',()=>{settings=null})
 win.loadURL(SETUP)
}
async function setup(win,message){
 if(busy||win.isDestroyed())return
 busy=true
 const initial=win===main
 const send=data=>{if(!win.isDestroyed())win.webContents.send('iskra:reply',data)}
 const next=()=>{
  busy=false;problem=''
  if(initial)main.loadURL(HOME+'/')
  else win.close()
 }
 let useFile
 try{
  if(message==='ready'){}
  else if(message==='skip')return next()
  else if(message==='help')return await shell.openExternal('https://github.com/YouROK/TorrServer/releases/latest')
  else if(message==='forget')server.forget()
  else if(message==='stop'&&!initial){await server.disconnect();return next()}
  else if(message==='auto:on'||message==='auto:off')server.remember(message==='auto:on')
  else if(message==='choose'&&!server.endpoint){
   const result=await dialog.showOpenDialog(win,{title:'Выберите Server для этой системы',properties:['openFile']})
   if(!result.canceled)await server.choose(result.filePaths[0])
   useFile=true
  }else if(message==='launch'||message==='launch-once'){
   await server.connect(null,message==='launch')
   if(server.endpoint)return next()
  }else if(message.startsWith('once:')||message.startsWith('connect:')){
   await server.connect(message.slice(message.indexOf(':')+1),message.startsWith('connect:'))
   if(server.endpoint)return next()
  }else return
  const view=server.view(initial,message==='ready'?problem:'')
  if(useFile)view.useFile=true
  send({...view,first:message==='ready'})
 }catch(error){send({error:error.message})}
 finally{busy=false}
}
async function importPlugin(){
 if(!catalogue()||settings||busy)return
 const result=await dialog.showOpenDialog(main,{title:'Добавить плагин',properties:['openFile'],filters:[{name:'JavaScript',extensions:['js']}]})
 if(result.canceled)return
 const file=result.filePaths[0],name=path.basename(file)
 if(!/^[\w-][\w.-]{0,96}\.js$/.test(name)||name==='modification.js')return library.error('Выберите JavaScript-файл с простым именем.')
 const confirm=await dialog.showMessageBox(main,{type:'warning',message:'Добавить '+name+'?',detail:'Плагин получит доступ к данным ISKRA и заменит файл с таким же именем. Устанавливайте плагины только от доверенных авторов.',buttons:['Отмена','Добавить'],defaultId:0,cancelId:0})
 if(confirm.response!==1)return
 try{
  const plugins=path.join(dir,'plugins')
  fs.mkdirSync(plugins,{recursive:true,mode:0o700})
  const tmp=path.join(plugins,randomUUID())
  await fs.promises.copyFile(file,tmp,fs.constants.COPYFILE_EXCL)
  await fs.promises.rename(tmp,path.join(plugins,name))
  const url=JSON.stringify(HOME+'/plugins/'+name)
  await main.webContents.executeJavaScript('(()=>{const url='+url+';const list=Lampa.Storage.get("plugins","[]");const old=list.find(p=>p.url===url);if(old){old.status=1;Lampa.Storage.set("plugins",list)}else Lampa.Plugins.add({url,status:1})})()')
  main.reload()
 }catch{library.error('Не удалось добавить плагин.')}
}
async function selectRoom(){
 const pick=await dialog.showOpenDialog(main,{title:'Смотреть вместе',properties:['openFile','multiSelections'],filters:[{name:'Видео',extensions:['mp4','m4v','webm','mkv','mov']}]})
 if(!pick.canceled&&pick.filePaths.length&&pick.filePaths.length<=1500&&pick.filePaths.every(p=>tools.video.test(p)))
  await room(pick.filePaths).catch(()=>library.error('Не удалось открыть совместный просмотр.'))
}
async function room(files){
 if(player||helper||closing)return
 const proc=helper=tools.launch(exe,['-auto','-saved'],dir)
 const output=readline.createInterface({input:proc.stdout})
 const target=await new Promise(resolve=>{
  const timer=setTimeout(()=>resolve(''),8000)
  const done=value=>{clearTimeout(timer);resolve(value)}
  proc.once('error',()=>done(''))
  proc.once('exit',()=>{done('');if(helper===proc)player?.close()})
  output.once('line',done)
  proc.stdin.write(JSON.stringify(files)+'\n')
 })
 if(!/^http:\/\/127\.0\.0\.1:\d+\/#/.test(target)||closing){
  await tools.stop(proc);helper=null;throw Error('room')
 }
 const partition='room-'+randomUUID()
 lock(session.fromPartition(partition))
 const win=player=new BrowserWindow(windowOptions({parent:main,title:'ISKRA · Смотрим вместе',webPreferences:{...prefs,partition,preload}}))
 protect(win)
 const onRoom=async(event,value,gesture)=>{
  if(player!==win||event.sender!==win.webContents||event.senderFrame!==event.sender.mainFrame||new URL(event.senderFrame.url).origin!==new URL(target).origin||typeof value!=='string'||value.length>24000)return
  if(value==='close')return win.close()
  if(value.startsWith('query:'))return reply({roomQuery:value.slice(6)})
  if(/^attach:[a-zA-Z0-9_-]{16}$/.test(value))return library.attach(value.slice(7))
  if(!gesture||!/^download:(movie|tv)_\d{1,14}$/.test(value)||!catalogue())return
  try{
   const row=await main.webContents.executeJavaScript('window.iskraRoomSelection?.('+JSON.stringify(value.slice(9))+')')
   if(player!==win||!row||!['add','resume'].includes(row.Cmd))throw Error()
   await library.handle((row.Cmd==='add'?'selection:':'lib:')+JSON.stringify(row),true)
  }catch{if(player===win)win.webContents.send('iskra:queue',{action:'failed'})}
 }
 ipcMain.on('iskra:room',onRoom)
 win.once('closed',()=>{ipcMain.removeListener('iskra:room',onRoom);player=null;helper=null;tools.stop(proc)})
 win.setMenu(null)
 try{
  await win.loadURL(target)
  const palette=fs.readFileSync(path.join(web,'palette.js'),'utf8')
  await win.webContents.executeJavaScript(look()+palette)
 }catch(error){if(!win.isDestroyed())win.close();throw error}
}
