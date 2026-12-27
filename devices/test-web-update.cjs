// Serve two consecutive web builds on loopback without contacting GitHub.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const http=require('node:http'),{chromium}=require('playwright')
const folder=path.resolve(process.argv[2])
let revision=1
const app=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 const file=path.resolve(folder,url.pathname.slice(7)||'index.html')
 if(!url.pathname.startsWith('/ISKRA/')||!file.startsWith(folder+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){
  res.writeHead(404);return res.end()
 }
 const mime={'.js':'application/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'}
 res.writeHead(200,{'Cache-Control':'no-store','Content-Type':(mime[path.extname(file)]||'application/octet-stream')})
 if(url.pathname==='/ISKRA/sw.js'){
  const worker=fs.readFileSync(file,'utf8')
  return res.end(worker.replace(/const revision='\w+'/, "const revision='build"+revision+"'"))
 }
 fs.createReadStream(file).pipe(res)
})
async function test(){
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME})
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))})
 try{
  const url='http://127.0.0.1:'+server.address().port+'/ISKRA/'
  const page=await browser.newPage({viewport:{width:360,height:780},hasTouch:true})
  await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort())
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.waitForSelector('#cinema .tools')
  await page.waitForSelector('#dawn',{state:'detached'})
  const button=page.locator('.updateIcon')
  assert.equal(await button.isVisible(),false)
  revision=2
  await page.evaluate(async()=>{localStorage.setItem('test-profile','ok');await (await window.iskraWorker).update()})
  await button.waitFor({state:'visible'})
  assert(await page.evaluate(()=>!!document.querySelector('header .tools')&&document.querySelector('header .tools').getBoundingClientRect().right<=innerWidth))
  assert(await page.evaluate(async()=>!!(await window.iskraWorker).waiting))
  await Promise.all([page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()}),button.click()])
  await page.waitForSelector('#cinema .tools')
  assert.equal(await button.isVisible(),false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('test-profile')),'ok')
  assert.deepEqual(await page.evaluate(async()=>(await caches.keys()).filter(k=>k.startsWith('iskra-shell:'))),['iskra-shell:/ISKRA/:build2'])
  console.log('Web update: waiting worker, user activation, new cache, retained profile OK')
 }finally{await browser.close();server.close()}
}
test().catch(err=>{console.error(err);process.exitCode=1})
