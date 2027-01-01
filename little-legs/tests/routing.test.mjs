// Run with node --test little-legs/tests/*.mjs. No network or real trip history required.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {initNetwork,findPath,checkAccess,streetSteps,geometry} from '../access.js'
import {defaults,minute,stamp,rank,rideKey,inputDate,dateAt,clock,ukDate} from '../routing.js'
import {card,calendar} from '../ui.js'
import {interchanges,nearestTube} from '../tfl.js'
import {fresh,serves,boardId} from '../boards.js'
const read=name=>JSON.parse(readFileSync(new URL('../'+name+'.json',import.meta.url)))
const net=initNetwork(read('network'),read('steps'))
net.services=read('services')
const pt=(individualStopId,commonName='Euston')=>({individualStopId,commonName,naptanId:individualStopId.slice(0,-1).replace('9400','940G')})
const ride=(id,a,b,mode='tube')=>({mode:{id:mode},routeOptions:[{name:id,lineIdentifier:{id}}],departurePoint:pt(a),arrivalPoint:pt(b)})
const eu=n=>'9400ZZLUEUS'+n
const ox=n=>'9400ZZLUOXC'+n
const g=n=>'9400ZZLUGPK'+n
const w=n=>'9400ZZLUWLO'+n
const access=(a,b,p={},out=[])=>checkAccess(net,a,b,[],{},out,{...defaults,...p})
const south=ride('northern','9400ZZLUWOP2',eu(3)), vic=ride('victoria',eu(6),g(5))
test('Euston Northern via Bank to Victoria is level, but Charing Cross is a different platform',()=>{
 const good=access(south,vic)
 assert.equal(good.cross,true)
 assert.equal(good.platforms,'Platforms 6 → 5')
 assert.match(good.branchLabel,/Bank/)
 const other=access({...south,arrivalPoint:pt(eu(5)),obstacles:[{type:'STAIRS'},{type:'ESCALATOR'}]},vic)
 assert.equal(other.cross,false)
 assert.equal(other.stairTime,3)
 assert.equal(other.excluded.length,0)
 assert.match(other.branchLabel,/Charing Cross/)
 assert.ok(access(ride('victoria',g(1),eu(1)),ride('northern',eu(2),'x')).cross)
 assert.equal(access(ride('victoria',g(1),eu(1)),ride('northern',eu(3),'x')).cross,false)
 assert.equal(access(null,vic).cross,false)
})
test('The correct Oxford Circus pair is level. Waterloo southbound is a warning only, even in strict mode',()=>{
 const a=ride('victoria',eu(6),ox(6)),b=ride('bakerloo',ox(3),w(2))
 assert.ok(access(a,b).cross)
 assert.ok(!access(a,ride('bakerloo',ox(4),'x')).cross)
 const x=checkAccess(net,b,null,[],{safe:true},[],{...defaults,strict:true})
 assert.ok(x.warnings.some(s=>s.includes('Large gap')))
 assert.deepEqual(x.excluded,[])
 assert.ok(!access(ride('bakerloo',ox(4),w(1)),null).waterloo)
 assert.ok(!access(ride('jubilee',g(3),w(4)),null).waterloo)
})
test('Covent Garden lift path has a soft 19-step warning, with strict opt-in and directional limits',()=>{
 const l=ride('piccadilly','9400ZZLUCGN2','x')
 const x=access(null,l)
 assert.equal(x.count,19);assert.ok(x.stairTime>0);assert.equal(x.excluded.length,0)
 assert.ok(access(null,l,{strict:true}).excluded.length)
 assert.ok(!access(null,l,{strict:true,maxSteps:19}).excluded.length)
 assert.ok(access(null,l,{strict:true,maxSteps:19,maxDown:3}).excluded.length)
})
test('Green Park uses a long two-lift path. Outage removes that path, not the escalator route',()=>{
 const s=net.stations['940GZZLUGPK'], from=s.platforms[g(5)][0][0],to=s.platforms[g(3)][0][0]
 assert.equal(findPath(s,from,to).filter(e=>e.kind).length,2)
 const alert={naptanCode:'940GZZLUGPK',outageStartArea:'LoCon',outageEndArea:'JUB',message:'Lift out'}
 const j=ride('jubilee',g(3),w(4))
 assert.equal(access(vic,j).distance,380)
 assert.ok(access(vic,j,{},[alert]).excluded.length)
 assert.deepEqual(access({...vic,obstacles:[{type:'ESCALATOR',position:'AFTER'}]},j,{},[alert]).excluded,[])
})
test('Same-stop transfer requires matching the pole, not just the station',()=>{
 const b=ride('63','490000129D','490000080B','bus')
 assert.ok(access(b,ride('341','490000080B','x','bus')).same)
 assert.ok(!access(b,ride('341','490000080A','x','bus')).same)
 assert.ok(!access(ride('63','a','','bus'),ride('341','','b','bus')).same)
})
test('Mapped stairs use both endpoints, count flights together and ignore a nearby parallel walk',()=>{
 const a=[51.505,-.12],b=[51.50505,-.12],c=[51.5051,-.12]
 const steps=[[...a,...b,3,1,1],[...b,...c,3,1,2]]
 assert.equal(streetSteps([a,b,c],steps).length,2)
 assert.equal(streetSteps([a,b,c].map(([x,y])=>[x,y+.0001]),steps).length,0)
 const w={instruction:{steps:[{}]},path:{lineString:JSON.stringify([a,b,c])}}
 const inspect=ways=>checkAccess({...net,steps:ways},null,null,[w],{},[],{...defaults,strict:true})
 assert.equal(inspect([[...a,...b,5,1,3]]).excluded.length,0)
 assert.equal(inspect(steps).excluded.length,1)
 assert.deepEqual(geometry({path:{lineString:'[[51.5,-0.1],[71,-131.7]]'}}),[])
})
const iso=m=>stamp(minute('2027-01-06T12:00')+m)
const at=(l,d,a)=>({...l,departureTime:iso(d),arrivalTime:iso(a)})
const journey=legs=>({journey:{legs},safe:true})
const first=at({...south,interChangePosition:'AFTER',interChangeDuration:'3'},10,20)
const timed=b=>journey([first,at(vic,b,b+5)])
const query={prefs:defaults,at:minute(iso(0)),lifts:[]}
test('Next feasible departure replaces an impossible connection, no invented next service',()=>{
 assert.equal(rank(net,[timed(22)],query).list.length,0)
 const result=rank(net,[timed(22),timed(26)],query).list[0]
 assert.equal(result.seq[1].dep,minute(iso(26)))
 assert.equal(result.changes[0].minutes,1)
 assert.equal(result.changes[0].spare,5)
 assert.ok(card(result,0,{...query,from:{name:'A'},to:{name:'B'}},result.elapsed,true,false).includes('Platforms 6 → 5'))
 assert.equal(rank(net,[timed(26)],{...query,arrive:true,at:minute(iso(30))}).list.length,0)
 assert.equal(rank(net,[timed(26)],{...query,arrive:true,at:minute(iso(50))}).list.length,1)
})
test('Child pace adds real walking time without slowing rides',()=>{
 const walk=journey([{mode:{id:'walking'},duration:3,distance:250,instruction:{steps:[{}]}}])
 assert.equal(rank(net,[walk],query).list[0].elapsed,5)
 assert.equal(rank(net,[walk],{...query,prefs:{...defaults,walking:true}}).list[0].elapsed,7)
})
test('London times span midnight and British Summer Time',()=>{
 assert.equal(stamp(minute('2027-07-03T23:56')+10),'2027-07-04T00:06')
 assert.equal(minute('2027-07-03T12:00'),Date.parse('2027-07-03T11:00Z')/60000)
 assert.ok(Number.isNaN(minute('2027-03-28T01:30')))
})
test('UK date entry is always day first, including numeric keypad entry',()=>{
 for(const value of ['06/01/2027','6/1/2027','06012027']){
   assert.equal(inputDate(value),'2027-01-06')
   assert.equal(ukDate(inputDate(value)),'06/01/2027')
 }
 assert.equal(inputDate('29/02/2028'),'2028-02-29')
 for(const value of ['29/02/2027','31/04/2027','12/31/2027','12/12/27',''])assert.equal(inputDate(value),'')
})
test('London calendar date and 24-hour clock are independent of device timezone',()=>{
 const t=minute('2027-07-03T23:06:00Z')
 assert.equal(dateAt(t),'04/07/2027')
 assert.equal(clock(t),'00:06')
 assert.equal(clock(minute(inputDate('06/01/2027')+'T17:40')),'17:40')
 assert.ok(Number.isNaN(minute(inputDate('28/03/2027')+'T01:30')))
 assert.equal(dateAt(minute('2027-12-31T23:55')+10),'01/01/2028')
})
test('Calendar starts on Monday and keeps UK dates across month and year boundaries',()=>{
 const jan=calendar('2027-01','2027-01-06','2026-12-31')
 assert.match(jan,/data-month="2026-12"/)
 assert.match(jan,/aria-label="01\/01\/2027"[^>]*grid-column:5/)
 assert.match(jan,/aria-label="06\/01\/2027" aria-pressed="true"/)
 assert.match(jan,/Today · 31\/12\/2026/)
 assert.match(calendar('2028-02','','2028-02-01'),/29\/02\/2028/)
})

