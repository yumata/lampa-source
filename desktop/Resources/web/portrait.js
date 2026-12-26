// Offline profile artwork. Only identifiers from these two palettes may
// resolve to SVG. User images enter the profile as raster JPEGs.
window.IskraPortrait=(()=>{
const ink='#211f2b',milk='#fff1d6'
const dot=(x,y,r,c=ink)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const path=(d,c)=>`<path fill="${c}" d="${d}"/>`
const line=(d,c=ink,w=3)=>`<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`
const svg=(v,body)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+(v==='100 100'?512:1440)+'" height="'+(v==='100 100'?512:360)+'" viewBox="0 0 '+v+'">'+body+'</svg>')
const eyes=(y=54,r=4,c=ink)=>dot(34,y,r,c)+dot(66,y,r,c)
const cheeks=()=>dot(24,61,5,'#f8877c')+dot(76,61,5,'#f8877c')
const nose=path('M43 61 Q50 58 57 61 Q50 73 43 61',ink)
const smile=line('M44 65Q50 72 56 65')
const pets=[
 ['Лис','🦊','#63496e',path('M11 16L39 30Q50 27 61 30L89 16L84 48Q94 84 50 92Q6 84 16 48Z','#fb854a')+path('M17 24L33 32L20 42M83 24L67 32L80 42','#983c35')+path('M12 51Q35 48 50 69Q65 48 88 51Q93 82 50 92Q7 82 12 51',milk)+eyes(49)+nose],
 ['Космос','🚀','#f19782',path('M15 104Q14 75 50 74Q86 75 85 104','#dddadc')+dot(50,48,39,'#fcf6e7')+dot(50,48,33,'#5a5070')+dot(50,51,29,'#27233c')+line('M27 39Q34 26 47 26','#b7b1e4',5)+eyes(53,4,'#8ee6e3')+line('M43 61Q50 68 57 61','#8ee6e3')+path('M78 10L81 18L89 21L81 24L78 32L75 24L67 21L75 18Z',milk)],
 ['Кот','🐱','#e7a76d',path('M11 59L15 17L37 31Q50 28 63 31L85 17L89 59C91 101 9 101 11 59','#292632')+eyes(54,9,'#a4d7ad')+eyes(54,4)+line('M42 67Q47 71 50 65Q53 71 58 67','#f5b6ae',2.7)+line('M11 60L26 63M11 69L26 67M89 60L74 63M89 69L74 67',milk,2)],
 ['Панда','🐼','#75b7ad',dot(24,27,16)+dot(76,27,16)+dot(50,55,38,milk)+eyes(51,12)+eyes(49,4,milk)+nose+line('M43 69Q50 75 57 69')],
 ['Цыплёнок','🐥','#df7870',path('M9 99Q6 58 15 42Q25 25 44 23Q33 9 50 13L55 23Q70 9 66 27Q96 38 91 99Z','#ffe08e')+eyes(48)+cheeks()+path('M37 56Q50 48 63 56Q50 72 37 56','#ed8642')],
 ['Лягушка','🐸','#42566a',dot(29,36,19,'#90c777')+dot(71,36,19,'#90c777')+path('M8 61Q7 27 50 28Q93 27 92 61C92 97 8 97 8 61','#90c777')+dot(29,36,11,milk)+dot(71,36,11,milk)+dot(29,35,5)+dot(71,35,5)+cheeks()+line('M37 59Q50 71 63 59')],
 ['Зайка','🐇','#b898c6',path('M26 40C3 -5 36 -7 42 33L58 33C64 -7 97 -5 74 40C127 112 -27 112 26 40',milk)+line('M24 17L32 35M76 17L68 35','#f5b5aa',6)+eyes(56)+cheeks()+smile],
 ['Призрак','👻','#58709c',path('M16 82V52C16 5 84 5 84 52L84 83L67 77L50 86L33 77Z','#efeaf8')+eyes(47,5)+dot(50,59,5)+path('M13 10L16 19L25 22L16 25L13 34L10 25L1 22L10 19Z','#ffd099')]
]
const sky=(top,bottom,art)=>`<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><path fill="url(#s)" d="M0 0H600V150H0Z"/>`+art
const seq=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('')
const stars=seq(59,i=>dot((i*173)%598,(i*i*11+7)%96,i%7===0?1.4:.68,'#fff2da'))
const hills=(a,b,c)=>path('M0 106L84 55L148 91L211 62L298 104L425 49L511 87L596 41L600 45V150H0Z',a)+path('M0 80L109 111L159 79L230 115L321 86L403 116L529 67L600 82V150H0Z',b)+path('M0 94Q120 149 280 117T600 99V150H0Z',c)
const banners=[
 ['Перевал',sky('#784765','#ffb371',dot(361,72,43,'#ffe0af')+hills('#a6555b','#773e50','#432b40'))],
 ['Орбита',sky('#18182f','#715690',stars+dot(416,68,48,'#ef9e85')+path('M371 50Q367 101 459 91A48 48 0 0 1 371 50','#be6677')+line('M373 68C225 158 608 25 458 62','#f7cbaf',5)+dot(136,49,12,'#a098d6'))],
 ['Город',sky('#243d69','#e68184',stars+dot(448,63,35,'#ffcc9d')+seq(30,i=>{const x=i*21,h=25+i*37%66;return path('M'+x+' 150v-'+h+'h23v'+h+'Z',i%2?'#28223e':'#3d3656')+seq(3,n=>path('M'+(x+5+n*5)+' '+(159-h+6*((i*n)%4))+'h3v4h-3Z',i%4?'#ffcfa5':'#aca2cd'))}))],
 ['Лунный лес',sky('#163849','#79aea3',stars+dot(215,51,26,milk)+hills('#497c77','#275963','#143542')+seq(49,i=>{const x=i*13,h=22+(i*29)%46;return path('M'+x+' 150l13 -'+h+'l13 '+h+'Z','#132b39')}))],
 ['Море',sky('#7d95b0','#ffc5aa',dot(418,68,30,'#fff0c0')+path('M0 82H600V150H0Z','#4c7693')+seq(16,i=>line('M'+(373+i*17%57)+' '+(85+i*4)+'h'+(7+(i*29)%41),'#efc59c',2))+path('M239 95V34L202 95M245 95V57L264 95','#fff3d8')+path('M197 100H269L258 111H208Z','#2c3147')+path('M0 123Q105 108 292 134T600 110V150H0Z','#224059'))],
 ['Дюны',sky('#ab5741','#ffcf8d',dot(158,62,36,'#ffe6aa')+path('M0 128Q125 122 292 43Q401 101 600 75V150H0Z','#ee9a59')+path('M292 43Q240 96 197 112L360 132L600 75Q401 101 292 43','#bd5a3b')+path('M0 106Q191 73 352 116T600 97V150H0Z','#803742')+path('M0 141Q172 167 428 95L600 124V150H0Z','#522b3a'))]
]
const presets={
 photo:pets.map(([name,icon,bg,body])=>({name,icon,url:svg('100 100',path('M0 0H100V100H0Z',bg)+body)})),
 cover:banners.map(([name,body])=>({name,url:svg('600 150',body)}))
}
function src(value,kind){
 if(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value||''))return value
 const n=/^preset:(\d+)$/.exec(value||'')
 return n&&presets[kind][+n[1]]?.url||''
}

