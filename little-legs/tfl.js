import {rank,stamp,now} from './routing.js'
import {metres} from './access.js'

const API='https://api.tfl.gov.uk/'
async function get(path,signal,limit=10500){
 const abort=new AbortController()
 const stop=()=>abort.abort()
 if(signal?.aborted)stop()
 signal?.addEventListener('abort',stop,{once:true})
 const timer=setTimeout(stop,limit)
 try{
   const r=await fetch(API+path,{signal:abort.signal})
   if(r.status===429)throw new Error('TfL is busy. Please try again in a minute.')
   const json=await r.json()
   if(r.ok||r.status===300||r.status===404||r.status===400)return json
   throw new Error('TfL could not process this search.')
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
export const coordinates=p=>p?.coords?.length===2?p.coords.map(x=>Number(x).toFixed(6)).join(','):null
const location=p=>encodeURIComponent(coordinates(p)||p.value||p.name).replace(/%2C/ig,',')
export async function stopSearch(name,signal){
 const data=await get('StopPoint/Search?'+new URLSearchParams({query:name,maxResults:15}),signal,4900)
 return (data.matches||[]).filter(v=>v.lat>51&&v.lat<52 && v.lon>-.95&&v.lon<.9).map(v=>({name:v.name,coords:[v.lat,v.lon],id:v.id,sub:v.modes.join(' · ')}))
}
export async function liftFeed(signal){
 const data=await get('Disruptions/Lifts',signal,5200)
 return Array.isArray(data)?data:null
}
export async function arrivals(id,signal){
 const data=await get('StopPoint/'+encodeURIComponent(id)+'/Arrivals',signal,5800)
 return Array.isArray(data)?data:[]
}
function options(d){
 return (d?.disambiguationOptions||[]).filter(o=>o.place&&o.place.lat>51&&o.place.lat<52&&o.place.lon>-.95&&o.place.lon<.9)
   .map(o=>({name:o.place.commonName||o.place.name,coords:[o.place.lat,o.place.lon],sub:o.place.placeType||'London'})).slice(0,9)
}
function plans(q){
 const m=q.prefs.modes
 const using=x=>!m.length||m.includes(x)
 const onlyWalk=m.length===1&&m[0]==='walking'
 const addWalk=m.filter(i=>i!=='walking').join(',')
 const base={mode:(addWalk||'bus,tube,elizabeth-line,overground,dlr,tram,national-rail,river-bus,cable-car,coach')+',walking'}
 const choices=onlyWalk?[]:[
   {...base,accessibilityPreference:'NoSolidStairs'},
   {...(m.length?base:{}),includeAlternativeRoutes:true},
   {...base,journeyPreference:'LeastInterchange',accessibilityPreference:'NoSolidStairs'},
   {...base,journeyPreference:'LeastWalking'},
   {...base,accessibilityPreference:'StepFreeToPlatform'}
 ]
 if(using('bus') && addWalk!=='bus')choices.push({mode:'bus,walking'})
 const dist=metres(q.from.coords,q.to.coords)
 if(onlyWalk||using('walking')&&dist<4200)choices.push({mode:'walking'})
 if(!q.via && using('tube')){
   if(addWalk!=='tube')choices.push({mode:'tube,walking',journeyPreference:'LeastInterchange'})
   const [a,b]=[q.from.coords,q.to.coords].sort((x,y)=>(y?.[0]||0)-(x?.[0]||0))
   if(a&&b && a[0]>51.54&&a[1]>-.28&&a[1]<-.09&&b[0]<51.526&&b[1]>-.18&&b[1]<-.08)
     choices.push({mode:'tube,walking',via:'940GZZLUEUS',includeAlternativeRoutes:true})
   if(a&&b && a[0]>51.523&&a[0]<51.539&&a[1]>-.155&&a[1]<-.111&&b[0]<51.508&&b[0]>51.495&&b[1]>-.13&&b[1]<-.103){
     choices.push({mode:'tube,walking',via:'940GZZLUGPK',accessibilityPreference:'NoSolidStairs'})
     if(using('bus')&&q.from.coords===a)choices.push({mode:'bus,walking',via:'490000080B'})
   }
 }
 return choices
}
export async function search(net,q,signal,onUpdate){
 const path='Journey/JourneyResults/'+location(q.from)+'/to/'+location(q.to)+'?'
 let sources=[],failure='',ok=0,partial=0,disambiguation=null,complete=0
 const variants=plans(q)
 const live=Math.abs(now()-q.at)<60
 const liftTask=live?liftFeed(signal).then(v=>q.lifts=v).catch(()=>q.lifts=null):Promise.resolve()
 const run=async (args,at=q.at)=>{
   const st=stamp(at)
   const params=new URLSearchParams({
     date:st.slice(0,10).replaceAll('-',''),time:st.slice(11).replace(':',''),timeIs:q.arrive?'Arriving':'Departing',
     routeBetweenEntrances:true,combineTransferLegs:false,calcOneDirection:true,walkingSpeed:'Slow',
     useRealTimeLiveArrivals:live,applyHtmlMarkup:false,...args
   })
   if(q.via)params.set('via',q.via.id||coordinates(q.via))
   try{
     const d=await get(path+params,signal)
     if(signal.aborted)return
     if(d.fromLocationDisambiguation||d.toLocationDisambiguation){
       const from=options(d.fromLocationDisambiguation),to=options(d.toLocationDisambiguation)
       if(from.length||to.length)disambiguation={from,to}
     }
     if(d.journeys?.length){
       sources.push(...d.journeys.filter(j=>j.legs?.length).map(journey=>({journey,safe:!!args.accessibilityPreference,args})))
     }
     if(!d.httpStatusCode||d.httpStatusCode===404)ok++
     else if(d.message)failure=d.message.slice(0,160)
   }catch(e){partial++;failure=e.message.includes('busy')?e.message:'Couldn’t reach TfL. Check your connection or try again.'}
   finally{complete++;if(!signal.aborted)onUpdate?.(complete,variants.length)}
 }
 // Resolve unrecognised addresses once before attempting alternative routings.
 const postcode=/^[a-z]{1,2}\d[a-z0-9]?\s*\d[a-z]{2}$/i
 const freeText=[q.from,q.to].some(place=>!place.coords&&!postcode.test(place.name))
 if(freeText){
   await run(variants[0])
   if(disambiguation&&!sources.length)return {disambiguation}
 }
 async function batch(tasks){
   const queue=tasks.slice()
   await Promise.all(Array.from({length:Math.min(6,queue.length)},async()=>{
     while(!signal.aborted&&queue.length)await queue.shift()()
   }))
 }
 await Promise.all([liftTask,batch(variants.slice(freeText?1:0).map(a=>()=>run(a)))])
 if(signal.aborted)return
 if(!sources.length && disambiguation)return {disambiguation}
 if(!sources.length&&!ok&&failure)throw new Error(failure)
 let result=rank(net,sources,q)
 // A tight initial itinerary need not mean that there is no suitable later service.
 if(result.pending.length && (!result.list.some(j=>j.seq.length)||result.list.length<3)){
   const more=[...new Set(result.pending.map(j=>j.src.args))].slice(0,3)
   const shift=Math.max(9,Math.min(35,q.prefs.spare+7+(q.prefs.walking?5:0)))
   await batch(more.map(a=>()=>run(a,q.at+(q.arrive?-shift:shift))))
   if(signal.aborted)return
   result=rank(net,sources,q)
 }
 return {...result,sources,partial,checked:Date.now(),live}
}
