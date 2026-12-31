const VERSION='little-legs-5'
const files=['./','./index.html','./styles.css','./app.js','./map.js','./access.js','./routing.js','./tfl.js','./ui.js','./vendor/leaflet.js','./vendor/leaflet.css','./network.json','./steps.json','./venues.json','./boards.js','./services.json','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(files.map(url=>new Request(new URL(url,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('little-legs-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 // Never store journey searches, predictions, personal location requests or map tiles.
 if(e.request.method!=='GET'||!files.some(f=>new URL(f,self.registration.scope).href===e.request.url))return
 e.respondWith(caches.open(VERSION).then(async c=>(await c.match(e.request))||fetch(e.request)))
})
