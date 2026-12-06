const CACHE='pocket-agenda-shell-3';
const root=new URL('./',self.location.href).href;
const assets=['index.html','style.css?v=3','reader.js?v=3'].map(file=>new URL(file,root).href);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pocket-agenda-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin || !url.href.startsWith(root))return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).then(res=>res.ok?res:caches.match(assets[0])).catch(()=>caches.match(assets[0])));
  }else if(assets.includes(url.href)){
    event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
  }
});
