const CACHE='pvt-app-midnight-aurora-v78';
const CORE=['./','./index.html','./css/style.css','./css/liquid-glass.css','./css/premium-refresh.css','./css/whatsapp-navigation.css','./css/custom-keyboard.css','./js/whatsapp-navigation.js','./js/app.js','./js/entry.js','./js/i18n.js','./js/push.js','./js/chat.js','./js/custom-keyboard.js','./js/call.js','./js/call-history.js','./js/social.js','./js/stories.js','./js/admin.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const MAX_DYNAMIC_ASSETS=100;
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
function isStaticAsset(request,url){
  if(request.method!=='GET'||url.origin!==self.location.origin||request.destination==='document')return false;
  return /\.(?:css|js|mjs|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|webmanifest)$/i.test(url.pathname);
}
async function trimAssetCache(cache){
  const keys=await cache.keys();
  const coreUrls=CORE.map(path=>new URL(path,self.location.origin).href);
  const dynamic=keys.filter(request=>!coreUrls.includes(request.url));
  if(dynamic.length>MAX_DYNAMIC_ASSETS)await Promise.all(dynamic.slice(0,dynamic.length-MAX_DYNAMIC_ASSETS).map(request=>cache.delete(request)));
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).then(async response=>{
      if(response.ok){const cache=await caches.open(CACHE);await cache.put('./index.html',response.clone());}
      return response;
    }).catch(()=>caches.match('./index.html')));
    return;
  }
  if(!isStaticAsset(request,url))return;
  // Versioned cache-first assets avoid repeat network traffic; a cache-version bump refreshes releases.
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const cached=await cache.match(request);
    if(cached)return cached;
    try{
      const response=await fetch(request);
      if(response.ok){await cache.put(request,response.clone());await trimAssetCache(cache);}
      return response;
    }catch{return Response.error();}
  }));
});
self.addEventListener('push',event=>{
  let payload={};
  try{payload=event.data?.json()||{};}catch{payload={body:event.data?.text()||''};}
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const visible=windows.filter(client=>client.visibilityState==='visible'&&new URL(client.url).origin===self.location.origin);
    if(visible.length){
      for(const client of visible) client.postMessage({type:'pvt-push-message',payload:{
        title:String(payload.title||'Pvt App').slice(0,80),
        body:String(payload.body||'You have a new update.').slice(0,180),
        url:payload.url||'./index.html'
      }});
      return;
    }
    await self.registration.showNotification(payload.title||'Pvt App',{
      body:payload.body||'You have a new update.',icon:'./icon-192.png',badge:'./icon-192.png',
      tag:payload.tag||'pvt-app-update',data:{url:payload.url||'./index.html'},renotify:true
    });
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const requestedUrl=event.notification.data?.url||'./index.html';
  let target;
  try{
    const candidate=new URL(requestedUrl,self.location.origin);
    target=candidate.origin===self.location.origin?candidate.href:new URL('./index.html',self.location.origin).href;
  }catch{
    target=new URL('./index.html',self.location.origin).href;
  }
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows)if(new URL(client.url).origin===self.location.origin){await client.navigate(target);return client.focus();}
    return self.clients.openWindow(target);
  })());
});