// Store a bounded local original for recropping. Neither files nor paths
// are part of the friends/sync payload. The final crop works without IndexedDB.
function original(id,op,record){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('iskra-profile-images',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('images')
  open.onerror=open.onblocked=()=>reject(Error())
  open.onsuccess=()=>{
   const db=open.result
   const tx=db.transaction('images',op==='get'?'readonly':'readwrite')
   const store=tx.objectStore('images')
   const r=op==='set'?store.put(record,id):op==='get'?store.get(id):store.delete(id)
   tx.oncomplete=()=>{db.close();resolve(r.result)}
   tx.onabort=tx.onerror=()=>{db.close();reject(Error())}
  }
 })
}
const clear=uid=>Promise.allSettled(['photo','cover'].map(k=>original(uid+'/'+k,'remove')))
const camera='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6h4l2-3h6l2 3h4v15H3Z"/><circle cx="12" cy="13" r="4"/></svg>'
const upload='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5"/></svg>'
function edit({person,dialog,box,store,finish}){
 const q=s=>box.querySelector(s),each=(s,fn)=>box.querySelectorAll(s).forEach(fn)
 const draft={...person,cropKeys:{...person.cropKeys}},changed={}
 let kind='photo',pending=false,version=0
 box.classList.add('identityStudio')
 const headline=q('h2').textContent
 box.insertAdjacentHTML('beforeend',`
 <div class="styleEditor">
  <div class="identityCard">
   <button class="profileBackdrop" data-kind="cover" aria-label="Загрузить обложку" title="Загрузить обложку"><span></span><i>${camera}</i></button>
   <div class="identityLine"><button class="profileFace" data-kind="photo" aria-label="Загрузить аватар" title="Загрузить аватар"><span></span><i>${camera}</i></button>
    <label>Имя профиля<input name="profileName" maxlength="32" placeholder="Как тебя зовут?" autocomplete="off"></label>
   </div>
  </div>
  <div class="imageTabs"><button data-kind="photo">Аватар</button><button data-kind="cover">Обложка</button></div>
  <div class="styleChoices"></div>
  <div class="styleActions">
   <button class="loadImage">${upload} Загрузить</button>
   <button class="adjustImage">Настроить кадр</button>
   <button class="resetImage">Убрать</button>
   <input hidden type="file" accept="image/png,image/jpeg,image/webp">
  </div>
  <div class="profileInfo"><span>Картинки хранятся на этом компьютере.</span><label>Для друзей <select aria-label="Значок для друзей"></select></label></div>
  <div class="formFoot"><button class="secondary" data-go="cancel">Отмена</button><button class="primary keepProfile">Сохранить</button></div>
 </div>
 <section class="cropEditor" hidden>
  <div class="cropField"><div class="cropWindow"><canvas tabindex="0" aria-label="Перемести изображение мышью или стрелками"></canvas><i></i></div></div>
  <div class="cropZoom"><button data-zoom="-1" aria-label="Уменьшить">−</button><input type="range" aria-label="Масштаб" min="1" max="5" step=".01" value="1"><button data-zoom="1" aria-label="Увеличить">+</button><output>100%</output></div>
  <p>Перетащи изображение мышью. Колесо меняет масштаб.</p>
  <div class="formFoot"><button class="resetCrop">По центру</button><button class="secondary cancelCrop">Назад</button><button class="primary acceptCrop">Применить</button></div>
 </section>
 <span class="styleError" role="alert"></span>`)
 const name=q('[name=profileName]'),file=q('[type=file]'),emoji=q('select'),note=q('.styleError')
 name.value=person.name||''
 for(const icon of new Set([person.avatar||'🍿','🍿','🎬','🐇','🐱','🦊','🐦','🌙','🚀',...pets.map(x=>x[1])]))emoji.add(new Option(icon,icon))
 emoji.onchange=()=>{draft.avatar=emoji.value;draft.chosen=true;paint()}
 function paint(){
  for(const k of ['photo','cover']){
   const img=src(draft[k],k),frame=q('.identityCard [data-kind="'+k+'"] span')
   frame.replaceChildren()
   if(img){const el=new Image();el.src=img;el.alt='';el.draggable=false;frame.append(el)}
   else if(k==='photo')frame.textContent=draft.chosen?draft.avatar:(Array.from(name.value.trim())[0]?.toUpperCase()||'🍿')
  }
 }
 name.oninput=()=>{note.textContent='';if(!draft.photo)paint()}
 function show(k){
  kind=k;note.textContent='';paint()
  each('[data-kind]',b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)))
  const group=q('.styleChoices')
  group.dataset.mode=kind;group.replaceChildren()
  presets[kind].forEach(({name,url,icon},i)=>{
   const b=document.createElement('button'),img=new Image()
   img.src=url;img.alt=name;img.draggable=false;b.append(img);b.title=name
   const value='preset:'+i
   b.setAttribute('aria-pressed',String(draft[kind]===value))
   b.onclick=()=>{
    draft[kind]=value;changed[kind]=null;delete draft.cropKeys[kind]
    if(icon){emoji.value=icon;draft.avatar=icon;draft.chosen=true}
    show(k)
   }
   group.append(b)
  })
  q('.adjustImage').disabled=q('.resetImage').disabled=!src(draft[kind],kind)
 }
 each('[data-kind]',b=>b.onclick=()=>{
  if(pending)return
  show(b.dataset.kind)
  if(b.closest('.identityCard'))file.click()
 })
 q('.resetImage').onclick=()=>{
  draft[kind]='';delete draft.cropKeys[kind];changed[kind]=null
  if(kind==='photo')draft.chosen=false
  show(kind)
 }
 q('.loadImage').onclick=()=>{file.value='';file.click()}
 const readImage=async source=>{
  if(typeof source==='string'){
   const img=new Image();img.src=source;await img.decode();return img
  }
  return createImageBitmap(source)
 }
 async function prepare(f){
  if(pending)return
  if(f&&(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>12*1024*1024)){note.textContent='Выбери JPEG, PNG или WebP до 12 МБ.';return}
  const rev=++version
  pending=true;note.textContent='';q('.styleEditor').inert=true
  try{
   let saved=changed[kind]
   if(!f&&!saved&&draft.cropKeys[kind]){
    saved=await original(draft.uid+'/'+kind,'get').catch(()=>null)
    if(saved?.token!==draft.cropKeys[kind])saved=null
   }
   const source=f||saved?.source||src(draft[kind],kind)
   const bitmap=await readImage(source)
   if(!box.isConnected||!dialog.open||rev!==version){bitmap.close?.();return}
   if(!bitmap.width||!bitmap.height)throw Error()
   crop(bitmap,source,f?null:saved)
  }catch{note.textContent='Не удалось открыть изображение. Выбери другой файл.'}
  finally{pending=false;q('.styleEditor').inert=false}
 }
 file.onchange=()=>{const f=file.files[0];file.value='';if(f)prepare(f)}
 q('.adjustImage').onclick=()=>prepare()
 function crop(bitmap,source,saved){
  const face=kind==='photo',canvas=q('canvas'),ctx=canvas.getContext('2d'),zoom=q('[type=range]')
  const w=canvas.width=face?512:1440,h=canvas.height=face?512:360
  const fit=Math.max(w/bitmap.width,h/bitmap.height)
  const veil=q('.cropWindow i'),bg=document.createElement('canvas')
  const reduction=Math.min(1,1200/Math.max(bitmap.width,bitmap.height))
  bg.width=Math.max(1,Math.round(bitmap.width*reduction));bg.height=Math.max(1,Math.round(bitmap.height*reduction))
  bg.getContext('2d').drawImage(bitmap,0,0,bg.width,bg.height)
  veil.style.backgroundImage='url("'+bg.toDataURL('image/jpeg',.8)+'")'
  let z=saved?.z||1,x=saved?.x||0,y=saved?.y||0,drag
  const limit=(v,d)=>Math.max(-d,Math.min(d,v))
  function draw(){
   const dw=bitmap.width*fit*z,dh=bitmap.height*fit*z
   x=limit(x,Math.max(0,(dw-w)/2));y=limit(y,Math.max(0,(dh-h)/2))
   veil.style.width=(100*dw/w)+'%';veil.style.height=(100*dh/h)+'%'
   veil.style.left=(50+100*x/w)+'%';veil.style.top=(50+100*y/h)+'%'
   ctx.fillStyle='#28232a';ctx.fillRect(0,0,w,h)
   ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,(w-dw)/2+x,(h-dh)/2+y,dw,dh)
   zoom.value=z;q('output').textContent=Math.round(z*100)+'%'
   zoom.style.setProperty('--amount',((z-1)*25)+'%')
  }
  function magnify(next,px=0,py=0){
   const old=z;z=Math.min(5,Math.max(1,next))
   x=px-(px-x)*z/old;y=py-(py-y)*z/old;draw()
  }
  function back(){
   bitmap.close?.();canvas.onpointerdown=canvas.onpointermove=canvas.onwheel=null
   q('h2').textContent=headline;q('.styleEditor').hidden=false;q('.cropEditor').hidden=true
   box.onCropKey=null;show(kind);q('.adjustImage').focus({preventScroll:true})
  }
  q('.styleEditor').hidden=true;q('.cropEditor').hidden=false
  q('h2').textContent=face?'Настроить аватар':'Настроить обложку'
  q('.cropField').classList.toggle('circle',face);draw();canvas.focus({preventScroll:true})
  zoom.oninput=()=>magnify(+zoom.value)
  each('[data-zoom]',b=>b.onclick=()=>magnify(z+Number(b.dataset.zoom)*.15))
  canvas.onwheel=e=>{
   e.preventDefault();const r=canvas.getBoundingClientRect()
   magnify(z*Math.exp(-e.deltaY*.0016),(e.clientX-r.left)*w/r.width-w/2,(e.clientY-r.top)*h/r.height-h/2)
  }
  canvas.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,a:e.clientX,b:e.clientY,x,y}
  }
  canvas.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return
   const r=canvas.getBoundingClientRect()
   x=drag.x+(e.clientX-drag.a)*w/r.width;y=drag.y+(e.clientY-drag.b)*h/r.height;draw()
  }
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=()=>drag=null
  q('.resetCrop').onclick=()=>{x=y=0;z=1;draw()}
  q('.cancelCrop').onclick=back
  box.onCropKey=e=>{
   if(e.key==='Escape'||e.key==='Backspace'&&e.target===canvas){back();return true}
   if(e.target!==canvas)return false
   const p={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
   if(!p)return false
   x+=p[0]*w*.015;y+=p[1]*w*.015;draw();return true
  }
  q('.acceptCrop').onclick=()=>{
   const resized=document.createElement('canvas')
   resized.width=face?320:1440;resized.height=face?320:360
   const out=resized.getContext('2d');out.imageSmoothingQuality='high'
   out.drawImage(canvas,0,0,resized.width,resized.height)
   draft[kind]=resized.toDataURL('image/jpeg',.88)
   const token=draft.cropKeys[kind]=crypto.randomUUID()
   changed[kind]={source,x,y,z,token};back()
  }
 }
 q('.keepProfile').onclick=async()=>{
  if(pending)return
  if(!name.value.trim()){note.textContent='Укажи имя профиля.';name.focus();return}
  draft.name=name.value.trim()
  try{store(draft)}catch{note.textContent='Не хватило места для сохранения. Попробуй уменьшить изображение.';return}
  pending=true;box.inert=true
  const writes=Object.entries(changed).map(([k,v])=>original(draft.uid+'/'+k,v?'set':'remove',v))
  await Promise.allSettled(writes)
  finish()
 }
 show('photo')
 if(!draft.name)name.focus()
}
return {src,edit,clear}
})()
