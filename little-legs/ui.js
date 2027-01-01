import {mode,line,isBus,stopName,stopId} from './access.js'
import {clock,duration,dist,dir,service,dateAt,ukDate,now} from './routing.js'
const icons={
 gps:'M12 2v3m0 14v3M2 12h3m14 0h3M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 swap:'M7 20V4m-4 4 4-4 4 4M17 4v16m-4-4 4 4 4-4',
 walk:'M16 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M5 12l3-3 4-1 4 4 3 .5M12 8l-2 6 5 2 2 5M10 14l-1.5 4L5 21',
 buggy:'M3 10h15l2-6h2M3 10a7 7 0 0 0 7 6h1a7 7 0 0 0 7-6M3 10a7 7 0 0 1 7-7v7M9 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 check:'M4 12l5 5L20 6',right:'m9 5 7 7-7 7',down:'m5 9 7 7 7-7',x:'M5 5l14 14M19 5 5 19',
 back:'M20 12H4m7-7-7 7 7 7',arrow:'M4 12h16m-7-7 7 7-7 7',
 map:'m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.5',
 time:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
 train:'M8 3h8q4 0 4 4v8q0 3-3 3H7q-3 0-3-3V7q0-4 4-4M4 11h16M12 3v8M8 14.5h.3m7.5 0h.3M8 18l-3 3m11-3 3 3',
 bus:'M7 3h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3V6q0-3 3-3M4 7h16M4 13h16M7 19v2m10-2v2M8 16h.5M16 16h.5',
 tune:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h5m4 0h9M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 star:'m12 2 3 6.5 7 1-5 5 1.2 6.5-6.2-3.3L5.8 21 7 14.5l-5-5 7-1Z',
 refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
 warning:'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3ZM12 9v5m0 3v.2',
 wheel:'M21 10a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v9l5 12m-10 0 5-12m-9 0h18M5.5 4l13 12M5.5 16l13-12',
 museum:'M2 9 12 3l10 6H2M5 12v6m5-6v6m4-6v6m5-6v6M2 21h20'
}
export const icon=k=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]||icons.pin}"/></svg>`
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const colors={victoria:'#008cc8',jubilee:'#808992',central:'#cc3b36',northern:'#192224',bakerloo:'#894d29',piccadilly:'#193e96',circle:'#edbf11',district:'#08734b',metropolitan:'#8f1852','elizabeth-line':'#6951a0','hammersmith-city':'#dc8cad',overground:'#eb8115',dlr:'#00867e','river-bus':'#188fc3','national-rail':'#c5414d'}
export const color=l=>colors[line(l)]||colors[mode(l)]||(isBus(l)?'#bc3036':'#17634c')
const stop=p=>esc(stopName(p)+(p?.stopLetter?' · Stop '+p.stopLetter:''))
const chip=l=>`<span class="pill ${isBus(l)?'bus':''}" style="--lineColor:${color(l)}">${isBus(l)?icon('bus'):''}${esc(service(l))}</span>`
const feature=x=>x.cross?'Cross the platform at '+x.stationLabel:x.same?'Stay at '+(x.letter?'stop '+x.letter:'the same stop')+' at '+x.stationLabel.replace(/ Station$/,''):'Change at '+x.stationLabel
function accessTime(x,boarding){
 if(x.minsOut>0&&x.inside){
   const walk=x.minsOut+' min walk',station=(x.minutes-x.minsOut)+' min at '+x.stationLabel
   return (boarding?[walk,station]:[station,walk]).join(' + ')
 }
 return x.minutes+' min '+(boarding?'to board':'after last stop')
}
const endpoints=j=>[accessTime(j.paths[0],true),accessTime(j.paths.at(-1),false)].map(esc).join('<br>')
const originLabel=r=>r.source==='live'?'Live':r.source==='updated'?'TfL update':'Scheduled'
const waitLabel=min=>min?min+' min wait':'No wait'
function waitList(j){
 return '<div class="waits">'+j.seq.map((r,k)=>`<div><span class="source ${r.source==='live'?'predicted':''}">${originLabel(r)}</span><span>${clock(r.dep)} · ${esc(service(r.leg))}</span><span>${waitLabel(j.paths[k].spare)}</span></div>`).join('')+'</div>'
}
function description(j){
 if(!j.seq.length)return ['Walk all the way',`${dist(j.metresWalk)} at your pace. No changes or waits.`]
 const x=[...j.changes].sort((a,b)=>b.minutes-a.minutes)[0]
 if(!x){
   return [isBus(j.seq[0].leg)?'One bus, no changes':'Direct to '+stopName(j.seq[0].leg.arrivalPoint),'']
 }
 const detail=x.same?'No walk between buses':x.cross?'Level change':x.lifts?x.lifts+' lift'+(x.lifts>1?'s':''):x.escalators?'Escalator access':'Allow time between services'
 const note=[x.branchLabel,x.platforms,x.cross?'':detail,x.distance?dist(x.distance):''].filter(Boolean).join(' · ')
 return [feature(x),`${note}. ${x.minutes} min to change, ${x.spare} min spare.`]
}
const warn=v=>`<div class="warning">${icon('warning')}${esc(v)}</div>`
// Calendar days are civil dates. Step through them in UTC to avoid DST shifts.
export function calendar(month,selected,today){
 const first=new Date(month+'-01T00:00Z')
 const title=first.toLocaleDateString('en-GB',{timeZone:'UTC',month:'long',year:'numeric'})
 const offset=(first.getUTCDay()+6)%7
 const adjacent=delta=>new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+delta,1)).toISOString().slice(0,7)
 const days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()
 const cells=Array.from({length:days},(_,i)=>{
   const date=month+'-'+String(i+1).padStart(2,'0')
   return `<button data-date="${date}" aria-label="${ukDate(date)}" aria-pressed="${date===selected}" ${date===today?'aria-current="date"':''} ${date<today?'disabled':''} ${i?'':'style="grid-column:'+(offset+1)+'"'}>${i+1}</button>`
 })
 return `<div id="calendarGrid">
   <div class="row"><button aria-label="Previous month" data-month="${adjacent(-1)}" ${month<=today.slice(0,7)?'disabled':''}>${icon('back')}</button>
   <strong aria-live="polite">${title}</strong><button aria-label="Next month" data-month="${adjacent(1)}" ${month==='9999-12'?'disabled':''}>${icon('arrow')}</button></div>
   <div class="days">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(s=>'<span>'+s+'</span>').join('')}${cells.join('')}</div>
   <button class="today" data-date="${today}">Today · ${ukDate(today)}</button>
 </div>`
}
const day=(t,ref)=>dateAt(t)===dateAt(ref)?'':dateAt(t)+' '
export function card(j,i,q,fast,opened,stale){
 const [title,sub]=description(j)
 const clockRange=day(j.start,q.at)+clock(j.start)+' – '+day(j.end,j.start)+clock(j.end)
 const caution=j.paths.some(x=>x.waterloo||x.above||x.unknown||x.bad)
 const label=i===0?(j.elapsed>fast?'Easier · +'+(j.elapsed-fast)+' min':caution?'Fastest · Check access':'Best fit'):j.elapsed===fast?'Fastest':(j.changes.length?j.changes.length+' change'+(j.changes.length===1?'':'s'):'No changes')
 const extra=j.info.length?' · '+j.info.length+' notice'+(j.info.length===1?'':'s'):''
 return `<article class="option ${opened||!i?'active':''}" id="card-${i}">
  <div class="banner" ${i?'style="background:#eef1e9;color:var(--muted)"':caution?'style="background:var(--warn);color:var(--caution)"':''}><span class="label">${!i&&!caution?icon('star'):''}${label}</span><span>${clockRange}</span></div>
  <div class="body"><div class="split"><div class="chips">${j.seq.length?j.seq.map(r=>chip(r.leg)).join(icon('right')):icon('walk')+' Walk'}</div>
  <div class="dur">${j.end-j.start} <small>min</small></div></div>
  <h3>${esc(title)}</h3>${sub?`<p class="sub">${esc(sub)}</p>`:''}
  ${j.seq.length?`<p class="detailtext">${endpoints(j)}</p>`:''}
  ${j.seq.length&&!stale&&q.when==='now'?waitList(j):''}
  ${j.tight&&!stale?`<p class="sub">With the ${clock(j.tight.dep)} ${esc(service(j.seq[1].leg))}${q.when==='now'?' ('+originLabel(j.tight)+')':''} instead, ${j.tight.minutes} min total with ${j.tight.spare?j.tight.spare+' min':'no'} spare at the change.</p>`:''}
  ${j.warnings.map(warn).join('')}</div>
  <button class="bottom" data-action="expand" data-i="${i}" aria-controls="detail-${i}" aria-expanded="${opened}">${icon('walk')}<span>${j.totalWalk} min walking &amp; access${extra}</span>${icon('down')}</button>
  <div class="details" id="detail-${i}" ${opened?'':'hidden'}>${opened?detail(j,i,q,stale):''}</div></article>`
}
const tool=(action,name,i,k,ico,cls='action')=>`<button class="${cls}" data-action="${action}" data-i="${i}" data-k="${k}">${ico?icon(ico):''}${esc(name)}</button>`
function instructions(x){
 const steps=x.legs.flatMap(l=>l.instruction?.steps||[]).filter(s=>!(s.travelTime===0&&/^(enter|leave) underground/i.test(s.streetName||''))).map(s=>[s.descriptionHeading,s.description].filter(Boolean).join(' ').replace(/\s+/g,' ').trim()).filter(Boolean)
 return steps.length&&!x.bad?`<details><summary>Walking directions</summary><ol>${steps.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol></details>`:''
}
const paras=a=>a.filter(Boolean).map(m=>'<p>'+esc(m)+'</p>').join('')
function detail(j,i,q,stale){
 const events=j.paths.map((x,k)=>{
   const r=j.seq[k],prev=j.seq[k-1]
   const text=x.change?feature(x):x.first&&r?'Reach '+stop(r.leg.departurePoint):'Walk to '+esc(q.to.name)
   const head=`<div class="event"><time>${clock(x.begin)}</time><div><b>${x.change?esc(text):text}</b>
     <p>${x.minutes} min${x.metresOut&&x.inside&&!x.change?' · '+dist(x.metresOut)+' outside':x.metres?' · '+dist(x.metres)+(x.inside?' mapped':''):''}${x.change?' · '+x.spare+' min spare':''}</p>
     ${!x.change&&x.inside&&x.minsOut?`<p>${esc(accessTime(x,x.first))}</p>`:''}
     ${x.change&&isBus(prev.leg)&&isBus(r.leg)&&!x.same?'<p>'+stop(prev.leg.arrivalPoint)+' → '+stop(r.leg.departurePoint)+'</p>':''}
     ${paras([x.features.join(' → '),...x.info])}${instructions(x)}
     ${x.legs.length?tool('walkmap','Show on map',i,k):''}${x.lifts?tool('lift','Lift out',i,k):''}${x.change?tool('extra','Adjust time',i,k):''}
     </div></div>`
   if(!r)return head
   const l=r.leg
   const platform=r.from?.num?' · Platform '+esc(r.from.num):''
   const prediction=stale?'Saved departure':originLabel(r)+(r.fallback?' · '+esc(r.fallback):'')
   const towards=r.towards||dir(l)
   return head+`<div class="event" style="--stripe:${color(l)}"><time>${clock(r.dep)}</time><div>
    <b>${esc(service(l))}${towards?' towards '+esc(towards):''}</b>
    <p>${stop(l.departurePoint)}${platform}</p><p>${prediction}</p>
    <p>${waitLabel(x.spare)} · ${r.source==='live'&&!r.both?'Estimated ride':'Ride'} ${r.arr-r.dep} min</p>
    ${r.from?.doors?paras(['Level boarding point · '+r.from.doors]):''}
    <p>Get off at <strong>${stop(l.arrivalPoint)}</strong>${r.to?.num?' · Platform '+esc(r.to.num):''} at ${clock(r.arr)}.</p>
    ${r.to?.doors?paras(['Level access on arrival · '+r.to.doors]):''}
    ${!stale&&stopId(l.departurePoint)?tool('board','Live board',i,k):''}${tool('missed','Missed it',i,k)}${tool('here','Replan from stop',i,k)}
   </div></div>`
 }).join('')
 const known=j.paths.reduce((a,x)=>a+x.count,0)
 const stairSummary=(known?(j.paths.some(x=>x.estimated)?'About '+known+' steps · ':known+' mapped steps · '):'')+(j.paths.some(x=>x.unknown||x.unverified)?'Some step counts unknown':j.safe?'TfL searched to avoid stairs':'Access details may be incomplete')
 return `<div class="tools">${tool('map','Map',i,0,'map','outline')}${tool('save','Save trip',i,0,'star','outline')}${tool('offline','Keep offline',i,0,null,'outline')}</div>
 <p>${j.metresWalk?dist(j.metresWalk)+' mapped · ':''}Longest walk or change ${j.longest} min</p><p>${stairSummary}</p>
 ${j.info.length?'<details open><summary>TfL service notices</summary>'+paras(j.info)+'</details>':''}
 <div class="timeline">${events}<div class="event"><time>${clock(j.end)}</time><b>Arrive at ${esc(q.to.name)}</b></div></div>`
}
export function links(q){
 const val=p=>encodeURIComponent(p.coords?.join(',')||p.name+', London')
 const start=val(q.from),end=val(q.to)
 const url='https://www.google.com/maps/dir/?api=1&origin='+start+'&destination='+end+'&travelmode='
 const link=(dest,title)=>`<a target="_blank" rel="noopener noreferrer" href="${esc(dest)}">${title} ↗</a>`
 return `<details><summary>Other ways to travel</summary><p>These open other services. Your preferences do not carry over. Check child equipment, availability and fares.</p><div class="linkbox">${link(url+'driving','Driving')+link(url+'bicycling','Cycling')+link('https://tfl.gov.uk/modes/taxis-and-minicabs/','Taxis & minicabs')+link('https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]='+end,'Private hire')+link('https://tfl.gov.uk/help-with-travel/ways-to-travel/woolwich-ferry','Woolwich Ferry')+link('https://www.thamesclippers.com/plan-your-journey','River Bus')+link('https://tfl.gov.uk/plan-a-journey/','TfL planner')}</div></details>`
}
