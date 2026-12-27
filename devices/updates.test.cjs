const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const script=fs.readFileSync(path.join(__dirname,'../desktop/Resources/web/updates.js'),'utf8')
const digest='a'.repeat(64),version=require('../desktop/cross/package.json').version
const files={
 'win-x64':v=>'ISKRA-Devices-'+v+'-win-x64.exe',
 'phone':v=>'ISKRA-Phone-'+v+'.apk','tv':v=>'ISKRA-TV-'+v+'.apk',
 ...Object.fromEntries(['Linux-arm64','Linux-x64','macOS-arm64','macOS-x64'].map(target=>
  [target,v=>'ISKRA-'+v+'-'+target+(target.startsWith('Linux')?'.tar.gz':'.zip')]))
}
function release(v,platform){
 const name=files[platform](v)
 return {tag_name:'v'+v,assets:[{name,state:'uploaded',digest:'sha256:'+digest,size:128,
  browser_download_url:'https://github.com/CyberRat-blip/ISKRA/releases/download/v'+v+'/'+name}]}
}
async function mount(target,rows,options={}){
 const actions=[],requests=[],alerts=[]
 const button={hidden:true,setAttribute(k,v){this[k]=v}}
 const window={iskraUpdateTarget:target,iskraCross:/^(macOS|Linux)/.test(target),
  iskraShell:{postMessage:s=>actions.push(s)},open:url=>actions.push(url),addEventListener(){},...options}
 const fetch=async(url,opts)=>{
  requests.push(url)
  assert.equal(opts.credentials,'omit')
  assert.equal(opts.referrerPolicy,'no-referrer')
  return {ok:!options.failFirst||requests.length>1,json:async()=>rows}
 }
 vm.runInNewContext(script,{window,location:{assign:url=>actions.push(url)},fetch,AbortController,setTimeout:()=>0,clearTimeout(){}})
 assert.equal(window.IskraUpdates.version,version)
 window.IskraUpdates.attach(button,s=>alerts.push(s))
 await new Promise(resolve=>setImmediate(resolve))
 return {button,actions,requests,alerts,window,click:()=>button.onclick({stopPropagation(){}})}
}
for(const target in files)test(target+' offers only its own newer asset and waits for a click',async()=>{
 const other=target==='tv'?'phone':'tv'
 const u=await mount(target,[release('6.1.0',other),release('5.9.9',target),release('5.10.0',target)])
 assert.equal(u.button.hidden,false)
 assert.match(u.button.title,/5\.10\.0/)
 assert.deepEqual(u.actions,[])
 assert.equal(u.requests.length,1)
 u.click()
 if(target==='tv'||target==='phone'){
  assert.deepEqual(u.actions,['/app-update/5.10.0/'+digest])
  u.window.iskraUpdateStatus('downloading');u.click()
  assert.equal(u.actions.length,1)
  u.window.iskraUpdateStatus('ready')
  assert.match(u.button.title,/Установить/)
 }else assert.deepEqual(u.actions,[target==='win-x64'?'/app-update/5.10.0':'update:5.10.0'])
})
test('no prompt for older, missing, draft, incomplete or redirected assets',async()=>{
 const a=release('6.0.0','phone'),b=release('6.1.0','phone'),c=release('6.2.0','phone')
 a.assets[0].browser_download_url='https://example.invalid/a.apk'
 b.assets[0].digest=null
 c.assets[0].state='open'
 const u=await mount('phone',[null,a,b,c,{...release('6.3.0','phone'),draft:true},
  release(version,'phone'),release('5.1.1','phone'),release('7.0.0-rc.1','phone'),release('8.1.1','tv')])
 assert.equal(u.button.hidden,true)
 assert.deepEqual(u.alerts,[])
})
test('Pages fallback, silent outage and paired clients',async()=>{
 const next=[release('5.10.0','tv')]
 const u=await mount('tv',next,{failFirst:true})
 assert.equal(u.requests.length,2)
 assert.match(u.requests[1],/github\.io\/ISKRA\/updates.json$/)
 assert.equal(u.button.hidden,false)
 const down=await mount('tv',null)
 assert.equal(down.button.hidden,true)
 assert.deepEqual(down.alerts,[])
 assert.deepEqual((await mount('tv',next,{iskraHome:'http://localhost:18765'})).requests,[])
})
