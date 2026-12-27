// Windows WebView2 + Go + local Server fixture. Build desktop/Build.ps1 -TestDevices first.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const dir=fs.mkdtempSync(path.resolve('build','room-win-')),profile=path.join(dir,'TestProfile')
console.log(dir)
fs.mkdirSync(profile)
const file=n=>path.join(profile,n),exe=path.join(dir,'DeviceTest.exe')
fs.copyFileSync('desktop/bin/DeviceTest.exe',exe)
const clip=fs.readFileSync(process.argv[2]),ID='abcdefghijklmnop',Name='Local fixture One ['+ID+'].mp4'
fs.writeFileSync(file(Name),clip)
fs.writeFileSync(file('library.json'),JSON.stringify({Folder:profile,Items:[{
 ID,Key:'movie_90001',Kind:'movie',Year:'2023',Title:'Local fixture One',Name,Dir:profile,State:'ready',Done:clip.length,Total:clip.length
}]}))
let downloads=0
const fake=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1')
 if(url.pathname==='/search/')return res.end(JSON.stringify([{Title:'Local fixture Three 2025 1080p',Seed:42,Hash:'d'.repeat(40)}]))
 if(url.pathname==='/torrents')return res.end(JSON.stringify({file_stats:[{id:1,path:'movie.mp4',length:clip.length}]}))
 if(url.pathname==='/stream/movie.mp4'){downloads++;res.setHeader('Content-Length',clip.length);return res.end(clip)}
 res.writeHead(404);res.end()
})
fake.listen(18090,'127.0.0.1',()=>{
 const host=spawn(exe,['--room'],{cwd:dir,windowsHide:true})
 const timer=setTimeout(()=>host.kill(),140000)
 host.on('exit',()=>{
  clearTimeout(timer);fake.close()
  if(fs.existsSync(file('error.txt')))throw Error(fs.readFileSync(file('error.txt'),'utf8').slice(0,1100))
  assert(fs.existsSync(file('complete')))
  assert.equal(downloads,1)
  const item=JSON.parse(fs.readFileSync(file('library.json'),'utf8')).Items.find(x=>x.Key==='movie_90003')
  assert.equal(item.State,'ready')
  assert(fs.readFileSync(file(item.Name)).equals(clip))
  console.log('Windows: downloads → film → Watch Later → room → catalogue → trusted click → background download → live switch OK')
 })
})
