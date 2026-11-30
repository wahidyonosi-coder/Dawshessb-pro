const CACHE_NAME='dawhisab-shell-v1'
const APP_SHELL=['/','/index.html','/manifest.webmanifest','/offline.html']

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME)
    await cache.addAll(APP_SHELL)
    const response=await fetch('/index.html')
    if(response.ok){
      const html=await response.clone().text()
      await cache.put('/index.html',response)
      const assets=[...html.matchAll(/(?:src|href)="([^\"]+\\.(?:js|css)(?:\\?[^\"]*)?)"/g)].map(match=>new URL(match[1],self.location.origin).href)
      if(assets.length)await cache.addAll(assets)
    }
    await self.skipWaiting()
  })())
})
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dawhisab-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))
})
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET')return
  const url=new URL(request.url)
  if(url.origin!==self.location.origin)return
  if(url.pathname.startsWith('/rest/')||url.pathname.startsWith('/auth/')||url.pathname.startsWith('/storage/')||url.pathname.startsWith('/functions/'))return
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put('/index.html',copy))}
      return response
    }).catch(async()=>{
      const cached=await caches.match('/index.html')
      return cached||caches.match('/offline.html')
    }))
    return
  }
  if(request.destination==='script'||request.destination==='style'||request.destination==='font'||request.destination==='image'){
    event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{
      if(response.ok&&response.type==='basic'){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy))}
      return response
    })))
  }
})
