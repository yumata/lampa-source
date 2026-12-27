// Only the canonical release asset for the installed platform can be offered.
(() => {
 'use strict'
 const version='5.2.1'
 const repo='CyberRat-blip/ISKRA'
 const api='https://api.github.com/repos/'+repo+'/releases?per_page=20'
 const fallback='https://cyberrat-blip.github.io/ISKRA/updates.json'
 const pattern=/^(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})$/
 function newer(a,b){
  const left=a.split('.'),right=b.split('.')
  for(let i=0;i<3;i++)if(+left[i]!==+right[i])return +left[i]>+right[i]
  return false
 }
 function filename(target,v){
  if(target==='win-x64')return 'ISKRA-Devices-'+v+'-win-x64.exe'
  if(target==='tv'||target==='phone')return 'ISKRA-'+(target==='tv'?'TV':'Phone')+'-'+v+'.apk'
  if(/^(macOS|Linux)-(arm64|x64)$/.test(target))return 'ISKRA-'+v+'-'+target+(target.startsWith('macOS')?'.zip':'.tar.gz')
 }
 function latest(rows,target){
  let best
  if(!Array.isArray(rows))return
  for(const row of rows){
   if(!row||row.draft||typeof row.tag_name!=='string'||!row.tag_name.startsWith('v')||!Array.isArray(row.assets))continue
   const v=row.tag_name.slice(1)
   if(!pattern.test(v)||!newer(v,best?.version||version))continue
   const name=filename(target,v)
   if(!name)continue
   const url='https://github.com/'+repo+'/releases/download/v'+v+'/'+name
   const file=row.assets.find(f=>f?.name===name&&f.state==='uploaded'&&f.browser_download_url===url&&
    Number.isSafeInteger(f.size)&&f.size>0&&f.size<=512*1024*1024&&/^sha256:[0-9a-f]{64}$/.test(f.digest))
   if(file)best={version:v,digest:file.digest.slice(7),url}
  }
  return best
 }
 async function fetchReleases(){
  for(const url of [api,fallback]){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500)
   try{
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:controller.signal})
    if(response.ok){
     const rows=await response.json()
     if(Array.isArray(rows))return rows
    }
   }catch{}finally{clearTimeout(timer)}
  }
 }
 function attach(button,tell){
  function offer(label,action){
   button.setAttribute('aria-label',label)
   button.title=label
   button.hidden=false
   button.onclick=event=>{
    event.stopPropagation()
    if(!button.disabled)action()
   }
  }
  function busy(working){
   button.disabled=working
   button.setAttribute('aria-busy',String(working))
  }
  const failure=()=>{busy(false);tell('Не удалось обновить ISKRA. Повторите попытку.')}
  if(window.iskraWebBuild){
   // Only reload this tab when the user requests activation of a complete cache.
   const workers=navigator.serviceWorker
   if(!workers||!window.iskraWorker)return
   let pending=false,timeout
   function reload(){clearTimeout(timeout);location.reload()}
   function show(reg){
    offer('Обновить ISKRA и перезагрузить страницу',()=>{
     if(!reg.waiting)return reload()
     pending=true
     busy(true)
     timeout=setTimeout(()=>{pending=false;failure()},15000)
     reg.waiting.postMessage('iskra:activate')
    })
   }
   workers.addEventListener('controllerchange',()=>{
    if(pending)reload()
    else if(workers.controller&&hadController)offer('Открыть новую версию ISKRA',reload)
   })
   const hadController=!!workers.controller
   window.iskraWorker.then(reg=>{
    if(!reg)return
    function observe(){
     const next=reg.installing
     if(reg.waiting&&reg.active)show(reg)
     if(next)next.addEventListener('statechange',()=>{
      if(next.state==='installed'&&reg.active&&next!==reg.active)show(reg)
     })
    }
    observe()
    reg.addEventListener('updatefound',observe)
    if(reg.active&&!reg.installing&&!reg.waiting)reg.update().catch(()=>{})
   }).catch(()=>{})
   return
  }
  // A page served by a paired PC or TV is updated by its host.
  if(window.iskraHome)return
  const target=window.iskraUpdateTarget
  if(!target||!filename(target,version))return
  async function check(){
   const rows=await fetchReleases()
   if(!rows){
    window.addEventListener('online',check,{once:true})
    return
   }
   const latestBuild=latest(rows,target)
   if(!latestBuild)return
   const label='Скачать ISKRA '+latestBuild.version
   const android=target==='phone'||target==='tv'
   const path='/app-update/'+latestBuild.version
   function download(){
    if(android){
     location.assign(path+'/'+latestBuild.digest)
     return
    }
    if(window.iskraCross)window.iskraShell.postMessage('update:'+latestBuild.version)
    else window.open(path,'_blank')
    busy(true)
    tell('Загрузка ISKRA '+latestBuild.version+' в браузере')
    setTimeout(()=>busy(false),3000)
   }
   offer(label,download)
   if(android){
    window.iskraUpdateStatus=status=>{
     busy(status==='downloading')
     if(status==='failed'){offer(label,download);failure()}
     if(status==='ready')offer('Установить ISKRA '+latestBuild.version,download)
    }
    if(window.iskraPendingUpdate)window.iskraUpdateStatus(window.iskraPendingUpdate)
   }
  }
  check().catch(()=>{})
 }
 window.IskraUpdates={attach,version}
})()
