const PREFIX='spacewalk-pwa-'+self.registration.scope+'-';
const CACHE=PREFIX+'v031';
const FILES=['./','./index.html','./pwa.css?v=031','./pwa-app.js?v=031','./guide.js?v=031','./storage.js?v=031','./zip.js?v=031','./ply.js?v=031','./renderer.js?v=031','./math.js','./geometry.js','./features.js','./gpu-match.js','./sfm.js','./video.js?v=031','./export.js','./reconstruct-worker.js','./manifest.webmanifest?v=031','./icon-192.png','./icon-512.png','./demo.ply','./diagnostic.mp4'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url),scope=new URL(self.registration.scope);
 if(req.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||url.pathname.includes('/api/'))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).catch(()=>caches.match('./index.html')));return;}
 if(FILES.some(path=>new URL(path,scope).href===url.href))event.respondWith(caches.match(req).then(hit=>hit||fetch(req)));
});
