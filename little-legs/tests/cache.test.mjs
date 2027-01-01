import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('First visits and offline visits use the same planner modules and styles',async()=>{
 const html=read('index.html'),scope='https://example.org/little-legs/'
 const {imports}=JSON.parse(html.match(/<script type="importmap">([\s\S]+?)<\/script>/)[1])
 const main=html.match(/type="module" src="([^"]+)"/)[1]
 const css=html.match(/href="(\.\/styles\.css[^"]*)"/)[1]
 const release=new URL(main,scope).search
 assert.match(release,/^\?release=little-legs-\d+$/)
 const events={},files=new Set()
 const self={registration:{scope},addEventListener:(type,fn)=>events[type]=fn,skipWaiting(){}}
 const caches={open:async()=>({
   addAll:requests=>requests.forEach(r=>files.add(r.url)),
   match:url=>files.has(url)?url:undefined
 })}
 runInNewContext(read('sw.js'),{self,caches,URL,Request})
 let install
 events.install({waitUntil:p=>install=p})
 await install
 const cached=async path=>{
   let response
   events.fetch({request:new Request(new URL(path,scope)),respondWith:p=>response=p})
   return response
 }
 for(const path of [main,css,...Object.values(imports)]){
   const url=new URL(path,scope)
   assert.equal(url.search,release)
   assert.equal(await cached(url),url.href)
   assert.equal(await cached(url.pathname),url.href)
 }
 for(const module of ['./app.js',...Object.keys(imports)]){
   for(const [,path] of read(module).matchAll(/from '(\.\/[^']+\.js)'/g))assert.ok(imports[path],path)
 }
 assert.equal(await cached('./'),scope+release)
 assert.equal(await cached('./?to=private'),undefined)
 assert.equal(await cached('https://api.tfl.gov.uk/'),undefined)
})
