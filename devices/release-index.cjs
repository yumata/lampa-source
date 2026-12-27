// Mirror the release metadata needed by clients when the public GitHub API is rate limited.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const {version:v}=require('../desktop/cross/package.json')
const [artifacts,pages]=process.argv.slice(2)
if(!artifacts||!pages||!/^\d+\.\d+\.\d+$/.test(v))throw Error('Expected a release directory and a GitHub Pages directory')
const names=['ISKRA-Devices-'+v+'-win-x64.exe','ISKRA-TV-'+v+'.apk','ISKRA-Phone-'+v+'.apk']
for(const arch of ['arm64','x64'])names.push('ISKRA-'+v+'-Linux-'+arch+'.tar.gz','ISKRA-'+v+'-macOS-'+arch+'.zip')
async function main(){
 const assets=[]
 for(const name of names){
  const file=path.join(artifacts,name),hash=crypto.createHash('sha256')
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||!stat.size)throw Error('Invalid release file '+name)
  for await(const chunk of fs.createReadStream(file))hash.update(chunk)
  assets.push({name,size:stat.size,state:'uploaded',digest:'sha256:'+hash.digest('hex'),
   browser_download_url:'https://github.com/CyberRat-blip/ISKRA/releases/download/v'+v+'/'+name})
 }
 fs.writeFileSync(path.join(pages,'updates.json'),JSON.stringify([{tag_name:'v'+v,assets}],null,2)+'\n')
}
main().catch(error=>{console.error(error);process.exitCode=1})
