import {point,metres,stopName,stopId,mode,line,isBus,isRail,checkAccess,geometry,platform} from './access.js'
import {withPredictions} from './boards.js'

export const defaults={buggy:true,walking:false,escalators:true,maxSteps:5,maxUp:99,maxDown:99,strict:false,pace:3.6,kidPace:2.4,spare:2,detour:8,maxWalk:0,maxTransfer:0,noLifts:[],extra:{},modes:[]}
export const speed=p=>p.walking?Math.min(p.kidPace,p.buggy?p.pace:5):p.buggy?p.pace:4.8
const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function stamp(min){
 const parts=Object.fromEntries(london.formatToParts(new Date(min*60000)).map(p=>[p.type,p.value]))
 return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
export const now=()=>Math.floor(Date.now()/60000)
export function minute(time){
 if(!time)return NaN
 if(/(Z|[+-]\d\d:\d\d)$/.test(time))return Math.floor(Date.parse(time)/60000)
 const wall=time.slice(0,16), t=Date.parse(wall+'Z')/60000
 if(!Number.isFinite(t))return NaN
 return stamp(t)===wall?t:stamp(t-60)===wall?t-60:NaN
}
export const clock=t=>Number.isFinite(t)?stamp(t).slice(11,16):'—'
// Keep ISO dates for TfL and use day-first dates at the UI boundary.
export const ukDate=iso=>iso.replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1')
export const dateAt=t=>ukDate(stamp(t).slice(0,10))
export function inputDate(value){
 const v=value.trim().replace(/^(\d{2})(\d{2})(\d{4})$/,'$1/$2/$3')
 const match=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
 if(!match)return ''
 const [,day,month,year]=match
 const iso=year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0')
 const ms=Date.parse(iso+'T00:00Z')
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===iso?iso:''
}
export const duration=m=>m>=60?Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':''):m+' min'
export const dist=m=>m>=1000?(m/1000).toFixed(1)+' km':m+' m'
export const walkMode=l=>['walking','transfer','interchange-secure','interchange-keep-sitting'].includes(mode(l))
export const service=l=>l?.routeOptions?.[0]?.name || l?.mode?.name || mode(l)
export const dir=l=>l?.routeOptions?.[0]?.directions?.[0]||''
export function rideKey(l){
 const stops=l.path?.stopPoints
 // A westbound Piccadilly service can have a different terminus but
 // take exactly the same platforms and stops over the requested section.
 const segment=mode(l)==='tube'&&l.departurePoint.individualStopId&&l.arrivalPoint.individualStopId&&
   stops?.length&&stops.every(s=>s.id)?stops.map(s=>s.id).join(','):dir(l)
 return [mode(l),line(l),stopId(l.departurePoint),stopId(l.arrivalPoint),l.routeOptions?.[0]?.direction,segment].join('|')
}
const unique=a=>[...new Set(a)]
const sum=(a,f)=>a.reduce((v,k)=>v+f(k),0)
export function split(legs){
 const rides=[],walks=[[]]
 for(const l of legs){
   if(walkMode(l))walks.at(-1).push(l)
   else {rides.push(l);walks.push([])}
 }
 return {rides,walks}
}
// TfL street walks can start on the platform even when there is a separate
// exit leg. Some also include a zero-second 'leave Underground' connector
// in the distance. Split only explicitly identified station sections.
function stationPart(w,prev,next){
 const steps=w.instruction?.steps||[]
 const name=s=>s?.streetName||s?.description||''
 const start=steps[0],end=steps.at(-1)
 if(isRail(prev)&&/^leave (underground|rail|dlr|overground)\b/i.test(name(start))&&start.travelTime===0)return [start]
 if(isRail(next)&&/^enter (underground|rail|dlr|overground)\b/i.test(name(end))&&end.travelTime===0)return [end]
 if(isRail(prev)&&/\bplatform\s*\d+\b/i.test(name(start))){
   const street=steps.findIndex((s,i)=>i>0&&s.streetName&&!/\bplatform\b/i.test(s.streetName))
   if(street>0)return steps.slice(0,street)
 }
 return []
}
function movement(net,legs,prev,next,source,q){
 const p=q.prefs, rate=speed(p)*1000/60
 const x=checkAccess(net,prev,next,legs,source,q.lifts,p)
 const first=!prev,last=!next, change=!first&&!last
 const transit=isRail(prev)||isRail(next)
 const prior=prev?.interChangePosition==='AFTER'?+prev.interChangeDuration||0:0
 const upcoming=next?.interChangePosition==='BEFORE'?+next.interChangeDuration||0:0
 const internal=legs.filter(l=>(l.stationAccess||!l.instruction?.steps?.length) && (l.stationAccess||l.interChangeDuration || (transit && (!l.distance||l.distance<180) && l.departurePoint?.icsCode && l.departurePoint.icsCode===l.arrivalPoint?.icsCode)))
 const outdoor=legs.filter(l=>!internal.includes(l))
 let metresOut=0,minsOut=0,bad=false,embedded=0,embeddedMin=0
 for(const w of outdoor){
   const straight=metres(point(w.departurePoint),point(w.arrivalPoint))
   const invalid=(straight>100 && straight>1.12*(w.distance||0))||(w.path?.lineString && !geometry(w).length && straight>60)
   const m=invalid?Math.max(Math.ceil(straight*1.3),w.distance||0):Math.round(w.distance||0)
   bad||=!!invalid
   const part=!invalid&&(internal.length||x.stationBase)?stationPart(w,prev,next):[]
   const overlap=Math.min(m,sum(part,s=>s.distance||0))
   embedded+=overlap
   embeddedMin+=Math.ceil(sum(part,s=>s.travelTime||0)/60)
   metresOut+=m-overlap
   // The chosen speed is a door-to-door walking pace. TfL's duration can
   // include its own pace, wait for a service and station time. Use it as
   // a fallback only where we don't have a distance.
   minsOut+=m?Math.ceil((m-overlap)/rate):w.duration||0
 }
 if(bad)x.warnings.push('Walking distance uncertain. Allow extra time and check the map.')
 const implicit=change&&!legs.length&&!x.same&&!transit
 const straight=implicit?metres(point(prev.arrivalPoint),point(next.departurePoint)):0
 if(implicit&&straight>0){
   metresOut=Math.ceil(straight*1.25)
   minsOut=Math.ceil(metresOut/rate)+(straight>50?1:0)
   x.info.push('Estimated walk between stops. Check the crossing.')
 }
 const pathMin=sum(internal,l=>Math.max(+l.interChangeDuration||0,l.duration||0))
 const overhead=Math.max(prior,upcoming)
 const pathDist=Math.max(x.distance,sum(internal,l=>l.distance||0),embedded)
 const known=transit&&!x.restricted&&(x.stationBase||x.cross||x.features.length||x.lifts||x.distance||x.level)
 let inside=0
 if(known){
   // Physical access replaces the planner's station padding. Distances
   // through an escalator bank can include the escalator itself.
   const across=change&&!outdoor.length&&!x.cross?metres(point(prev.arrivalPoint),point(next.departurePoint)):0
   const walk=Math.ceil(Math.max(pathDist,across)/rate)
   if(x.cross)inside=1
   else if(x.stationBase)inside=Math.max(x.stationBase+(p.walking?1:0),walk)
   else{
     const corridors=x.distance||across?walk:Math.max(1,walk)
     const vertical=x.escalators+2*x.lifts
     inside=Math.max(walk,corridors+vertical,change?2:1)
   }
   if(x.stationBase||x.lifts)x.info.push('Station time is an estimate for normal access. Allow longer if there’s a queue.')
 }else if(!x.same){
   // Retain a provider allowance for unknown access or disruptions only.
   inside=Math.max(pathMin,embeddedMin,Math.ceil(pathDist/rate),outdoor.length?0:overhead)
   if(!inside&&transit&&!outdoor.length)inside=change?4:3
   if(p.walking&&inside>2)inside=Math.max(inside,pathMin+Math.ceil(Math.max(0,pathMin-2)*Math.max(0,3/speed(p)-1)))
   if(transit&&inside)x.info.push('Station layout incomplete or disrupted. Using a fallback time.')
 }
 const moving=Math.max(minsOut+inside,known||x.same?0:overhead,x.same?1:0)
 const custom=change?p.extra?.[x.key]||0:0
 const minutes=moving+x.stairTime+custom
 if(change&&p.maxTransfer>0&&minutes>p.maxTransfer)x.excluded.push('Change over '+p.maxTransfer+' min at '+x.stationLabel)
 if(p.maxWalk>0&&moving>p.maxWalk)x.excluded.push('Walk or station access over '+p.maxWalk+' min')
 if(x.stairTime)x.info.push('Includes '+x.stairTime+' extra min for stairs.')
 if(custom)x.info.push('Includes your '+custom+' extra min for this change.')
 if(x.distance)x.info.push(dist(x.distance)+' on the mapped step-free interchange.')
 const minSpare=change?Math.max(p.spare,['national-rail','river-bus','coach'].includes(mode(next))&&p.spare?4:0):0
 return {...x,legs,change,first,last,metres:metresOut+pathDist,metresOut,minsOut,minutes,minSpare,inside,bad}
}
function timed(l,net){
 return {leg:l,dep:minute(l.departureTime),arr:minute(l.arrivalTime),key:rideKey(l),
   source:l.scheduledDepartureTime&&minute(l.departureTime)!==minute(l.scheduledDepartureTime)?'updated':'scheduled',
   from:platform(net,l,'departure'),to:platform(net,l,'arrival')}
}
function matchRide(pool,pattern,limit,reverse,readyMs=limit*60000){
 const arr=pool.get(rideKey(pattern))||[]
 if(reverse)return arr.filter(x=>x.arr<=limit).sort((a,b)=>b.dep-a.dep)[0]
 return arr.find(x=>(x.depMs??x.dep*60000)>=readyMs)
}
function result(net,src,q,pool){
 const {rides,walks}=split(src.journey.legs)
 const paths=walks.map((w,i)=>movement(net,w,rides[i-1],rides[i],src,q))
 const seq=[],n=rides.length
 const warnings=paths.flatMap(w=>w.warnings),excluded=paths.flatMap(w=>w.excluded)
 const immediate=q.when==='now'&&!q.arrive
 let cursor=q.at, cursorMs=immediate?q.boardAt??q.at*60000:q.at*60000
 // Only join departures actually returned for the same boarding point, alighting point,
 // service and direction. There is no extrapolation across a last train.
 for(let k=0;k<n;k++){
   const i=q.arrive?n-1-k:k,path=paths[q.arrive?i+1:i]
   const needed=path.minutes+path.minSpare
   const limit=cursor+(q.arrive?-needed:needed)
   const ride=matchRide(pool,rides[i],limit,q.arrive,cursorMs+needed*60000)
   if(!ride)return {pending:true,src,limit,at:i,excluded}
   seq[i]=ride
   cursor=q.arrive?ride.dep:ride.arr
   cursorMs=ride.arrMs??ride.arr*60000
 }
 const start=immediate?q.at:n?seq[0].dep-paths[0].minutes:q.at-(q.arrive?paths[0].minutes:0)
 const end=n?seq.at(-1).arr+paths[n].minutes:start+paths[0].minutes
 if((!q.arrive&&start<q.at)||(q.arrive&&end>q.at)||end<=start)return null
 const info=[]
 for(const leg of [...seq.map(r=>r.leg),...walks.flat()]){
   for(const alert of [...(leg.disruptions||[]),...(leg.plannedWorks||[])]){
     const msg=(alert.description||alert.summary||'').trim()
     if(!msg)continue
     if(/WATERLOO STATION.+curved platform/i.test(msg) && (paths.some(p=>p.waterloo)||!seq.some(r=>line(r.leg)==='bakerloo' && [r.leg.departurePoint,r.leg.arrivalPoint].some(p=>p.naptanId==='940GZZLUWLO'&&p.individualStopId!=='9400ZZLUWLO1'))))continue
     if(/EUSTON UNDERGROUND STATION.*National Rail/i.test(msg) && !seq.some(r=>['national-rail','overground'].includes(mode(r.leg))))continue
     if(isBus(leg)&&/no step free access|lift out of service/i.test(msg))continue
     if(/station (?:is )?closed\b|no service (?:on (?:the|this) line|at any time)/i.test(msg)&&alert.type==='stopClosed')excluded.push(msg)
     else if(/(?:no (?:up|down) escalator|escalator.*out of (?:use|service)|lift.*out of (?:use|service)|station is closed)/i.test(msg))warnings.push(msg)
     else info.push(msg)
   }

 }
 paths.forEach((path,i)=>{
   path.begin=i?seq[i-1].arr:start
   path.finish=path.begin+path.minutes
   path.spare=i<n?seq[i].dep-path.finish:0
 })
 const changes=paths.filter(w=>w.change)
 // Show the cost of the spare-time preference without silently dropping it.
 // This is informational only, never a substitute for the planned connection.
 let tight=null
 if(!q.arrive&&n===2&&mode(rides[1])==='tube'&&paths[1].minSpare){
   const alt=matchRide(pool,rides[1],paths[1].finish,false,(seq[0].arrMs??seq[0].arr*60000)+paths[1].minutes*60000)
   if(alt&&alt.dep<seq[1].dep&&alt.arr<seq[1].arr&&!alt.leg.isDisrupted&&!alt.leg.disruptions?.length&&!alt.leg.plannedWorks?.length)
     tight={minutes:alt.arr+paths[2].minutes-start,dep:alt.dep,spare:alt.dep-paths[1].finish,source:alt.source}
 }
 const totalWalk=sum(paths,w=>w.minutes)
 const longest=Math.max(...paths.map(w=>w.minutes))
 const metresWalk=sum(paths,w=>w.metres)
 const elapsed=q.arrive?q.at-start:end-q.at
 const effort=sum(paths,w=>w.minutes*.45+(w.change?(w.cross||w.same?0.5:3):0)+
   (w.unknown||w.above?(q.prefs.buggy?7:4):0)+(w.unverified?3:0)+(w.waterloo&&q.prefs.buggy?5:0)+(w.bad?8:0)+
   (q.prefs.buggy?w.escalators*.8:0)+w.count*.08+(w.change&&w.spare<3?1:0))+longest*.3
 // Different southbound platforms at Camden are alternatives for one
 // boarding, not separate itinerary cards. Keep distinct interchange paths.
 const signature=rides.map((l,i)=>{
   const dep=stopId(l.departurePoint)
   return [line(l),!i&&/^9400ZZLUCTN[34]$/.test(dep)?'940GZZLUCTN':dep,stopId(l.arrivalPoint)].join(':')
 }).join('/')||'walk'
 return {start,end,elapsed,seq,paths,changes,totalWalk,metresWalk,longest,effort,signature,tight,
  warnings:unique(warnings),excluded:unique(excluded),info:unique(info),source:src.safe?'TfL stairs avoided':'TfL standard',safe:src.safe}
}
export function rank(net,sources,q){
 const pool=new Map()
 for(const {journey} of sources)for(const l of journey.legs){
   if(walkMode(l))continue
   const r=timed(l,net)
   if(!Number.isFinite(r.dep+r.arr)||r.dep>r.arr||r.dep<q.liveFloor)continue
   if(!pool.has(r.key))pool.set(r.key,[])
   const arr=pool.get(r.key)
   if(!arr.some(x=>x.dep===r.dep&&x.arr===r.arr))arr.push(r)
 }
 for(const [key,a] of pool){
   a.sort((a,b)=>a.dep-b.dep || a.arr-b.arr)
   if(q.when==='now'&&q.boards&&!q.arrive)pool.set(key,withPredictions(net,a,q.boards,q.boardAt??q.at*60000))
 }
 const all=sources.map(s=>result(net,s,q,pool)).filter(Boolean)
 const pending=all.filter(j=>j.pending&&!j.excluded.length)
 const excluded=unique(all.flatMap(j=>j.excluded))
 const feasible=all.filter(j=>!j.pending&&!j.excluded.length)
 // A suggested reversal can ride straight back through the initial
 // station. Drop the loop if a suitable faster boarding there exists.
 const eligible=feasible.filter(j=>{
   const origin=j.seq[0]?.leg.departurePoint.naptanId
   if(!origin||mode(j.seq[0].leg)!=='tube')return true
   const doublesBack=j.seq.slice(1).some(r=>r.leg.path?.stopPoints?.some(s=>s.id===origin))
   return !doublesBack||!feasible.some(k=>k.seq[0]?.leg.departurePoint.naptanId===origin&&
      k.seq.length<j.seq.length&&k.elapsed<=j.elapsed&&k.effort<=j.effort)
 })
 // A boarding available live on the other southbound platform should
 // replace the timetable for that same section within prediction range.
 const good=eligible.filter(j=>{
   const r=j.seq[0]
   if(!r||r.source==='live'||!/^9400ZZLUCTN[34]$/.test(stopId(r.leg.departurePoint)))return true
   return !eligible.some(k=>k.signature===j.signature&&k.seq[0]?.source==='live'&&k.seq[0].dep>=r.dep)
 }).sort((a,b)=>a.elapsed-b.elapsed)
 // Penalise walking back along a line to ride past a nearer boarding
 // point. Keep an earlier departure or an easier accessible route eligible.
 for(const j of good){
   const leg=j.seq[0]?.leg
   if(mode(leg)!=='tube'||q.arrive)continue
   const backtrack=good.find(k=>k!==j&&k.elapsed<=j.elapsed&&k.paths[0].metresOut+250<j.paths[0].metresOut&&
     line(k.seq[0]?.leg)===line(leg)&&stopId(k.seq[0].leg.arrivalPoint)===stopId(leg.arrivalPoint)&&
     leg.path?.stopPoints?.some(s=>s.id&&s.id===k.seq[0].leg.departurePoint.naptanId))
   if(backtrack)j.effort+=(j.paths[0].metresOut-backtrack.paths[0].metresOut)/50
 }
 const cutoff=(good[0]?.elapsed||0)+q.prefs.detour
 good.sort((a,b)=>{
   // Tiny differences in the effort estimate should not cost several minutes.
   if(a.elapsed<=cutoff&&b.elapsed<=cutoff)return (a.effort+a.elapsed*.25)-(b.effort+b.elapsed*.25)||a.elapsed-b.elapsed||+b.safe-+a.safe
   return a.elapsed-b.elapsed||a.effort-b.effort
 })
 const list=good.filter((a,i)=>good.findIndex(b=>b.signature===a.signature)===i)
 // Preserve the actual fastest option even if a slower lift entrance uses the same trains.
 const quickest=good.reduce((a,b)=>!a||a.elapsed>b.elapsed?b:a,null)
 if(quickest && quickest.elapsed<list[0].elapsed){
   const i=list.indexOf(quickest)
   if(i>0)list.splice(i,1)
   list.splice(1,0,quickest)
 }
 // Keep the quickest Tube choice visible next to bus alternatives.
 const tube=good.filter(j=>j.seq.some(r=>mode(r.leg)==='tube')).sort((a,b)=>a.elapsed-b.elapsed||a.effort-b.effort)[0]
 if(tube&&!list.slice(0,3).some(j=>j.signature===tube.signature)){
   const i=list.findIndex(j=>j.signature===tube.signature)
   if(i>=3)list.splice(2,0,...list.splice(i,1))
 }
 // Keep different access points available under Show more, with useful
 // alternatives (such as a direct bus) visible before near-duplicates.
 const shape=j=>j.seq.map(r=>line(r.leg)+'@'+stopId(r.leg.arrivalPoint)).join('/')
 for(let i=1;i<Math.min(3,list.length);i++){
   const used=new Set(list.slice(0,i).map(shape))
   if(!used.has(shape(list[i]))||list[i]===quickest||list[i]===tube)continue
   const next=list.findIndex((j,k)=>k>i&&j.elapsed<=list[i].elapsed+q.prefs.detour&&!used.has(shape(j)))
   if(next>i)list.splice(i,0,...list.splice(next,1))
 }
 return {list,excluded,pending}
}
