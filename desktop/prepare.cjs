// Assemble the desktop web root from this checkout, never from a downloaded app.min.js.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname,'..')
const out = path.join(root,'build','iskra')
const files = new Set()
function include(source, name) {
  const stat = fs.lstatSync(source)
  if (stat.isDirectory()) {
    for (const part of fs.readdirSync(source)) include(path.join(source,part),path.join(name,part))
    return
  }
  if (!stat.isFile() || /\.(exe|dll|msi|apk|jar|zip|7z|rar|bat|cmd|ps1)$/i.test(name)) throw Error('Unexpected web asset: '+name)
  const target = path.join(out,name)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.copyFileSync(source,target)
  files.add(name.replaceAll('\\','/'))
}
for(const dir of ['css','fonts','img','sound','vender']) include(path.join(root,'public',dir),dir)
include(path.join(root,'public/youtube.html'),'youtube.html')
include(path.join(root,'index/github/webos'),'webos')
include(path.join(root,'src/lang'),'lang')
include(path.join(root,'dest/app.min.js'),'app.min.js')
include(path.join(__dirname,'Room/public/sound.js'),'sound.js')
include(path.join(__dirname,'Resources/web'),'')
const media = path.join(root,'node_modules','mediabunny')
include(path.join(media,'dist','bundles','mediabunny.min.mjs'),'vendor/mediabunny.js')
include(path.join(media,'LICENSE'),'vendor/mediabunny-LICENSE.txt')
for (const [name,file] of [['peerjs','peerjs.min.js'],['jsqr','jsQR.js']]) {
  const lib = path.join(root,'node_modules',name)
  include(path.join(lib,'dist',file),'vendor/'+file)
  include(path.join(lib,'LICENSE'),'vendor/'+name+'-LICENSE.txt')
}
fs.writeFileSync(path.join(root,'build','iskra-assets.txt'), [...files].sort().join('\n'))
console.log('ISKRA web assets:',files.size)
