// Run with Playwright and an unpacked Electron executable. No production profile.
const { _electron }=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),http=require('node:http')
const project=path.resolve('build/packages/test-shell')
const dir=fs.mkdtempSync(path.resolve('build','shell-test-'))
const exe=path.resolve(process.argv[2])
const clip=path.resolve(process.argv[3])
const id='testclip00000001',title='Локальное видео',name='Memory ['+id+'].mp4'
const file=path.join(dir,name)
fs.copyFileSync(clip,file)
const size=fs.statSync(file).size
fs.writeFileSync(path.join(dir,'library.json'),JSON.stringify({Folder:dir,Items:[{ID:id,Dir:dir,Name:name,Title:title,State:'ready',Key:'movie_7001',Kind:'movie',Total:size,Done:size}]}))
let probes=0
const server=http.createServer((req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*')
 if(req.url==='/echo'){probes++;res.end('MatriX.153')}
 else if(req.url==='/settings')res.end('{}')
 else if(req.url.startsWith('/search/'))res.end('[]')
 else{res.statusCode=404;res.end()}
})
async function run(){
 console.log('QA:',dir)
 const address='http://127.0.0.1:'+server.address().port
 for(let stage=0;stage<3;stage++){
  const shell=await _electron.launch({executablePath:exe,args:['--user-data-dir='+dir,'--mute-audio','--disable-background-networking',project],timeout:30000,env:{...process.env,ELECTRON_DISABLE_SECURITY_WARNINGS:'false'}})
  const proc=shell.process()
  const errors=[]
  proc.stderr.on('data',data=>{if(/Uncaught|Unhandled|exception|ERR_FAILED/i.test(String(data)))console.log(String(data).slice(0,300))})
  const screen=await shell.firstWindow()
  screen.setDefaultTimeout(18000)
  const snap=label=>screen.screenshot({path:path.join(dir,label+'.png')})
  try{
   assert.equal(await shell.evaluate(({app})=>app.getPath('userData')),dir)
   const win=await shell.browserWindow(screen)
   const before=await win.evaluate(w=>w.id)
   screen.on('pageerror',e=>errors.push(e.message))
   await screen.route('**/*',request=>{
    const u=new URL(request.request().url())
    if(u.hostname==='localhost'||u.hostname==='127.0.0.1'||u.hostname==='setup.iskra.invalid')return request.continue()
    return request.abort()
   })
   if(stage===0){
    await screen.waitForSelector('#submit:enabled')
    assert.ok(await screen.locator('#remember').isChecked())
    await screen.fill('#address',address)
    await snap('connection')
    await screen.click('#submit')
   }else if(stage===2){
    await screen.waitForSelector('#submit:enabled')
    assert.equal(await screen.locator('#address').inputValue(),address)
    assert.equal(await screen.locator('#remember').isChecked(),false)
    await screen.click('#skip')
   }
   await screen.waitForSelector('#cinema .tools',{timeout:25000})
   await screen.waitForSelector('#dawn',{state:'detached'})
   assert.equal(await win.evaluate(w=>w.id),before)
   assert.equal(await screen.evaluate(()=>window.iskraEndpoint),stage===2?'':address)
   assert.equal(await screen.evaluate(()=>typeof require),'undefined')
   assert.equal(await screen.evaluate(()=>window.iskraCross),true)
   assert.equal(await screen.evaluate(()=>typeof window.chrome?.webview?.postMessage),'function')
   await screen.waitForFunction(()=>!!window.iskraAudioBase)
   if(stage===0){
    const serverText=await screen.evaluate(async()=>await (await fetch(window.iskraEndpoint+'/echo')).text())
    assert.equal(serverText,'MatriX.153')
    await screen.locator('.jobsIcon').click()
    await screen.locator('[data-job="'+id+'"]').waitFor()
    await snap('library')
    const readyRoom=shell.waitForEvent('window',{timeout:13000})
    await screen.locator('[data-job] [data-val=room]').first().click()
    const privateRoom=await readyRoom
    await privateRoom.waitForFunction(()=>!document.querySelector('#setup')?.hidden&&document.querySelector('#filename')?.textContent.includes('Memory'))
    assert.equal(await privateRoom.evaluate(()=>typeof window.iskraShell),'undefined')
    await privateRoom.close()
    console.log('Isolated room and local playlist OK')
    const play=screen.locator('[data-job] .dlBtns .primary').first()
    await screen.evaluate(()=>{
     document.addEventListener('playing',e=>{if(e.target.currentSrc?.includes('127.0.0.1')&&e.target.readyState>=2)window.testPlaying=true},true)
    })
    await play.click()
    await screen.waitForTimeout(1000)
    await snap('played')
    await screen.waitForFunction(()=>window.testPlaying)
    console.log('Server, sandbox, library, local video OK')
   }else if(stage===1){
    await screen.locator('.tools [data-go=devices]').click()
    await screen.locator('[data-pair=mobile]').waitFor()
    assert.equal(await screen.locator('[data-pair=start]').count(),0)
    await screen.locator('#cinemaDialog .cancel').click()
    const setting=shell.waitForEvent('window',{timeout:12000})
    await screen.evaluate(()=>{
     const b=document.createElement('button')
     b.style.cssText='position:fixed;z-index:999999999;top:120px;left:45px;padding:12px;'
     b.id='test';b.textContent='Test';b.onclick=()=>chrome.webview.postMessage('server')
     document.body.appendChild(b)
    })
    await screen.locator('#test').click()
    const other=await setting
    await other.locator('#stop').waitFor()
    await other.locator('#remember').uncheck()
    await other.locator('#skip:enabled').click()
    console.log('Automatic entry, device menu and opt-out OK')
   }else console.log('Skipped connection without probing OK')
   assert.equal(probes,stage===0?2:3)
   assert.deepEqual(errors,[])
  }catch(e){
   await snap('error-'+stage).catch(()=>{})
   console.error('Stage',stage,screen.url(),errors,await screen.evaluate(()=>[document.body?.innerText?.slice(0,280),Boolean(window.iskraShell),Boolean(window.iskraAudioBase)]).catch(()=>'?'))
   throw e
  }finally{await shell.close()}
 }
}
server.listen(0,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
