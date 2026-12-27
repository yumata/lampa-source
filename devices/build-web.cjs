// Run after npm run build:iskra. Only the web asset manifest is packaged.
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..'), build=path.join(root,'build')
const dir=fs.mkdtempSync(path.join(build,'web-'))
for(const entry of fs.readFileSync(path.join(build,'iskra-assets.txt'),'utf8').trim().split(/\r?\n/)){
 if(!entry||/[:\\]|\.\.|^\/|\.(exe|dll|zip|7z|apk|jar|cmd|ps1|bat)$/i.test(entry))throw Error('Invalid web file')
 const dest=path.join(dir,'app',entry)
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 fs.copyFileSync(path.join(build,'iskra',entry),dest)
}
fs.writeFileSync(path.join(dir,'app','session.js'),"window.iskraPlatform=new URLSearchParams(location.search).has('tv')?'tv':'web';\n")
fs.copyFileSync(path.join(root,'LICENSE'),path.join(dir,'app','LICENSE.txt'))
fs.copyFileSync(path.join(__dirname,'serve.cjs'),path.join(dir,'serve.cjs'))
fs.writeFileSync(path.join(dir,'README.txt'),'ISKRA · Запустите node serve.cjs и откройте http://localhost:8181/ в браузере. Для пульта добавьте ?tv к адресу. Можно разместить только содержимое app на своём HTTP-сервере. Для синхронизации откройте значок телефона в одной домашней сети с телевизором. Используйте отдельный Server для просмотра.\n')
console.log(dir)
