// Transport for London stationdata-detailed, indexed by individual stop, not station name.
// NaPTAN suffixes are NOT platform numbers. Some stop IDs even represent several platforms.
export const point = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? [p.lat,p.lon] : null
export const metres = (a,b) => a && b ? Math.round(Math.hypot((a[0]-b[0])*111200,(a[1]-b[1])*69400)) : 0
export const stopName = p => (p?.commonName || 'Stop').replace(/\s+(Underground|Rail|DLR|Overground) Station$/i,'').replace(/\s+/g,' ')
export const stopId = p => p?.individualStopId || p?.naptanId || p?.icsCode || ''
export const line = leg => leg?.routeOptions?.[0]?.lineIdentifier?.id || leg?.mode?.id || ''
export const mode = leg => leg?.mode?.id || ''
export const isBus = l => ['bus','replacement-bus','coach'].includes(mode(l))
export const isRail = l => ['tube','overground','elizabeth-line','national-rail','dlr','tram'].includes(mode(l))
export function initNetwork(data,steps=[]) {
  const idx=new Map()
  for(const [id,station] of Object.entries(data.stations)){
    station.id=id
    for(const [key,records] of Object.entries(station.platforms)){
      if(key==='_')continue
      idx.set(key,[...(idx.get(key)||[]),...records.map(([node,service,num,dir,entry,doors,area])=>({station,node,service,num,dir,entry,doors,area}))])
    }
  }
  return {idx,steps,stations:data.stations,date:data.date}
}
export function platform(net,leg,end){
  if(!isRail(leg))return null
  const p=leg[end+'Point'], id=stopId(p)
  let ps=net.idx.get(id)||[]
  const service=line(leg).replace('elizabeth-line','elizabeth')
  const exact=ps.filter(x=>x.service===service)
  if(exact.length)ps=exact
  else if(mode(leg)==='tube')return null
  if(!ps.length)return null
  if(ps.length>1 && p.platformName){
    const name=p.platformName.match(/^(?:platform )?(\d+)$/i)
    const filtered=ps.filter(x=>x.num===name?.[1])
    if(filtered.length)ps=filtered
  }
  // Never pick a specific direction or carriage from an ambiguous stop.
  if(!ps.every(x=>x.station===ps[0].station && x.node===ps[0].node))return null
  return ps[0]
}
const normal=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'')
export function alertsFor(notices,pt,platform){
  return (notices||[]).filter(n=> (n.icsCode && String(n.icsCode)===pt?.icsCode) ||
    (n.naptanCode && [pt?.naptanId,platform?.area].includes(n.naptanCode)))
}
export function findPath(station,from,to,outages=[]){
  if(!station||from==null||to==null)return null
  const queue=[[from,[],0]], seen=new Set()
  while(queue.length){
    queue.sort((a,b)=>a[2]-b[2])
    const [cur,path,cost]=queue.shift()
    if(cur===to)return path
    if(seen.has(cur))continue
    seen.add(cur)
    for(const [a,b,kind] of station.edges){
      if(a!==cur||seen.has(b)||(from!==0 && to!==0 && b===0))continue
      const lift=kind && kind!=='ramp'
      if(lift && outages.some(n=>{
        const areas=[station.areas[a],station.areas[b]].map(normal)
        return areas.includes(normal(n.outageStartArea)) && areas.includes(normal(n.outageEndArea))
      }))continue
      queue.push([b,[...path,{kind,from:a,to:b}],cost+(lift?100:kind?3:1)])
    }
  }
  return null
}
export function geometry(l){
  let coords
  try{coords=JSON.parse(l.path?.lineString||'[]')}catch{return []}
  if(!Array.isArray(coords)||coords.length<2||coords.some(p=>!Array.isArray(p)||!(p[0]>50.8&&p[0]<52.1&&p[1]>-1.2&&p[1]<1.1)))return []
  if(metres(coords[0],point(l.departurePoint))>300||metres(coords.at(-1),point(l.arrivalPoint))>300)return []
  return coords
}
// Only match a mapped outdoor staircase if the walk follows BOTH ends in sequence.
// Keep these as estimates. An unmatched walk is not evidence of zero stairs.
export function streetSteps(coords,ways){
  if(coords.length<2||!ways.length)return []
  const matched=[]
  let walked=0
  for(let i=1;i<coords.length;i++){
    const a=coords[i-1],b=coords[i], dx=(b[0]-a[0])*111200,dy=(b[1]-a[1])*69400
    const len=Math.hypot(dx,dy)
    if(len<0.4)continue
    for(const [lat,lon,lat2,lon2,count,sign,id] of ways){
      if(Math.abs(lat-a[0])>(len+3)/111200 || Math.abs(lon-a[1])>(len+3)/69400)continue
      const project=(x,y)=>{
        const u=(x-a[0])*111200,v=(y-a[1])*69400
        const d=(u*dx+v*dy)/len
        return Math.abs(u*dy-v*dx)/len<1.6 && d>=-1.1 && d<=len+1.1 ? d : NaN
      }
      const l=project(lat,lon),r=project(lat2,lon2)
      if(!(Math.abs(r-l)>0.65)||matched.some(m=>m.id===id))continue
      matched.push({count,id,offset:walked+Math.min(l,r),incline:sign?((r-l)*sign>0?'UP':'DOWN'):''})
    }
    walked+=len
  }
  return matched
}
const sameStop=(a,b)=> a?.individualStopId && a.individualStopId===b?.individualStopId
export function checkAccess(net,prev,next,walks,source,notices,prefs){
  const a=prev?.arrivalPoint,b=next?.departurePoint,change=!!(prev&&next)
  const pa=platform(net,prev,'arrival'),pb=platform(net,next,'departure')
  const s=pa?.station||pb?.station
  const linked=!!s && (!prev||pa?.station===s) && (!next||pb?.station===s)
  const from=pa?.node||0, to=pb?.node||0
  const warnings=[],excluded=[],info=[], features=[]
  const same=!!(change && isBus(prev)&&isBus(next)&&sameStop(a,b))
  let obs=[...(prev?.obstacles||[]).filter(o=>o.position!=='BEFORE'&&o.position!=='ORIGIN'),
    ...walks.flatMap(w=>w.obstacles||[]),...(next?.obstacles||[]).filter(o=>['BEFORE','ORIGIN'].includes(o.position))]
  const train=!!(isRail(prev)||isRail(next))
  const stationLabel=stopName(isRail(prev)?a:(b||a))
  const out=[...new Set([...(isRail(prev)?alertsFor(notices,a,pa):[]),...(isRail(next)?alertsFor(notices,b,pb):[])])]
  const disabled=prefs.noLifts||[]
  const path=linked?findPath(s,from,to,out):null
  const old=linked&&out.length?findPath(s,from,to):null
  const level=change&&path!=null&&from!==to&&path.length===1&&!path[0].kind
  const cross=level&&['HUBEUS','940GZZLUOXC','HUBFPK'].includes(s.id) && pa.dir===pb.dir && !obs.some(o=>['STAIRS','ESCALATOR','LIFT'].includes(o.type))
  const euston=cross&&s.id==='HUBEUS'
  const waterloo=[a,b].some((p,i)=>p?.individualStopId==='9400ZZLUWLO2'&&line(i?next:prev)==='bakerloo')
  if(waterloo)warnings.push('Waterloo · Large gap on the southbound Bakerloo platform. TfL advises against using it with a pushchair.')
  const platforms=cross?`Platforms ${pa.num} → ${pb.num}`:''
  if(cross)info.push(`Cross from platform ${pa.num} to ${pb.num} on the same level.${euston&&pa.dir==='Southbound'?' Use the Northern line via Bank for this change.':''}`)
  if(same)info.push(`Stay at the same stop${a.stopLetter?' ('+a.stopLetter+')':''}. No crossing needed.`)
  if(pb?.entry&&!prev)info.push('Step-free entrance · '+pb.entry)
  const active=obs.filter(o=>['ESCALATOR','LIFT','STAIRS','RAMP'].includes(o.type))
  // TfL sometimes drops the station obstacles when a street address is
  // attached. Match the directional platform, never the whole station.
  const camden=!prev&&line(next)==='northern'&&/^9400ZZLUCTN[34]$/.test(stopId(b))
  const holborn=!next&&line(prev)==='piccadilly'&&stopId(a)==='9400ZZLUHBN4'
  const standard=(camden||holborn)&&!active.some(o=>o.type==='LIFT')&&active.filter(o=>o.type==='STAIRS').length<=1
  if(standard&&!active.length){
    for(const type of camden?['ESCALATOR','STAIRS']:['STAIRS','ESCALATOR','ESCALATOR'])
      active.push({type,incline:camden?'DOWN':'UP'})
  }
  let escalators=active.filter(o=>o.type==='ESCALATOR').length
  let lifts=active.filter(o=>o.type==='LIFT').length
  const stairObs=active.filter(o=>o.type==='STAIRS')
  const graphLifts=path?.filter(e=>e.kind&&e.kind!=='ramp')||[]
  if(!active.length && !cross && path && graphLifts.length){
    lifts=graphLifts.length
    info.push('Mapped lift route · '+graphLifts.map(e=>e.kind).join(' → '))
  }
  if(active.length)features.push(...active.map(o=>({ESCALATOR:'Escalator',LIFT:'Lift',RAMP:'Ramp',STAIRS:'Stairs'})[o.type]+({UP:' ↑',DOWN:' ↓'}[o.incline]||'')))
  if(!active.length && path?.some(e=>e.kind==='ramp'))features.push('Ramp')
  if(!active.length && level)features.push('Level walkway')
  const cg=!change && (a||b)?.naptanId==='940GZZLUCGN' && line(prev||next)==='piccadilly'
  if(cg&&!obs.length){lifts=1;features.push('Use the lift')}
  if(lifts && disabled.includes(stationLabel))excluded.push('Avoiding lifts at '+stationLabel)
  if(escalators && !prefs.escalators)excluded.push('Escalator at '+stationLabel)
  if(!active.length && old&&!path&&old.some(e=>e.kind&&e.kind!=='ramp'))lifts=1
  if(lifts && out.length){
    if(old&&!path)excluded.push('Lift route disrupted at '+stationLabel)
    else warnings.push(stationLabel+' · Lift disruption reported. Check the affected route.')
    info.push(...out.map(o=>o.message))
  }
  const counts=[]
  // Approximate flight sizes, corroborated by TfL's directional station
  // obstacles, London Drum's station guide and OSM way 431299974 at Holborn.
  if(standard){
    counts.push({count:camden?22:20,incline:camden?'DOWN':'UP'})
    info.push(camden?'Camden High Street has level access to the ticket hall. The Kentish Town Road entrance has about 5 additional steps.':'From the westbound Piccadilly platform, take the stairs up and then two escalators to the street.')
  }
  // Covent Garden's lift landing links to each Piccadilly platform via 19 fixed steps.
  // OSM ways 569883382 & 569883386, corroborated by stepfreerail.com/stations/CoventGarden.shtml.
  if(cg && (lifts||stairObs.length===1||!obs.length)){
    counts.push({count:19,incline:prev?'UP':'DOWN'})
    info.push('Covent Garden · Allow for 19 steps between lift and platform.')
  }
  const outdoor=walks.filter(w=>w.instruction?.steps?.length)
  for(const w of outdoor)counts.push(...streetSteps(geometry(w),net.steps))
  const unknown=stairObs.length>(cg||standard?1:0) || outdoor.some(w=>(w.instruction.steps||[]).some(x=>/\b(stairs|steps|staircase)\b/i.test([x.descriptionHeading,x.description,x.trackType].join(' '))))&&!counts.some(c=>c.id)
  const sum=arr=>arr.reduce((n,v)=>n+v.count,0)
  const count=sum(counts),above=count>prefs.maxSteps || ['UP','DOWN'].some(d=>sum(counts.filter(x=>x.incline===d || !x.incline))>prefs[d==='UP'?'maxUp':'maxDown'])
  const unverified=train&&!cross&&!path&&!active.length&&!source.safe&&!cg
  const tag=change?stationLabel:train?stationLabel:'Walking route'
  if(counts.some(v=>v.id))info.push('Possible outdoor steps mapped by OpenStreetMap. Check signs on the walk.')
  const stepsLabel=standard?'About '+count+' steps'+(counts.length===1?(camden?' down':' up'):''):count+' mapped steps'
  if(count)warnings.push(`${tag} · ${stepsLabel}.${above?' Extra time included.':''}`)
  if(unknown)warnings.push(`${tag} · Stairs, count unknown. Extra time included.`)
  if(prefs.strict && (above||unknown||unverified))excluded.push(tag+(above?' · Too many steps':' · Stair count unconfirmed'))
  if(unverified)info.push('Station access unconfirmed. Check signs for stairs.')
  if(source.safe && !count && !unknown && train && !cross)info.push('TfL routed to avoid fixed stairs.')
  const mapped=linked?s.dist[from+':'+to]:0
  const distance=(!escalators&&!stairObs.length)?mapped||0:0
  // A station allowance already covers traversing the staircase. Add
  // only the extra handling time there, not a second full stair walk.
  const covered=!change&&train&&walks.some(w=>w.interChangeDuration||(!w.instruction?.steps?.length&&w.duration))
  const additional=standard||covered&&stairObs.length
  const stairTime=(additional?Math.ceil(count/25):Math.ceil(count*(prefs.buggy?5:3)/60)+(above?1:0))+
    (unknown?Math.max(stairObs.length,1)*(additional?1:prefs.buggy?3:2):0)
  const restricted=[prev,next,...walks].some(l=>l?.isDisrupted&&!l.disruptions?.length||[...(l?.disruptions||[]),...(l?.plannedWorks||[])].some(n=>
    /escalator|crowd|congestion|entrance|exit.only|queue|station (?:is )?closed/i.test(n.description||n.summary||'')))
  // Estimated unqueued station time before any extra stair allowance.
  // Never shorten a train-to-train connection or a disrupted access path.
  const stationBase=standard&&!restricted?(camden?2:3):0
  const branch=s?.id==='HUBEUS'&&change&&pa&&pb&&[pa.service,pb.service].includes('northern')?[pa,pb].find(x=>x.service==='northern'):null
  const viaBank=branch&&['6','3'].includes(branch.num)
  const branchLabel=branch?(viaBank?'Northern via Bank':'Northern via Charing Cross'):
    change&&[prev,next].some(l=>line(l)==='northern'&&[l.departurePoint,l.arrivalPoint].some(p=>/^9400ZZLUKSX[45]$/.test(stopId(p))))?'Northern via Bank':''
  return {cross,euston,platforms,branchLabel,same,letter:same?a.stopLetter:'',waterloo,stationLabel,features,lifts,escalators,above,unknown,unverified,count,distance,stairTime,stationBase,level,restricted,estimated:standard,warnings,excluded,info,key:[stopId(a),stopId(b)].join('>')}
}
