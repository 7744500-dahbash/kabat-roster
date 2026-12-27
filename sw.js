const version='roster-2a-3',files=['./','index.html','app.js','styles.css','manifest.webmanifest','192.png','512.png','maskable.png','apple-touch-icon.png','Regular.ttf','Bold.ttf','Engine.js','Fairness.js','Emergency.js']
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('roster-')&&k!==version).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onmessage=e=>{if(e.data==='refresh')self.skipWaiting()}
self.onfetch=e=>{
 if(e.request.method==='GET'&&files.some(f=>new URL(f,self.registration.scope).href===e.request.url))
 e.respondWith(caches.open(version).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
}
