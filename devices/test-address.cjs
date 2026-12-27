// Interactive form checks without connecting to a real Server or catalogue.
const {chromium,webkit,devices}=require('playwright')
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const output=fs.mkdtempSync(path.resolve('build','address-test-'))
async function run(ios){
 const browser=ios?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME,chromiumSandbox:true})
 const app=ios?'https://app.invalid':'http://localhost:8181'
 const root=ios?path.resolve(process.argv[2]):path.resolve('build/iskra')
 const address=ios?'https://media.invalid':'http://192.168.1.23:8090'
 try{
  const page=await browser.newPage({...devices[ios?'iPhone 13':'Pixel 5'],locale:'ru-RU',serviceWorkers:'block'})
  const el=s=>page.locator(s).first(),click=s=>el(s).click()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message.slice(0,150)))
  page.setDefaultTimeout(13000)
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url())
   if(url.origin!==app)return route.abort()
   const name=decodeURIComponent(url.pathname).slice(1)||'index.html'
   if(!ios&&name==='session.js')return route.fulfill({body:"window.iskraPlatform='phone'",contentType:'application/javascript'})
   const file=path.resolve(root,name)
   if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
   return route.fulfill({status:404})
  })
  await page.addInitScript(({address})=>{
   if(!localStorage['cinema-v2-local']){
    const c={id:7002,title:'Тестовый фильм',original_title:'Test',media_type:'movie',source:'tmdb'}
    localStorage.setItem('cinema-v2-local',JSON.stringify({history:[c]}))
    localStorage.setItem('file_view',JSON.stringify({100:{card:'movie_7002',duration:90,time:3,percent:3,updated:10}}))
   }
   const get=window.fetch.bind(window)
   window.responses=0
   window.fetch=async(url,opts)=>{
    const target=new URL(url.url||url,location.href)
    if(target.origin!==address)return get(url,opts)
    if(target.pathname==='/echo'){
     if(!window.responses++)return new Response('unrelated')
     return new Response('MatriX.1')
    }
    if(window.testNoServer)throw new TypeError('Failed to fetch')
    if(target.pathname==='/settings')return new Response('{}')
    if(target.pathname==='/search/')return new Response(JSON.stringify([{Title:'Тестовый фильм',Hash:'a'.repeat(40),Size:9000,Seed:1,Peer:1}]))
    throw Error('Unexpected operation')
   }
  },{address})
  const ready=async()=>{
   await el('#cinema .tools').waitFor()
   await page.waitForSelector('#dawn',{state:'detached'})
  }
  const play=async()=>{
   await click('nav [data-go=media]')
   await click('.tile[data-key="movie_7002"] .tileOpen')
   await click('.filmHero [data-go=play]')
   if(ios)await click('[data-pick=server]')
  }
  try{
   await page.goto(app+'/',{waitUntil:'domcontentloaded'})
   await ready()
   await play()
   await el('[data-mobile-code]').waitFor()
   await click('[data-manual-server]')
   const field=el('.serverSetup [type=url]'),status=el('.serverSetup [role=status]')
   if(ios){
    await field.fill('192.168.1.147:18765')
    await field.press('Enter')
    assert.equal(await el('[data-home-link]').getAttribute('href'),'http://192.168.1.147:18765/#pair')
    assert.equal(await page.evaluate(()=>window.responses),0)
    await click('[data-manual-server]')
    await field.fill('http://192.168.1.23:8090')
    await field.press('Enter')
    assert.match(await status.innerText(),/HTTPS/)
    await field.fill(address)
   }else{
    const parts=page.locator('.serverSetup .ipEntry input')
    assert.equal(await parts.count(),5)
    await parts.nth(0).focus()
    await page.keyboard.type('1921681')
    await page.waitForFunction(()=>document.activeElement===document.querySelectorAll('.ipEntry input')[3])
    await page.keyboard.type('14718765')
    assert.deepEqual(await parts.evaluateAll(fields=>fields.map(f=>f.value)),['192','168','1','147','18765'])
    await parts.nth(2).fill('287')
    await click('[data-connect]')
    assert.match(await status.innerText(),/255/)
    await parts.nth(0).fill('192168001023')
    assert.deepEqual(await parts.evaluateAll(fields=>fields.map(f=>f.value)),['192','168','1','23','8090'])
   }
   assert.equal(await page.evaluate(()=>window.responses),0)
   await click('[data-connect]')
   await page.waitForFunction(()=>document.querySelector('.serverSetup [role=status]').innerText.includes('другая служба'))
   assert.equal(await page.evaluate(()=>localStorage.getItem('iskra-server-url')),null)
   await page.screenshot({path:path.join(output,ios?'ios.png':'phone.png'),scale:'css'})
   await el(ios?'.serverSetup [type=url]':'.ipEntry input:last-child').press('Enter')
   await el('.sourceUnit [data-go=inspect]').waitFor()
   assert.equal(await page.evaluate(()=>window.iskraEndpoint),address)
   assert.equal(await page.evaluate(()=>window.responses),2)
   await page.reload({waitUntil:'domcontentloaded'});await ready()
   assert.equal(await page.evaluate(()=>window.iskraEndpoint),address)
   await play()
   await el('.sourceUnit').waitFor()
   assert.equal(await page.evaluate(()=>window.responses),0)
   await page.evaluate(()=>{window.testNoServer=true})
   await click('[data-go=retryStream]')
   await page.locator('#cinemaDialog').filter({hasText:'Нет ответа от Server'}).waitFor()
   await page.evaluate(()=>{window.testNoServer=false})
   await click('[data-go=retryStream]')
   await el('.sourceUnit').waitFor()
   assert.deepEqual(errors,[])
   console.log(ios?'WebKit':'Android layout','failed probe, Enter, requested movie, automatic reuse OK')
  }catch(e){
   await page.screenshot({path:path.join(output,'error.png'),scale:'css'})
   console.error(errors,await page.evaluate(()=>document.querySelector('#cinemaDialog')?.innerText?.slice(0,240)))
   throw e
  }
 }finally{await browser.close()}
}
console.log(output)
run(false).then(()=>run(true)).catch(e=>{console.error(e);process.exitCode=1})
