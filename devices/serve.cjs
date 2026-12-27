const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'app')
const mime={webmanifest:'application/manifest+json',txt:'text/plain; charset=UTF-8',html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',woff2:'font/woff2',svg:'image/svg+xml',woff:'font/woff',png:'image/png',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp3:'audio/mpeg',wasm:'application/wasm'}
http.createServer((req,res)=>{
 try{
  if(req.headers.host!=='localhost:8181'||req.method!=='GET')throw Error()
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html'
  const f=path.resolve(root,name)
  if(!f.startsWith(root+path.sep)||name.includes(':')||!fs.statSync(f).isFile())throw Error()
  res.writeHead(200,{'Content-Type':mime[path.extname(f).slice(1)]||'application/octet-stream','Referrer-Policy':'no-referrer'})
  fs.createReadStream(f).on('error',()=>res.destroy()).pipe(res)
 }catch{res.writeHead(404).end()}
}).listen(8181,'127.0.0.1',()=>console.log('ISKRA · http://localhost:8181/'))
