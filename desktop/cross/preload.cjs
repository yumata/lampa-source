'use strict'
const {contextBridge,ipcRenderer}=require('electron')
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
