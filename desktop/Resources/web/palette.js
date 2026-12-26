// Shared by the startup form, main WebView and the private room player.
;(()=>{
 const themes={
  ember:['Искра','#121113','#201e21','#302d30','#ff927e','#fff8f4','#bdb2b3'],
  ocean:['Океан','#0b131f','#152338','#23344c','#80c5ff','#f1f7ff','#b0c2d9'],
  pine:['Хвоя','#0d1715','#182a25','#243d35','#79dab1','#f2fff9','#afc9bd'],
  iris:['Ирис','#151221','#241f36','#362f50','#bda6ff','#faf5ff','#c2b8d8'],
  rose:['Вишня','#1d1017','#301e29','#462d3c','#ff98b4','#fff5f8','#d7b8c6'],
  slate:['Графит','#101113','#1e2023','#303337','#dde2e9','#fafbff','#b8bec6']
 }
 const fallback='ember,,#121113,#201e21,#302d30'
 let saved=window.iskraLook
 if(!saved)try{saved=localStorage.getItem('iskra-theme')}catch{}
 if(typeof saved!=='string'||!Object.hasOwn(themes,saved.split(',')[0]))saved=fallback
 const custom=x=>/^#[0-9a-f]{6}$/i.test(x||'')?x:''
 function accent(hex){
  // Keep custom colours visible on dark panels and dark labels readable.
  const rgb=hex.slice(1).match(/../g).map(n=>parseInt(n,16))
  const light=()=>rgb.reduce((v,n,i)=>v+[.2126,.7152,.0722][i]*(n<=10?n/3294.6:((n/255+.055)/1.055)**2.4),0)
  while(light()<.36)for(let i=0;i<3;i++)rgb[i]+=Math.ceil((255-rgb[i])*.06)
  return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')
 }
 function paint(key,hex){
  const [,canvas,panel,surface,base,paper,muted]=themes[key],color=accent(custom(hex)||base)
  const root=document.documentElement
  root.dataset.scheme=key
  root.toggleAttribute('data-custom-accent',!!custom(hex))
  for(const [k,v] of Object.entries({canvas,panel,surface,paper,muted,accent:color,
    'accent-hover':'color-mix(in srgb, '+color+' 73%, white)',
    raised:'color-mix(in srgb, '+surface+' 90%, white)',
    'theme-glow':'color-mix(in srgb, '+color+' 16%, transparent)'}))root.style.setProperty('--'+k,v)
  return [key,custom(hex),canvas,panel,surface].join(',')
 }
 function restore(){paint(...saved.split(','))}
 function save(key,hex){
  saved=paint(key,hex)
  try{localStorage.setItem('iskra-theme',saved)}catch{}
  window.chrome?.webview?.postMessage('theme:'+saved)
 }
 window.IskraPalette={themes,paint,save,restore,selection:()=>saved.split(',').slice(0,2)}
 restore()
})()
