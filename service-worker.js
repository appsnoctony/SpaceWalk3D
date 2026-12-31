const PREFIX='spacewalk-pwa-'+self.registration.scope+'-';
const CACHE=PREFIX+'v030';
const FILES=['./','./index.html','./pwa.css','./pwa-app.js','./guide.js','./storage.js','./zip.js','./ply.js','./renderer.js','./local/math.js','./local/geometry.js','./local/features.js','./local/gpu-match.js','./local/sfm.js','./local/video.js','./local/export.js','./local/reconstruct-worker.js','./manifest.webmanifest','./pwa-assets/icon-192.png','./pwa-assets/icon-512.png','./pwa-assets/demo.ply','./pwa-assets/diagnostic.mp4'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url),scope=new URL(self.registration.scope);
 if(req.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||url.pathname.includes('/api/'))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).catch(()=>caches.match('./index.html')));return;}
 if(FILES.some(path=>new URL(path,scope).href===url.href))event.respondWith(caches.match(req).then(hit=>hit||fetch(req)));
});
