
/* Android PWA Share Target: accepts a shared media file on-device without uploading it. */
function openIncomingShareDB(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('reel-atelier-share-v1',1);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('items'))db.createObjectStore('items');};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
async function receiveSharedMedia(request){
 let destination=new URL('./?incoming=1',self.registration.scope);
 try{
  const form=await request.formData();
  const file=form.get('media');
  const text=String(form.get('text')||'');
  const url=String(form.get('url')||'');
  const title=String(form.get('title')||'');
  const isFile=file && typeof file==='object' && typeof file.size==='number' && file.size>0;
  if(isFile && file.size>500*1024*1024){destination.searchParams.set('error','large');}
  else{
   const db=await openIncomingShareDB();
   try{
    await new Promise((resolve,reject)=>{
     const transaction=db.transaction('items','readwrite');
     transaction.objectStore('items').put({file:isFile?file:null,title:title.slice(0,500),text:text.slice(0,4000),url:url.slice(0,2000),time:Date.now()},'latest');
     transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error||new Error('storage aborted'));
    });
   }finally{db.close();}
  }
 }catch(error){destination.searchParams.set('error','storage');}
 return Response.redirect(destination.href,303);
}

/* Network-first app shell to keep future ChatGPT updates visible; cached offline fallback. */
const CACHE='reel-atelier-galaxy-v4.8.0';
const SHELL=['./','./index.html','./style.css','./app.js','./shot-guide.js','./model-router.js','./ai-director.js','./brand-frame.js','./free-ai-provider.js','./production-jobs.js','./ai-studio-v4.js','./ai-studio-v4.css','./share-import.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(name=>name.startsWith('reel-atelier-')&&name!==CACHE).map(name=>caches.delete(name)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method==='POST'&&new URL(request.url).pathname.endsWith('/share-target')){event.respondWith(receiveSharedMedia(request));return;}
 if(request.method!=='GET'||new URL(request.url).origin!==location.origin)return;
 event.respondWith((async()=>{
  try{const response=await fetch(request);if(response.ok){const cache=await caches.open(CACHE);await cache.put(request,response.clone());}return response;}
  catch(err){const cached=await caches.match(request);if(cached)return cached;if(request.mode==='navigate')return caches.match('./index.html');throw err;}
 })());
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const url=new URL('./',self.registration.scope).href;
    const open=await clients.matchAll({type:'window',includeUncontrolled:true});
    const windowClient=open.find(c=>c.url.startsWith(url));
    if(windowClient){await windowClient.focus();return;}
    await clients.openWindow(url);
  })());
});
