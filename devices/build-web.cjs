// Run after npm run build:iskra. This directory is also the allowlist for Pages.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const root=path.resolve(__dirname,'..'),build=path.join(root,'build'),pwa=path.join(__dirname,'pwa')
const dir=fs.mkdtempSync(path.join(build,'web-')),app=path.join(dir,'app')
const files=new Set()
function write(name,body){
 if(!name||/[:\\]|\.\.|^\/|(^|\/)\./.test(name)||!/\.(?:js|html|css|svg|png|ico|jpg|woff2?|eot|ttf|wasm|ogg|txt|webmanifest)$|^vender\/jassub\/COPYRIGHT$/i.test(name))throw Error('Invalid web file: '+name)
 fs.mkdirSync(path.dirname(path.join(app,name)),{recursive:true})
 fs.writeFileSync(path.join(app,name),body)
 files.add(name)
}
for(const entry of fs.readFileSync(path.join(build,'iskra-assets.txt'),'utf8').trim().split(/\r?\n/)){
 if(['lang/README.md','fonts/SegoeUI/demo.html'].includes(entry))continue
 write(entry,fs.readFileSync(path.join(build,'iskra',entry)))
}
for(const name of ['session.js','manifest.webmanifest','iskra-180.png','iskra-192.png','iskra-512.png','shelf-db.js','file-writer.js','pocket.js','pocket.css']){
 write(name,fs.readFileSync(path.join(pwa,name)))
}
const index=fs.readFileSync(path.join(app,'index.html'),'utf8')
 .replace('maximum-scale=1.0, user-scalable=no','viewport-fit=cover')
 .replace('<title>ISKRA</title>',[
  '<title>ISKRA</title>',
  '<link rel="manifest" href="./manifest.webmanifest">',
  '<link rel="apple-touch-icon" sizes="180x180" href="./iskra-180.png">',
  '<meta name="apple-mobile-web-app-title" content="ISKRA">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="referrer" content="no-referrer">',
  '<link rel="license" href="./LICENSE.txt">',
  '<link rel="author" href="https://github.com/CyberRat-blip/ISKRA/tree/iskra-tv">'
 ].join('\n    '))
 .replace('<meta name="referrer" content="never">','')
 .replace('</head>','<link rel="stylesheet" href="./pocket.css">\n</head>')
 .replace('<script src="./cinema.js">','<script src="./shelf-db.js"></script>\n    <script src="./pocket.js"></script>\n    <script src="./cinema.js">')
if(!index.includes('./pocket.js'))throw Error('Missing app entry')
write('index.html',index)
write('LICENSE.txt',fs.readFileSync(path.join(root,'LICENSE')))
write('SOURCES.txt','ISKRA · https://github.com/CyberRat-blip/ISKRA/tree/iskra-tv\nLampa · GPL-2.0 · LICENSE.txt\nPeerJS · MIT · vendor/peerjs-LICENSE.txt\njsQR · Apache 2.0 · vendor/jsqr-LICENSE.txt\nMediabunny 1.66.8 · MPL-2.0 · vendor/mediabunny-LICENSE.txt · https://www.npmjs.com/package/mediabunny/v/1.66.8\nTweetNaCl.js · public domain · vendor/TweetNaCl-LICENSE.txt\n')
const assets=[...files].filter(name=>/^[^/]+\.(?:js|css|html|png|webmanifest)$|^(icons|css|vendor)\//.test(name)||
 /^(vender\/(?:jquery|keypad|navigator|notify|qrcode|scrollbar|hls|dash)\/|webos\/webOSTV\.js|lang\/(?:ru|en|meta)\.js|fonts\/.*\.woff$)/.test(name)).sort()
const worker=fs.readFileSync(path.join(pwa,'sw.js'),'utf8')
const hash=crypto.createHash('sha256').update(worker)
for(const name of assets)hash.update(name).update(fs.readFileSync(path.join(app,name)))
write('sw.js',"const revision='"+hash.digest('hex').slice(0,16)+"', assets="+JSON.stringify(assets)+"\n"+worker)
fs.writeFileSync(path.join(app,'.nojekyll'),'')
fs.copyFileSync(path.join(__dirname,'serve.cjs'),path.join(dir,'serve.cjs'))
fs.writeFileSync(path.join(dir,'README.txt'),'ISKRA · https://cyberrat-blip.github.io/ISKRA/\nЗапустите node serve.cjs и откройте http://localhost:8181/. Для пульта добавьте ?tv. Для своего сайта скопируйте только содержимое app на HTTPS-хостинг. Для просмотра выберите свой файл, прямую ссылку, плагин или отдельный Server. Инструкция и исходный код — https://github.com/CyberRat-blip/ISKRA/tree/iskra-tv/devices\n')
console.log(dir)
