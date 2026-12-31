// The live board supplies predictions at stops, not complete itineraries.
// Only substitute a prediction if its service covers the requested section.
import {line,mode,isBus,stopId} from './access.js'
export function boardId(p){
 return p?.individualStopId?.startsWith('490')?p.individualStopId:p?.naptanId||stopId(p)
}
const clean=text=>String(text||'').toLowerCase().replace(/\s+via\s+.*$/,'').replace(/\b(underground|overground|rail|dlr|station)\b/g,'').replace(/[^a-z0-9]/g,'')
const branch=text=>/via (?:cx|charing cross)/i.test(text)?'cx':/via bank/i.test(text)?'bank':''
const key=id=>id==='elizabeth-line'?'elizabeth':id
const routeId=r=>key(line(r.leg))
const name=r=>r.leg.routeOptions?.[0]?.directions?.[0]||''
export function onLine(p,l){
 return key(p.lineId)===key(line(l))||!!p.lineName&&p.lineName.toLowerCase()===l.routeOptions?.[0]?.name?.toLowerCase()
}
function rightPlatform(p,platform){
 const raw=p.platformName||''
 const num=raw.match(/(?:platform\s+|^)(\d+[A-Z]?|[A-Z])$/i)?.[1]
 const cardinal=raw.match(/(north|south|east|west)bound/i)?.[0]
 if(cardinal&&platform?.dir&&cardinal.toLowerCase()!==platform.dir.toLowerCase())return false
 if(num&&platform?.num&&String(platform.num).toLowerCase()!==num.toLowerCase())return false
 return true
}
export function fresh(p,ms){
 const at=Date.parse(p.expectedArrival),seen=Date.parse(p.timestamp),expiry=Date.parse(p.timeToLive)
 return Number.isFinite(at)&&at>=ms&&seen<=ms+30000&&seen>=ms-150000&&(!Number.isFinite(expiry)||expiry>=ms)
}
export function serves(net,r,p){
 const l=r.leg,a=boardId(l.departurePoint),b=boardId(l.arrivalPoint),d=p.destinationNaptanId
 if(!a||p.naptanId!==a||!onLine(p,l)||d===a||!rightPlatform(p,r.from))return false
 if(/not in service|out of service|empty train|special train/i.test([p.towards,p.destinationName].join(' ')))return false
 const terminal=clean(p.destinationName||p.towards),same=terminal&&terminal===clean(name(r))
 if(isBus(l)){
   // Bus directions are not consistent between the two feeds. Match the
   // actual pole, line and terminus instead of a street or station group.
   return !!(a.startsWith('490')&&(same||d===b||terminal&&terminal===clean(l.arrivalPoint.commonName)))
 }
 const via=branch(p.towards),planned=branch(name(r))
 if(routeId(r)==='northern'&&planned&&via!==planned)return false
 const routes=net.services?.[routeId(r)]
 if(routes&&d){
   const patterns=routes.filter(path=>{
     const i=path.indexOf(a),k=path.lastIndexOf(d)
     if(i<0||k<=i)return false
     if(routeId(r)==='northern'&&via&&path.includes('940GZZLUCTN')&&path.includes('940GZZLUEUS'))
       return path.includes(via==='bank'?'940GZZLUKSX':'940GZZLUCHX')
     return true
   })
   if(patterns.length){
     const calls=(l.path?.stopPoints||[]).map(s=>s.id).filter(Boolean)
     if(!calls.length||calls.at(-1)!==b)calls.push(b)
     // Do not infer the branch from a common terminal if two paths differ.
     const servesAll=patterns.every(path=>{
       let i=path.indexOf(a)
       for(const stop of calls){
         i=path.indexOf(stop,i+1)
         if(i<0||i>path.lastIndexOf(d))return false
       }
       return true
     })
     if(!servesAll)return false
     // On rail with express services a route diagram alone cannot confirm
     // that a different destination has the same calling pattern.
     if(['tube','dlr','tram'].includes(mode(l)))return true
   }
 }
 const direction=l.routeOptions?.[0]?.direction?.toLowerCase()
 if(p.direction&&direction&&p.direction.toLowerCase()!==direction)return false
 return !!(same||d&&d===b)
}
function arrivalAtEnd(boards,r,p,ms,dep){
 const other=boards.get(boardId(r.leg.arrivalPoint))
 if(!other||!p.vehicleId||/^0+$/.test(p.vehicleId))return null
 const match=other.find(v=>v.vehicleId===p.vehicleId&&v.lineId===p.lineId&&v.destinationNaptanId===p.destinationNaptanId&&
   v.naptanId===boardId(r.leg.arrivalPoint)&&rightPlatform(v,r.to)&&fresh(v,ms)&&Date.parse(v.expectedArrival)>dep&&
   Math.abs((Date.parse(v.expectedArrival)-dep)/60000-(r.arr-r.dep))<=Math.max(3,(r.arr-r.dep)*.5))
 return match?Date.parse(match.expectedArrival):null
}
export function withPredictions(net,rides,boards,ms){
 const first=rides[0],rows=boards.get(boardId(first.leg.departurePoint))
 const live=[]
 for(const p of rows||[]){
   if(!fresh(p,ms))continue
   const depMs=Date.parse(p.expectedArrival)
   const patterns=rides.filter(r=>serves(net,r,p))
   if(!patterns.length||live.some(x=>x.depMs===depMs))continue
   const r=patterns.reduce((a,b)=>Math.abs(a.dep-depMs/60000)<=Math.abs(b.dep-depMs/60000)?a:b)
   const end=arrivalAtEnd(boards,r,p,ms,depMs)
   const arrMs=end||depMs+(r.arr-r.dep)*60000
   live.push({...r,depMs,arrMs,dep:Math.floor(depMs/60000),arr:Math.floor(arrMs/60000),
     source:'live',both:!!end,towards:isBus(r.leg)?p.destinationName:p.towards||p.destinationName})
 }
 live.sort((a,b)=>a.depMs-b.depMs)
 // A scheduled service must never jump ahead of a delayed live one.
 // Beyond the last matching prediction, use only real TfL journey times.
 const horizon=live.at(-1)?.dep??-Infinity
 const fallback=live.length?'Beyond the live board':rows==null?'Live board unavailable':'No matching live prediction'
 return [...live,...rides.filter(r=>r.dep>horizon).map(r=>({...r,fallback}))]
}
