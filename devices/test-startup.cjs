// Run from the repository root after desktop/Build.ps1 -TestStartup.
const fs=require('node:fs'), path=require('node:path'), http=require('node:http')
const {spawn}=require('node:child_process'), assert=require('node:assert/strict')
const dir=fs.mkdtempSync(path.resolve('build','startup-'))
const exe=path.join(dir,'StartupTest.exe'),file=name=>path.join(dir,'TestProfile',name)
fs.copyFileSync('desktop/bin/StartupTest.exe',exe)
let mode,probes=0
const server=http.createServer((req,res)=>{
 if(req.url==='/echo')probes++
 res.end(mode==='failed'||(mode==='once' && probes===1)?'unrelated':'MatriX.153')
})
async function check(){
 const address='http://127.0.0.1:'+server.address().port
 const env={...process.env,ISKRA_QA_PORT:String(server.address().port)}
 for(mode of ['connect','auto','failed','once','skip','legacy']){
  probes=0
  if(mode==='legacy'){
   // An old picker remembers paths even on cancellation. A service is up.
   fs.writeFileSync(file('server-choice.json'),JSON.stringify({Address:address,File:path.join(dir,'Server.exe'),Digest:'A'.repeat(64),UseFile:true}))
  }
  await new Promise((resolve,reject)=>{
   const host=spawn(exe,[mode==='legacy'?'auto':mode,address],{env,cwd:dir,windowsHide:true,timeout:35000})
   host.on('error',reject)
   host.on('exit',code=>code===0?resolve():reject(Error('Startup failed: '+mode+' in '+dir)))
  })
  for(const log of ['error.txt','test.log']) if(fs.existsSync(file(log))) throw Error(fs.readFileSync(file(log),'utf8'))
  assert.equal(fs.readFileSync(file('verified'),'utf8'),mode==='legacy'?'auto':mode)
  if(mode==='skip')assert.equal(probes,0)
  else assert.ok(probes>=1)
  console.log(mode,'OK, probes',probes)
 }
}
server.listen(0,'127.0.0.1',()=>check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