const cam=n=>'9400ZZLUCTN'+n
const viaKx=at({...ride('northern',cam(3),'9400ZZLUKSX5'),arrivalPoint:{...pt('9400ZZLUKSX5'),lat:51.530838,lon:-.121890},
 interChangePosition:'AFTER',interChangeDuration:13,obstacles:[{type:'ESCALATOR',position:'AFTER'}]},15,20)
const pic=(d,term)=>at({...ride('piccadilly','9400ZZLUKSX7','9400ZZLUHBN4'),
  departurePoint:{...pt('9400ZZLUKSX7'),lat:51.530981,lon:-.122965},
  path:{stopPoints:[{id:'940GZZLURSQ'},{id:'940GZZLUHBN'}]},
  routeOptions:[{lineIdentifier:{id:'piccadilly'},directions:[term],direction:'Inbound'}]},d,d+4)
const outside=(distance,duration,steps=[{}])=>({mode:{id:'walking'},duration,distance,instruction:{steps}})
const inside=(a,b,duration,distance=0)=>({...outside(distance,duration,[]),departurePoint:{...pt(a),icsCode:'123'},arrivalPoint:{...pt(b),icsCode:'123'}})
const entry=[outside(595,14),inside('entrance',cam(3),13,8)]
const exit=[inside('9400ZZLUHBN4','gate',4),outside(570,16,[
  {streetName:'Westbound Platform 3',distance:11,travelTime:8},{distance:141,travelTime:310},{streetName:'Kingsway',distance:418,travelTime:420}
])]
const kx=(d,term)=>journey([...entry,viaKx,pic(d,term),...exit])
test('Camden southbound and Holborn westbound use separate station and street estimates, counting platform paths once',()=>{
 const data=[kx(23,'Heathrow'),kx(26,'Rayners Lane')]
 const j=rank(net,data,query).list[0]
 assert.deepEqual(j.paths.map(x=>x.minutes),[13,3,11])
 assert.deepEqual(j.paths.map(x=>x.minsOut),[10,0,7])
 assert.equal(j.changes[0].spare,3)
 assert.equal(j.end-j.start,39)
 assert.equal(j.tight.minutes,36)
 assert.equal(j.tight.spare,0)
 assert.equal(j.seq[1].leg.routeOptions[0].directions[0],'Rayners Lane')
 assert.equal(rank(net,data,{...query,prefs:{...defaults,strict:true}}).list.length,0)
 assert.equal(rank(net,data,{...query,prefs:{...defaults,escalators:false}}).list.length,0)
 const slow=rank(net,[kx(23,'Heathrow'),journey([...entry,at(viaKx,22,27),pic(34,'Heathrow'),...exit])],{...query,prefs:{...defaults,walking:true}}).list[0]
 assert.ok(slow.paths[0].minutes>13&&slow.paths[2].minutes>11)
 assert.equal(slow.seq[0].arr-slow.seq[0].dep,5)
})
test('Only normal entry uses the Camden estimate, never a northbound platform, interchange or disruption',()=>{
 assert.equal(access(null,viaKx).stationBase,2)
 assert.equal(access(null,{...viaKx,isDisrupted:true}).stationBase,0)
 assert.equal(access(null,ride('northern',cam(1),'y')).stationBase,0)
 assert.equal(access(ride('northern','x',cam(4)),viaKx).stationBase,0)
 assert.equal(access(ride('piccadilly','x','9400ZZLUHBN3'),null).stationBase,0)
})
test('Charing Cross counts a zero-second station connector once and retains the two stair warnings',()=>{
 const ch=at(ride('northern',cam(3),'9400ZZLUCHX5'),19,28)
 const out={...inside('9400ZZLUCHX5','gate',6,77),interChangeDuration:6,obstacles:[{type:'STAIRS'},{type:'ESCALATOR'},{type:'STAIRS'}]}
 const street=outside(1027,14,[{streetName:'leave Underground Northern: step 0 cm',travelTime:0,distance:134},{streetName:'Strand',distance:893}])
 const j=rank(net,[journey([...entry,ch,out,street])],query).list[0]
 assert.equal(j.paths.at(-1).metresOut,893)
 assert.equal(j.paths.at(-1).stairTime,2)
 assert.ok(j.paths.at(-1).unknown)
 assert.equal(j.paths.at(-1).inside,4)
 assert.equal(j.end-j.start,43)
})
test('Different Tube termini are interchangeable only across the same served section',()=>{
 assert.equal(rideKey(pic(23,'A')),rideKey(pic(26,'B')))
 assert.notEqual(rideKey(pic(23,'A')),rideKey({...pic(26,'B'),path:{stopPoints:[{id:'940GZZLUHBN'}]}}))
})
test('TfL-resolved addresses trigger relevant interchanges, respecting mode filters',()=>{
 const q={...query,from:{name:'Start'},to:{name:'End'}}
 const legs=[{departurePoint:{lat:51.5393,lon:-.1425},arrivalPoint:{lat:51.5174,lon:-.12}}]
 assert.ok(interchanges(net,q,legs).some(a=>a.via==='940GZZLUKSX'))
 assert.deepEqual(interchanges(net,{...q,prefs:{...defaults,modes:['bus']}},legs),[])
 assert.ok(read('venues').some(([name,,,addr])=>name==='Peacock Theatre'&&addr.includes('Portugal Street')))
})

