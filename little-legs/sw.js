const VERSION='little-legs-7'
const files=['./','./index.html','./styles.css','./app.js','./map.js','./access.js','./routing.js','./tfl.js','./ui.js','./vendor/leaflet.js','./vendor/leaflet.css','./network.json','./steps.json','./venues.json','./boards.js','./services.json','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png']
// Give each offline release fresh URLs so an intermediate cache can't mix
// old modules with the new HTML. Install the whole set before switching over.
const assets=new Map(files.map(path=>{
 const url=new URL(path,self.registration.scope).href
 return [url,url+'?release='+VERSION]
}))
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(
 Array.from(assets.values(),url=>new Request(url,{cache:'reload'}))
)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('little-legs-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 // Never store journey searches, predictions, personal location requests or map tiles.
 const asset=assets.get(e.request.url)
 if(e.request.method!=='GET'||!asset)return
 e.respondWith(caches.open(VERSION).then(async c=>(await c.match(asset))||fetch(e.request)))
})
