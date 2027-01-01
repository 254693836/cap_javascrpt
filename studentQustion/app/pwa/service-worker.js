'use strict';
const CACHE='family-offline-v25',OFFLINE='/pwa/offline.html',ASSETS=[OFFLINE,'/pwa/offline-store.js','/pwa/offline-view.js'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('family-offline-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
async function networkPage(request){
  if(self.navigator?.onLine===false){const offline=await caches.match(OFFLINE);if(offline)return offline;}
  const controller=new AbortController();let timer;
  try{return await Promise.race([fetch(request,{signal:controller.signal}),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('timeout'));},5000);})]);}
  catch{return await caches.match(OFFLINE)||new Response('サーバーに接続できません。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
  finally{clearTimeout(timer);}
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(request.mode==='navigate'&&['/family','/student','/admin-master'].some(prefix=>url.pathname===prefix||url.pathname.startsWith(prefix+'/'))){event.respondWith(networkPage(request));return;}
  if(ASSETS.includes(url.pathname))event.respondWith(caches.open(CACHE).then(cache=>cache.match(request)).then(response=>response||fetch(request)));
});