const stampMs=(m,seconds=0)=>new Date((query.at+m)*60000+seconds*1000).toISOString()
const prediction=(m,p={})=>({naptanId:'940GZZLUCTN',platformName:'Southbound - Platform 4',towards:'Morden via Bank',
 lineId:'northern',direction:'inbound',vehicleId:'123',timestamp:stampMs(0),expectedArrival:stampMs(m),destinationNaptanId:'940GZZLUMDN',...p})
const onward=m=>prediction(m,{naptanId:'940GZZLUKSX',lineId:'piccadilly',towards:'Heathrow T5 via T2&3',platformName:'Westbound - Platform 5',destinationNaptanId:'940GZZLUHR5'})
const live=(a,b)=>({...query,when:'now',boardAt:query.at*60000,boards:new Map([['940GZZLUCTN',a],['940GZZLUKSX',b]])})
test('A live first wait and delayed train change the next boarding. A transfer cannot use a too-early prediction',()=>{
 const q=live([prediction(12),prediction(17)],[onward(25),onward(28)])
 const j=rank(net,[kx(26,'Rayners Lane')],q).list[0]
 assert.deepEqual(j.seq.map(r=>r.source),['live','live'])
 assert.deepEqual(j.seq.map(r=>r.dep-query.at),[17,28])
 assert.deepEqual(j.paths.map(w=>w.spare),[4,3,0])
 assert.equal(j.start,query.at)
 assert.equal(j.end-j.start,43)
 const html=card(j,0,{...q,to:{name:'Test'}},43,true,false)
 assert.match(html,/4 min wait/);assert.match(html,/Heathrow T5/);assert.match(html,/Live/)
 assert.doesNotMatch(card(j,0,{...q,to:{name:'Test'}},43,true,true),/>Live</)
})
test('Fallback beyond the board is labelled, including timetable-only routes and board failures',()=>{
 const q=live([prediction(15)],[onward(22)])
 const j=rank(net,[kx(26,'Rayners Lane')],q).list[0]
 assert.deepEqual(j.seq.map(r=>r.source),['live','scheduled'])
 assert.match(j.seq[1].fallback,/Beyond/)
 assert.match(card(j,0,q,39,false,false),/Scheduled/)
 assert.match(rank(net,[kx(26,'A')],live(null,[])).list[0].seq[0].fallback,/unavailable/)
 assert.equal(rank(net,[kx(26,'A')],{...q,when:'leave'}).list[0].seq[0].source,'scheduled')
 assert.equal(rank(net,[kx(26,'A')],live([prediction(22)],[])).list.length,0)
})
test('Wrong branches, wrong platforms, short turns, stale data and wrong bus poles do not become live departures',()=>{
 const r=rank(net,[kx(26,'A')],query).list[0].seq[0]
 assert.ok(serves(net,r,prediction(15)))
 assert.ok(!serves(net,r,prediction(15,{towards:'Morden via CX'})))
 assert.ok(!serves(net,r,prediction(15,{platformName:'Southbound - Platform 2'})))
 assert.ok(!serves(net,r,prediction(15,{destinationNaptanId:'940GZZLUEUS'})))
 assert.ok(!fresh(prediction(15,{timestamp:stampMs(-4)}),query.at*60000))
 const l=ride('63','490000129D','490000080B','bus')
 l.routeOptions[0].directions=['Honor Oak']
 const p={naptanId:boardId(l.departurePoint),lineId:'63',destinationName:'Honor Oak'}
 assert.ok(serves(net,{leg:l},p))
 assert.ok(!serves(net,{leg:l},{...p,naptanId:'490000129X'}))
 assert.ok(!serves(net,{leg:l},{...p,destinationName:'Clerkenwell'}))
})
test('Use second-resolution arrival at the interchange when the same vehicle can be tracked',()=>{
 const atKx=prediction(21,{naptanId:'940GZZLUKSX',platformName:'Southbound - Platform 8',expectedArrival:stampMs(21,40)})
 const q=live([prediction(15)],[atKx,onward(26),onward(29)])
 const j=rank(net,[kx(26,'Rayners Lane')],q).list[0]
 assert.equal(j.seq[0].both,true)
 assert.equal(j.seq[1].dep-query.at,29)
})
test('Find nearby Camden Town independently and distinguish both school entrances',()=>{
 assert.equal(nearestTube(net,[51.539,-.146]).id,'940GZZLUCTN')
 const matches=read('venues').filter(v=>v[0].startsWith('Westminster Under School'))
 assert.ok(matches.some(v=>v[3].includes('27 Vincent Square')))
 assert.ok(matches.some(v=>v[3].includes('22 Chapter Street')))
})
test('Walking farther to board a train that calls at the nearer station does not improve equal arrivals',()=>{
 const nearer=at(ride('northern',cam(4),'9400ZZLUKSX5'),18,23)
 const farther=at({...ride('northern','9400ZZLUCFM2','9400ZZLUKSX5'),path:{stopPoints:[{id:'940GZZLUCTN'},{id:'940GZZLUEUS'},{id:'940GZZLUKSX'}]}},16,23)
 const a=journey([outside(500,8),nearer]),b=journey([outside(900,15),farther])
 const j=rank(net,[b,a],{...query,when:'now'}).list[0]
 assert.equal(j.seq[0].leg.departurePoint.individualStopId,cam(4))
})
test('Group equivalent Camden platforms without suppressing a different branch at Euston',()=>{
 const route=(a,b,d)=>journey([outside(500,8),at(ride('northern',cam(a),eu(b)),d,d+4)])
 const result=rank(net,[route(3,3,17),route(4,3,15),route(4,5,16)],query)
 assert.equal(result.list.length,2)
 assert.equal(result.list[0].seq[0].dep,query.at+15)
})
