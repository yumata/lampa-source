'use strict'
const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame&&/^http:\/\/127\.0\.0\.1:\d+$/.test(location.origin)){
 contextBridge.exposeInMainWorld('iskraRoomBridge',{
  postMessage(value){
   if(typeof value==='string'&&value.length<24000)
    ipcRenderer.send('iskra:room',value,navigator.userActivation.isActive)
  },
  addEventListener(name,handler){
   if(name==='message'&&typeof handler==='function')ipcRenderer.on('iskra:queue',(_,data)=>handler({data}))
  }
 })
}
// Expose no Electron objects, filesystem methods, command names or raw events.
if(process.isMainFrame && ['http://localhost:8181','http://setup.iskra.invalid'].includes(location.origin)){
 contextBridge.exposeInMainWorld('iskraShell',{
  postMessage(message){
   if(typeof message==='string'&&message.length<=4194304)
    ipcRenderer.send('iskra:request',message,navigator.userActivation.isActive)
  },
  addEventListener(name,callback){
   if(name==='message'&&typeof callback==='function')
    ipcRenderer.on('iskra:reply',(_,data)=>callback({data}))
  }
 })
}
