const CACHE='pvt-app-midnight-aurora-v46';
const CORE=['./','./index.html','./css/style.css','./js/app.js','./js/i18n.js','./js/push.js','./js/chat.js','./js/call.js','./js/social.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE)
      .then(cache=>cache.addAll(CORE))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin) return;

  event.respondWith(
    caches.match(request).then(cached=>{
      if(cached) return cached;
      return fetch(request).then(response=>{
        if(response.ok){
          const copy=response.clone();
          caches.open(CACHE).then(cache=>cache.put(request,copy));
        }
        return response;
      }).catch(()=>{
        if(request.mode==='navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});

self.addEventListener('push',event=>{
  let payload={};
  try { payload=event.data?.json()||{}; } catch { payload={body:event.data?.text()||''}; }
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const visible=windows.some(client=>client.visibilityState==='visible'&&new URL(client.url).origin===self.location.origin);
    if(visible) return;
    await self.registration.showNotification(payload.title||'Pvt App',{
      body:payload.body||'You have a new update.',
      icon:'./icon-192.png',
      badge:'./icon-192.png',
      tag:payload.tag||'pvt-app-update',
      data:{url:payload.url||'./index.html'},
      renotify:true
    });
  })());
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||'./index.html',self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){
      if(new URL(client.url).origin===self.location.origin){
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
