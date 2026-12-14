const $=s=>document.querySelector(s)
const field=$('textarea'), status=$('.verdict'), submit=$('#submit'), share=$('#share'), dialog=$('dialog')
const labels={keysmash:'Keysmash',salad:'Word salad',bullshit:'Bullshit',actual:'Actual sentence'}
const bonus=key=>MULTIPLIER[key]>1?'\u00d7'+MULTIPLIER[key]:''
const verdictLabel=key=>[labels[key],bonus(key)].filter(Boolean).join(' ')
const faces=[
'M6 7l4 4m0-4-4 4m8-4 4 4m0-4-4 4M6 16l3-2 3 2 3-2 3 2',
'M6 9q2-5 4 0m4 0h4M7 15q2-3 5 0t5 0',
'M6 9h4m4 0h4M9 16l7-2',
'M8 8v2m8-2v2M7 14q5 7 10 0']
$('#categories').innerHTML=Object.entries(labels).map(([key,label],i)=>`<span data-key="${key}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.7"/><path d="${faces[i]}"/></svg>${label}${bonus(key)?`<strong>${bonus(key)}</strong>`:''}</span>`).join('')
const tray=$('#categories'), sticker=document.createElement('i')
sticker.id='sticker'
sticker.hidden=true
sticker.setAttribute('aria-hidden','true')
tray.prepend(sticker)
function placeSticker(){
 const target=tray.querySelector('.active')
 if(!target)return
 sticker.style.setProperty('--x',target.offsetLeft+'px')
 sticker.style.setProperty('--y',target.offsetTop+'px')
 sticker.style.width=target.offsetWidth+'px'
 sticker.style.height=target.offsetHeight+'px'
}
const resizeSticker=new ResizeObserver(placeSticker)
resizeSticker.observe(tray)
for(const label of tray.querySelectorAll('[data-key]'))resizeSticker.observe(label)
function mark(key){
 const prior=tray.querySelector('.active')
 if(prior?.dataset.key===key)return
 for(const label of tray.querySelectorAll('[data-key]'))label.classList.toggle('active',label.dataset.key===key)
 sticker.hidden=!key
 sticker.classList.toggle('moving',!!prior && !!key)
 if(!key)return
 placeSticker()
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const target=tray.querySelector('.active')
 const direction=prior && target.offsetLeft<prior.offsetLeft ? -1 : 1
 for(const el of [sticker,target]){
   el.getAnimations().filter(a=>a.animationName==='rock').forEach(a=>a.currentTime=0)
   el.getAnimations().filter(a=>a.id==='land').forEach(a=>a.cancel())
   el.animate([{rotate:prior?'-3deg':'-12deg',scale:prior?'1':'.78'},
     {offset:.5,rotate:(direction*4)+'deg',scale:'1.03'},
     {offset:.8,rotate:'-5deg',scale:'1.015'},{rotate:'-3deg',scale:'1'}],
     {id:'land',duration:450,easing:'ease-out'})
 }
}
let revision=0,timer,current,busy=false
const storage='perplexed-press-live'
let games=[]
try{games=JSON.parse(localStorage.getItem(storage)||'[]').map(g=>({...g,value:finalScore(g.tokens,g.verdict)}))}catch{}
function limitInput(){
 if(!inputTokenizer)return false
 const ids=playerIds(inputTokenizer,field.value.trimEnd())
 if(ids.length<=63)return false
 const pos=field.selectionStart
 // Never end a paste inside a multibyte character.
 for(let n=63;n>=0;n--){
   const prefix=inputTokenizer.decode(ids.slice(0,n),{skip_special_tokens:false,clean_up_tokenization_spaces:false})
   if(field.value.startsWith(prefix)&&playerIds(inputTokenizer,prefix).length<=63){
     field.value=prefix
     field.setSelectionRange(Math.min(pos,prefix.length),Math.min(pos,prefix.length))
     break
   }
 }
 return true
}
function sizeType(value){
 const measure=$('.ruled').clientWidth
 const len=Math.max(1,Array.from(value).length)
 const max=measure<500?22:30
 const min=measure<500?16:20
 const size=Math.min(max,Math.max(min,Math.sqrt(400*measure/len)*.63))
 $('.ruled').style.fontSize=Math.floor(size)+'px'
}
function resize(){
 sizeType(field.value)
 field.style.height='auto'
 field.style.height=field.scrollHeight+'px'
}
field.oncompositionstart=()=>{composing=true}
field.oncompositionend=()=>{composing=false;field.dispatchEvent(new Event('input'))}
field.oninput=()=>{
 if(composing)return
 status.textContent=limitInput()?'63-token limit reached.':''
 resize()
 clearTimeout(timer)
 const id=++revision,text=field.value.trimEnd()
 if(!text.trim() || !inputTokenizer || busy){mark(null);return}
 timer=setTimeout(async()=>{
  try{
   const result=await (await engine).classify(text)
   if(id===revision)mark(result?.verdict)
  }catch{if(id===revision)status.textContent='Couldn’t read the sentence. Try scoring it again.'}
 },160)
}
const fmt=n=>Math.round(n).toLocaleString('en-US')
function display(game,record=false){
 const update=()=>render(game,record)
 if(matchMedia('(prefers-reduced-motion: reduce)').matches || !!current===!!game)return update()
 if(document.startViewTransition)return document.startViewTransition(update)
 const parts=['h1','article','.actions'].map($)
 const before=parts.map(el=>el.getBoundingClientRect())
 update()
 parts.forEach((el,i)=>{
   const a=before[i], b=el.getBoundingClientRect()
   el.animate([{transformOrigin:'top left',transform:`translate(${a.x-b.x}px,${a.y-b.y}px) scale(${a.width/b.width},${a.height/b.height})`},
     {transformOrigin:'top left',transform:'none'}],{duration:520,easing:'cubic-bezier(.22,.8,.23,1)'})
 })
}
function render(game,record){
 current=game
 revision++
 clearTimeout(timer)
 status.textContent=''
 document.body.classList.toggle('result',!!game)
 for(const s of ['#heat','#legend','#share','#again','#tally'])$(s).hidden=!game
 field.hidden=!!game
 submit.hidden=!!game||!ready
 startButton.hidden=!!game||!!ready
 mark(game?.verdict)
 if(!game){
  field.value=''
  resize()
  field.focus()
  return
 }
 $('#badge').textContent=record?'New high score!':'Your score'
 $('output').textContent=fmt(game.value)
 $('#tally div').style.fontSize='clamp(26px,'+Math.min(10,113/fmt(game.value).length)+'vw,'+Math.min(116,1150/fmt(game.value).length)+'px)'
 sizeType(sentence(game))
 const colors=['#244fba','#4a43bc','#713ac2','#8c35b7','#ae2c91','#d72056','#d8322a','#df4800']
 $('#heat').replaceChildren(...game.tokens.map(({text,bits},i)=>{
  const el=document.createElement('span')
  el.textContent=text
  el.style.color=colors[Math.min(7,Math.max(0,Math.floor(bits/2)))]
  el.style.animationDelay=(i*700/game.tokens.length)+'ms'
  return el
 }))
 $('#heat').scrollTop=0
 window.scrollTo(0,0)
}
submit.onclick=async()=>{
 if(busy)return
 if(!ready){startGame();if(!field.value.trim())return}
 if(!field.value.trim()){field.focus();status.textContent='Give me a sentence first.';return}
 busy=field.readOnly=$('#history').disabled=true
 clearTimeout(timer)
 revision++
 status.textContent='Reading your sentence…'
 try{
  if(!inputTokenizer)await ready
  limitInput()
  const {tokens,verdict}=await engine.score(field.value.trimEnd())
  const game={tokens,verdict,value:finalScore(tokens,verdict)}
  const record=games.length&&games.every(g=>g.value<game.value)
  games.unshift(game)
  games=games.slice(0,30)
  try{localStorage.setItem(storage,JSON.stringify(games))}catch{}
  display(game,record)
 }catch(err){console.error(err);status.textContent='Scoring failed. Try reloading in CPU mode.';const a=document.createElement('a');a.href='?safe';a.textContent=' Open CPU mode';status.append(a)}
 finally{busy=field.readOnly=$('#history').disabled=false}
}
field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit.click()}}
$('#again').onclick=()=>display(null)
const sentence=game=>game.tokens.map(t=>t.text).join('')
function show(title){
 $('h2').textContent=title
 $('#content').replaceChildren()
 dialog.showModal()
 return $('#content')
}
$('#history').onclick=()=>{
 const box=show('History')
 if(!games.length)box.textContent='Your scored sentences will appear here.'
 for(const game of games){
  const b=document.createElement('button')
  b.innerHTML='<span></span><strong></strong>'
  b.firstChild.textContent=sentence(game)
  b.lastChild.textContent=fmt(game.value)
  b.onclick=()=>{dialog.close();display(game)}
  box.append(b)
 }
}
$('#help').onclick=()=>{
 show('How to play').innerHTML='<p>Write a sentence that makes sense to a human and catches a language model off guard. Press Enter to score it.</p><p>The highlighted face shows how your writing reads so far. Keysmash and word salad keep the base score. Bullshit earns 1.2&times; and an actual sentence earns 1.5&times;. A surprising word earns more when the words around it are predictable. Each token contributes up to 18 bits. The first three tokens count for 25%, 50% and 75% while the model gets its bearings. We divide the weighted bits by the token count plus four and apply bonuses before converting to points.</p><p>After scoring, the parts the model saw coming turn blue. Its biggest surprises turn orange.</p>'
}
dialog.onclick=e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close()}
window.addEventListener('resize',()=>{if(!field.hidden)resize();else if(current)sizeType(sentence(current))})
