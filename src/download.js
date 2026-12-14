const assets='https://huggingface.co/lyraaaa/perplexity-game/resolve/47203f23c6bb33cb49ab5688f008b0d82f3739a3'
const size=650119033
const bar=document.querySelector('#loading progress')
const caption=document.querySelector('#loading span')
const retry=document.querySelector('#retry')
const loading=document.querySelector('#loading')
const downloadMessage=msg=>{caption.textContent=msg}
const safeStart=new URLSearchParams(location.search).has('safe')
const mobile=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
 (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
const useCPU=safeStart || (mobile && !new URLSearchParams(location.search).has('gpu'))
let cachePromise
async function cachedJSON(url){
 const cache=await cachePromise
 const hit=await cache?.match(url)
 if(hit)return hit.json()
 const r=await fetch(url)
 if(!r.ok)throw Error('Tokenizer unavailable')
 const json=await r.json()
 if(cache)await cache.put(url,new Response(JSON.stringify(json))).catch(()=>{})
 return json
}
// Release large temporary buffers without waiting for a JS garbage collection.
function discardBuffer(view){
 if(view.buffer.transfer) view.buffer.transfer(0)
}
async function fetchModelCached(url){
 const cache=await cachePromise
 const chunk=16*1024*1024, key=i=>url+'?part='+i
 const bytes=new Uint8Array(size+lensExtra).subarray(0,size)
 if(cache){
   downloadMessage('Checking saved model...')
   let offset=0
   for(; offset<size; offset+=chunk){
     const hit=await cache.match(key(offset))
     if(!hit)break
     const data=new Uint8Array(await hit.arrayBuffer())
     if(data.length!==Math.min(chunk,size-offset))break
     bytes.set(data,offset)
     discardBuffer(data)
   }
   if(offset>=size)return bytes
 }
 const r=await fetch(url)
 if(!r.ok)throw Error('Model download failed')
 const reader=r.body.getReader()
 let used=0,prev=-1
 for(;;){
   const {done,value}=await reader.read()
   if(done)break
   bytes.set(value,used)
   used+=value.byteLength
   discardBuffer(value)
   const percent=Math.floor(100*used/size)
   if(prev!==percent){
     bar.value=percent
     downloadMessage('Downloading model · '+percent+'% of 620 MiB')
     prev=percent
   }
 }
 if(used!==size)throw Error('Incomplete model')
 downloadMessage('Saving model…')
 if(cache)try{
   for(let i=0;i<size;i+=chunk)await cache.put(key(i),new Response(bytes.subarray(i,i+chunk)))
 }catch(e){console.warn('Offline model storage unavailable',e)}
 return bytes
}
async function boot(){
 try{
   try{cachePromise=window.caches?.open('perplexed-assets-v1').catch(()=>null)}catch{}
   downloadMessage('Loading tokenizer...')
   bar.hidden=false
   if(!safeStart && location.protocol!=='file:' && 'serviceWorker' in navigator){
     try{
       await navigator.serviceWorker.register('./sw.js')
       await Promise.race([navigator.serviceWorker.ready,new Promise(resolve=>setTimeout(resolve,1800))])
       if(!navigator.serviceWorker.controller)await Promise.race([
         new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true})),
         new Promise(resolve=>setTimeout(resolve,1500))])
     }catch{}
   }
   await loadTokenizer(assets).then(tok=>{
     inputTokenizer=tok
     if(field.value && !composing)field.dispatchEvent(new Event('input'))
   })
   const m=await initModel({forceProvider:useCPU?'wasm':null,modelUrl:assets+'/qwen35_08b_q4.onnx',tokenizerBaseUrl:assets,onStatus:msg=>{
     if(msg.startsWith('compiling')){bar.removeAttribute('value');downloadMessage(useCPU?'Starting model on CPU...':'Starting model…')}
   }})
   loading.hidden=true
   return m
 }catch(err){
   console.error(err)
   downloadMessage('Couldn’t load the model. Check your connection.')
   bar.hidden=true
   retry.hidden=false
   return null
 }
}
retry.onclick=()=>location.reload()
let inputTokenizer,composing=false
let ready
const startButton=document.querySelector('#startModel')
function startGame(){
 if(!ready){
   startButton.hidden=true
   document.querySelector('#submit').hidden=false
   ready=boot()
 }
 return ready
}
if(mobile || safeStart){
 bar.hidden=true
 startButton.hidden=false
 document.querySelector('#submit').hidden=true
 downloadMessage('First play downloads 620 MiB. Scoring runs on this device.')
 startButton.onclick=startGame
}else startGame()
let latest,serial=Promise.resolve(),generation=0
function queue(fn){
 const task=serial.then(fn)
 serial=task.catch(()=>{})
 return task
}
function checkText(text,tokenizer){
 if(tokenizer.encode(text,{add_special_tokens:false}).length>63)throw Error('Try a shorter sentence (63 tokens max).')
}
const engine={
 classify(text){
   if(latest?.text===text)return latest.task
   const id=++generation
   const task=queue(async()=>{
     const m=await ready
     if(!m||id!==generation)return null
     checkText(text,m.tokenizer)
     return classify(text)
   })
   latest={text,task}
   return task
 },
 async score(text){
   const state=await this.classify(text)
   if(!state)throw Error('Model unavailable. Reload to retry.')
   const result=await queue(()=>score(text))
   const verdict=state.verdict
   return {...result,verdict}
 }
}
