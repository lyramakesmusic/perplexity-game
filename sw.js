const NAME='perplexed-shell-2'
const start=new URL('./',self.location).href
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(NAME)
 await c.add(new Request(start,{cache:'reload'}))
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url)
 if(r.method!=='GET')return
 if(r.mode==='navigate' && u.origin===location.origin){
   if(u.searchParams.has('safe'))return
   e.respondWith((async()=>{
     try{
       const resp=await fetch(r)
       if(resp.ok){const copy=resp.clone();e.waitUntil(caches.open(NAME).then(c=>c.put(start,copy)).catch(()=>{}));return resp}
     }catch{}
     return (await (await caches.open(NAME)).match(start))||Response.error()
   })())
 }else if(u.hostname==='cdn.jsdelivr.net'){
   e.respondWith((async()=>{
     const cache=await caches.open(NAME)
     const match=await cache.match(r)
     if(match)return match
     const resp=await fetch(r)
     if(resp.ok)await cache.put(r,resp.clone()).catch(()=>{})
     return resp
   })())
 }
})
