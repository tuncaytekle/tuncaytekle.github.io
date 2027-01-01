import {point,initNetwork,stopName} from './access.js'
import {clock,stamp,now,minute,defaults,rank,ukDate,dateAt,inputDate} from './routing.js'
import {stopSearch,search,arrivals,postcode} from './tfl.js'
import {boardId,onLine,fresh} from './boards.js'
import {esc,icon,card,links,calendar} from './ui.js'
import {createMap} from './map.js'

const $=id=>document.getElementById(id)
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon))
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('ll.'+key))??fallback}catch{return fallback}}
function save(key,value){
 try{localStorage.setItem('ll.'+key,JSON.stringify(value));return true}
 catch{toast('Storage unavailable on this device.');return false}
}
let timer
function toast(text){
 $('toast').textContent=text;$('toast').hidden=false
 clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3800)
}
const blank=()=>({from:null,to:null})
let prefs={...structuredClone(defaults),...read('preferences',{})},places=blank(),saved=read('saved',[]),q,data,selected=-1,showAll=false,offline=false,job,alive
let activeField,found=[],index=-1,debounce,suggest,net,via=null
const map=createMap((key,p)=>{edit();setPlace(key,p)})
let venues=[]
const ready=Promise.all(['network','steps','venues','services'].map(k=>fetch('./'+k+'.json').then(r=>r.json()).catch(()=>null))).then(([s,t,v,services])=>{
 net=initNetwork(s||{stations:{},date:'unavailable'},t||[])
 net.services=services||{}
 net.partial=!s||!t||!services
 venues=(v||[]).map(([name,lat,lon,sub])=>loc(name,lat,lon,sub))
 if(['from','to'].includes(document.activeElement?.id)&&index<0)suggestions(document.activeElement.id)
})
const loc=(name,lat,lon,sub='London landmark')=>({name,coords:[lat,lon],sub})
const landmarks=[
 // Prefer TfL's entrance point to the building centroid.
 loc('London Eye',51.50332,-.11957),loc('Natural History Museum',51.49636,-.17619),loc('Science Museum',51.49765,-.17433),
 loc('British Museum',51.51804,-.12621),loc('London Transport Museum',51.5117,-.12166),loc('London Zoo',51.53565,-.1534),
 loc('Tate Modern',51.50777,-.09892),loc('Tate Britain',51.491,-.1276),loc('National Gallery',51.50865,-.1282),
 loc('Tower of London',51.50817,-.07638),loc('Tower Bridge',51.50546,-.0754),loc('Hyde Park',51.5045,-.15275),
 loc('Buckingham Palace',51.50158,-.1410),loc('Big Ben',51.50073,-.1246),loc('Southbank Centre',51.5066,-.1167),
 loc('Borough Market',51.50543,-.0907),loc('Sky Garden',51.511,-.0835),loc('Regent’s Park',51.52377,-.15475),
 loc('Diana Memorial Playground',51.5091,-.18745),loc('Young V&A',51.5288,-.0555),loc('V&A South Kensington',51.4966,-.1723),
 loc('St Paul’s Cathedral',51.5138,-.0993),loc('Trafalgar Square',51.508,-.12815),loc('Covent Garden Market',51.5121,-.1227),
 loc('Kew Gardens · Victoria Gate',51.47818,-.2935),loc('Cutty Sark',51.4828,-.0095),
 loc('The O2',51.50236,.0041),loc('National Maritime Museum',51.48113,-.0054),loc('SEA LIFE London Aquarium',51.50196,-.1195),
 loc('King’s Cross Square',51.5307,-.1232),loc('Granary Square',51.53585,-.1252),loc('Paddington Bear Experience',51.5016,-.1188),
 loc('Peacock Theatre',51.514366,-.117566,'Theatre · Portugal Street · WC2A 2HT')
]
const examples=[
 [landmarks.find(x=>x.name==='King’s Cross Square'),landmarks[0],'wheel'],
 [loc('Woodside Park',51.617928,-.185482),loc('Green Park',51.506594,-.142486),'train'],
 [loc('Covent Garden',51.513037,-.124172),landmarks[1],'museum']
]
const modes={tube:'Tube',bus:'Bus & night bus','elizabeth-line':'Elizabeth line',overground:'London Overground',dlr:'DLR','national-rail':'National Rail & Thameslink',tram:'Tram','river-bus':'River Bus','cable-car':'Cable car',coach:'Coach',walking:'Walking only route'}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/\bst(?:ation)?\b/g,'st').replace(/[^a-z0-9]/g,'')
function setPlace(key,p){
 places[key]=p;$(key).value=p?.name||'';closeMatches()
 showMatch(key,p)
 map.draw(places)
}
function showMatch(key,p){
 const row=$(key+'Row')
 row.querySelector('.place-match')?.remove()
 if(!p?.coords||!p.sub||p.id||p.sub==='London landmark')return
 const text=document.createElement('small')
 text.className='place-match'
 text.textContent='✓ '+p.sub
 row.append(text)
}
function swap(){
 const a=places.from||{name:$('from').value},b=places.to||{name:$('to').value}
 setPlace('from',b);setPlace('to',a)
}
function closeMatches(){
 clearTimeout(debounce);suggest?.abort()
 $('matches').hidden=true
 for(const key of ['from','to']){$(key).setAttribute('aria-expanded','false');$(key).removeAttribute('aria-activedescendant')}
 index=-1;found=[]
}
function matches(key,items,extra=false){
 activeField=key
 found=[]
 for(const x of items){
   if(x.name&&!found.some(y=>norm(y.name)===norm(x.name) && (!y.coords||!x.coords||Math.hypot(y.coords[0]-x.coords[0],y.coords[1]-x.coords[1])<.003)))found.push(x)
   if(found.length===9)break
 }
 index=-1
 const options=found.map((p,i)=>`<button type="button" tabindex="-1" role="option" aria-selected="false" id="match-${i}" data-num="${i}">${icon(p.id?'train':'pin')}<span>${esc(p.name)}<small>${esc(p.sub||'London')}</small></span></button>`).join('')
 $('matches').innerHTML=options+(extra?`<button type="button" tabindex="-1" role="option" data-num="-1">${icon('pin')}Use as address or postcode</button>`:'')
 $('matches').hidden=!$('matches').innerHTML
 $(key).setAttribute('aria-expanded',String(!$('matches').hidden))
}
function selectPlace(i){
 const key=activeField,p=found[i]
 closeMatches()
 if(p)setPlace(key,p)
 else places[key]=null
 if(key==='from'&&!$('to').value)$('to').focus()
 else $(key).blur()
}
function suggestions(key){
 closeMatches()
 const term=$(key).value.trim(),needle=norm(term)
 if(!needle){
   matches(key,[...saved.flatMap(s=>[s.from,s.to]),...landmarks.slice(0,4)])
   return
 }
 const stations=Object.entries(net?.stations||{}).map(([id,v])=>({name:v.name,id,coords:v.coords,sub:'Station · '+v.name}))
 if(postcode.test(term)){
   const code=needle.toUpperCase()
   matches(key,[{name:code.slice(0,-3)+' '+code.slice(-3),sub:'Postcode · Look up with TfL'}])
   return
 }
 const local=[...landmarks,...stations,...(needle.length>=2?venues:[])].filter(p=>norm(p.name).includes(needle)).sort((a,b)=>norm(a.name).indexOf(needle)-norm(b.name).indexOf(needle)||a.name.length-b.name.length)
 matches(key,local,true)
 if(needle.length<3)return
 suggest=new AbortController()
 const signal=suggest.signal
 debounce=setTimeout(async()=>{
   try{
     const remote=await stopSearch(term,signal)
     if(!signal.aborted&&index<0)matches(key,[...local.slice(0,5),...remote],true)
   }catch{}
 },380)
}
$('matches').onmousedown=e=>e.preventDefault()
$('matches').onclick=e=>{const b=e.target.closest('button');if(b)selectPlace(+b.dataset.num)}
for(const key of ['from','to']){
 const el=$(key)
 el.onfocus=()=>{el.select();suggestions(key)}
 el.oninput=()=>{places[key]=null;showMatch(key,null);suggestions(key)}
 el.onkeydown=e=>{
   if(e.key==='Escape'){closeMatches();return}
   if(['ArrowDown','ArrowUp'].includes(e.key)&&found.length){
     e.preventDefault()
     index=(index+(e.key==='ArrowDown'?1:-1)+found.length)%found.length
     found.forEach((p,i)=>$('match-'+i).setAttribute('aria-selected',String(i===index)))
     el.setAttribute('aria-activedescendant','match-'+index);$('match-'+index).scrollIntoView({block:'nearest'})
   }else if(e.key==='Enter'&&found.length&&(index>=0||norm(found[0].name)===norm(el.value))){
     e.preventDefault();selectPlace(Math.max(0,index))
     if(key==='to'&&$('from').value)$('planner').requestSubmit()
   }else if(e.key==='Tab')closeMatches()
 }
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#matches,#from,#to'))closeMatches()})
function startCards(){
 const list=(items,type)=>`<div class="list">${items.map(([from,to,pic],i)=>`<button data-${type}="${i}"><span class="tile">${icon(pic)}</span><span>${esc(to.name)}<small>From ${esc(from.name)}</small></span>${icon('right')}</button>`).join('')}</div>`
 $('examples').innerHTML=list(examples,'example')
 $('saved').innerHTML=saved.length?'<div class="section-top"><h2>Saved trips</h2><button id="manage">Manage</button></div>'+list(saved.map(s=>[s.from,s.to,'star']),'saved'):''
 const last=read('offline')
 const savedAt=last&&Math.floor(last.checked/60000)
 $('resume').innerHTML=last?`<div class="section-top"><h2>Offline directions</h2><button id="forget">Remove</button></div><div class="list"><button id="resumeLast">${icon('map')}<span>${esc(last.q.to.name)}<small>Saved ${dateAt(savedAt)} · ${clock(savedAt)} · Offline</small></span></button></div>`:''
}
$('start').onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.id==='manage')return manage()
 if(b.id==='forget'){save('offline',null);return startCards()}
 if(b.id==='resumeLast'){
   const last=read('offline');if(!last)return
   q=last.q;data={list:[last.route],checked:last.checked,excluded:[],pending:[]};offline=true
   $('when').value=q.when||'now';$('when').onchange()
   if($('when').value!=='now')setJourneyTime(q.at)
   setPlace('from',q.from);setPlace('to',q.to);selected=0
   showResults();return
 }
 const pair=b.dataset.example!=null?examples[b.dataset.example]:[saved[b.dataset.saved].from,saved[b.dataset.saved].to]
 setPlace('from',pair[0]);setPlace('to',pair[1]);plan()
}
function manage(){
 dialog('Saved trips',saved.map((s,i)=>`<div class="row">${esc(s.from.name)} → ${esc(s.to.name)}<button data-remove="${i}">Remove</button></div>`).join(''))
 $('dialogBody').querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{saved.splice(+el.dataset.remove,1);save('saved',saved);startCards();if(saved.length)manage();else $('dialog').close()})
}
function dialog(title,html){
 $('dialogTitle').textContent=title;$('dialogBody').innerHTML=html
 if(!$('dialog').open)$('dialog').showModal()
 $('dialog').scrollTop=0
}
$('close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{
 const r=$('dialog').getBoundingClientRect()
 if(e.target===$('dialog')&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))$('dialog').close()
}
function profile(){
 for(const k of ['buggy','walking'])$(k).setAttribute('aria-pressed',String(prefs[k]))
 $('summary').textContent=(prefs.escalators?'Escalators OK':'No escalators')+' · '+(prefs.strict?'Max ':'Warn over ')+prefs.maxSteps+' steps · '+prefs.spare+' min spare'
 $('chooseModes').querySelector('span').textContent=prefs.modes.length?prefs.modes.length+' selected':'All transport'
}
function changed(){
 save('preferences',{...prefs,noLifts:[]});profile()
 if(!$('results').hidden){
   if(data?.sources && Date.now()-data.checked<60000 && q.prefs.modes.join()===prefs.modes.join()){
     // Reuse recent departures when adjusting walking pace or the stair preference.
     const updated={...q,prefs:structuredClone(prefs),at:q.when==='now'?now():q.at,boardAt:Date.now(),liveFloor:now()-1}
     const revised=rank(net,data.sources,updated)
     if(revised.list.some(j=>j.seq.length)||!revised.pending.length){
       data={...data,...revised};q=updated;selected=-1;showResults();return
     }
   }
   plan()
 }else if($('go').disabled)plan()
}
for(const key of ['buggy','walking'])$(key).onclick=()=>{prefs[key]=!prefs[key];changed()}
const box=(key,name,sub='')=>`<label class="row"><span>${name}<small>${sub}</small></span><input type="checkbox" name="${key}" ${prefs[key]?'checked':''}></label>`
const num=(key,name,sub,min=0,max=99,step=1)=>`<label class="row"><span>${name}<small>${sub}</small></span><input type="number" inputmode="${step===1?'numeric':'decimal'}" name="${key}" min="${min}" max="${max}" step="${step}" value="${prefs[key]}" required></label>`
$('settings').onclick=()=>{
 dialog('Journey preferences',`<form id="prefs"><p class="muted">Saved in this browser. Both travel switches can be on together.</p>
 ${num('maxSteps','Steps per entry, change or exit','More steps add time and a warning.')}
 ${box('strict','Hide long staircases','Also hide uncounted flights and unconfirmed station access.')}
 ${box('escalators','Allow escalators','Lifts and ramps are preferred with a buggy.')}
 ${num('spare','Spare minutes at changes','After walking and station access.',0,20)}
 ${num('detour','Extra minutes for an easier route','Compare with the fastest suitable arrival.',0,60)}
 ${num('pace','Buggy pace · km/h','3.6 km/h is 1 min 40 sec per 100 m.',.5,7,.1)}
 ${num('kidPace','Child walking · km/h','2.4 km/h is 2 min 30 sec per 100 m.',.5,7,.1)}
 <details><summary>Walking limits and direction</summary>
 ${num('maxWalk','Longest walk or station access','Minutes per section. Zero means no limit.',0,180)}
 ${num('maxTransfer','Longest change','Minutes. Zero means no limit.',0,120)}
 ${num('maxUp','Steps up','Optional lower threshold than the main limit.')}
 ${num('maxDown','Steps down','Optional lower threshold than the main limit.')}</details>
 <p class="footnote">Station times include a stair allowance. Uncounted flights add 1–${prefs.buggy?'3':'2'} minutes each depending on the allowance already included. Missing data can still hide steps. <a target="_blank" rel="noopener" href="https://tfl.gov.uk/help-with-travel/accessible-and-step-free-travel/getting-around-with-your-buggy">TfL buggy advice</a></p>
 <button class="cta">Apply preferences</button><button type="button" id="reset">Reset to defaults</button></form>`)
 $('prefs').onsubmit=e=>{
   e.preventDefault()
   for(const el of e.target.elements)if(el.name)prefs[el.name]=el.type==='checkbox'?el.checked:el.valueAsNumber
   $('dialog').close();changed()
 }
 $('reset').onclick=()=>{prefs=structuredClone(defaults);$('dialog').close();changed()}
}
$('chooseModes').onclick=()=>{
 dialog('Travel by',`<form id="modeForm"><p class="muted">Walking links are always included. The available services depend on TfL’s timetables.</p>
 <button type="button" id="allModes">Select all</button> · <button type="button" id="none">Clear</button>
 ${Object.entries(modes).map(([k,v])=>`<label class="row">${v}<input type="checkbox" name="${k}" ${!prefs.modes.length||prefs.modes.includes(k)?'checked':''}></label>`).join('')}
 <button class="cta">Apply transport choices</button></form>`)
 const checks=[...$('modeForm').querySelectorAll('input')]
 $('allModes').onclick=()=>checks.forEach(c=>c.checked=true)
 $('none').onclick=()=>checks.forEach(c=>c.checked=false)
 $('modeForm').onsubmit=e=>{
   e.preventDefault()
   const active=checks.filter(c=>c.checked)
   if(!active.length){$('none').textContent='Choose at least one';return}
   prefs.modes=active.length===checks.length?[]:active.map(c=>c.name)
   $('dialog').close();changed()
 }
}

$('about').onclick=()=>{
 dialog('About Little Legs',`<p>London journeys for small feet and busy hands. We compare TfL alternatives and favour easier changes within your chosen time window.</p>
 <h3>How to read a route</h3><p>The time beside a route runs from leaving your starting point to reaching your destination. The comparison also accounts for waiting before departure, or spare time before an arrival deadline. We aim for your chosen connection margin, with at least four minutes when changing onto rail outside TfL, a coach or a boat if the margin is on.</p>
 <p>Leave now includes the first wait. Each boarding uses the next matching TfL live arrival you can reach, including at changes. The wait at a change includes your spare time. Live arrivals estimate boarding time. Where we can’t track the same vehicle to your stop, we estimate the ride from the journey planner. Scheduled means the board couldn’t confirm a suitable service. TfL update means the journey planner supplied a revised time. Refresh for new predictions.</p>
 <p>Outdoor walks use your chosen pace. We estimate station time from known corridors, escalators, stairs and lifts. A level cross-platform change gets one minute before your buffer. For incomplete or disrupted routes we fall back to TfL’s allowance where available. Lifts, bus space and connections are never guaranteed.</p>
 <p>For normal southbound entry at Camden Town and westbound Piccadilly exit at Holborn, we estimate station time separately from the street walk. These estimates assume no queue. Approximate step counts use the <a href="https://londondrum.com/transport/train-journey.php?from=camden-town&amp;to=holborn" target="_blank" rel="noopener">London Drum station guide</a> and <a href="https://www.openstreetmap.org/way/431299974" target="_blank" rel="noopener">OpenStreetMap</a>. Follow station signs and allow more time at busy periods.</p>
 <p>Use a lift where available. Take care on escalators and check the gap before boarding. Follow local signs and staff advice. <a href="https://tfl.gov.uk/help-with-travel/accessible-and-step-free-travel/getting-around-with-your-buggy" target="_blank" rel="noopener">TfL buggy advice</a></p>
 <h3>Data &amp; coverage</h3><p>Journey times, predictions where available, disruptions and station access come from <a href="https://tfl.gov.uk/plan-a-journey/" target="_blank" rel="noopener">TfL</a>. Scheduled trips use timetable information. Current lift reports cannot predict future outages. Platform and lift paths use TfL’s ${esc(ukDate(net?.date||''))} station data. Only some platforms have individual identifiers.</p>
 <p>Central London <a href="./steps.json">outdoor stairs</a> and London <a href="./venues.json">place suggestions</a>, including schools and nurseries, use extracts from © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> under ODbL, 31 Dec 2026. Place pins may mark the centre of a venue. Mapped steps may be incomplete or beside your path. The <a href="https://stepfreerail.com/stations/CoventGarden.shtml" target="_blank" rel="noopener">Covent Garden lift route</a> includes 19 steps. Counts inside most stations are unknown. This is not a certified step-free planner.</p>
 <p>Coaches, river services and cable car trips may require separate fares or booking. Check operator rules for folding a buggy.</p>
 <h3>Privacy &amp; offline use</h3><p>Search terms and journey points go to TfL. The map requests tiles from OpenStreetMap. Location is requested only when you choose it. Preferences, saved trips and offline directions stay in this browser. Save a route before losing signal and refresh when back online.</p>
 <p><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Report a map issue</a> · <a href="../">Tuncay Tekle</a></p>
 <button id="clearData" class="outline">Clear saved trips and preferences</button>`)
 $('clearData').onclick=()=>{
   if(!confirm('Remove saved trips, offline directions and preferences from this device?'))return
   for(const key of ['preferences','saved','offline'])save(key,null)
   location.reload()
 }
}
// Native datetime-local controls can force US dates and AM/PM even on en-GB pages.
for(const [id,size] of [['hour',24],['minute',60]]){
 for(let i=0;i<size;i++)$(id).add(new Option(String(i).padStart(2,'0')))
}
function setJourneyTime(at){
 $('date').value=dateAt(at)
 const [h,m]=clock(at).split(':')
 $('hour').value=h;$('minute').value=m
}
function clearDateError(){
 if($('date').hasAttribute('aria-invalid')){
   $('date').removeAttribute('aria-invalid')
   status()
 }
}
$('date').oninput=clearDateError
$('date').onchange=()=>{
 const iso=inputDate($('date').value)
 if(iso)$('date').value=ukDate(iso)
}
$('calendar').onclick=()=>{
 const today=stamp(now()).slice(0,10),selected=inputDate($('date').value)
 function show(month,direction){
   dialog('Choose date',calendar(month,selected,today))
   const grid=$('calendarGrid')
   grid.onclick=e=>{
     const b=e.target.closest('button')
     if(b?.dataset.month)show(b.dataset.month,b.dataset.month>month?'next':'prev')
     if(b?.dataset.date){clearDateError();$('date').value=ukDate(b.dataset.date);$('dialog').close()}
   }
   const selector=direction==='next'?'[data-month]:last-child':direction==='prev'?'[data-month]:first-child':'[aria-pressed=true]'
   const target=grid.querySelector(selector+':enabled')||grid.querySelector('.days button:enabled')
   target?.focus()
 }
 show((selected>today?selected:today).slice(0,7))
}
$('when').onchange=()=>{
 clearDateError()
 const dated=$('when').value!=='now'
 $('whenField').hidden=$('whenField').disabled=!dated
 if(dated&&!$('date').value)setJourneyTime(now()+($('when').value==='leave'?15:60))
}
$('pin').onclick=()=>map.draw(places,null,null,true)
$('showMap').onclick=()=>map.draw($('results').hidden?places:q,$('results').hidden?null:data?.list[Math.max(selected,0)],null,true)
function locate(done){
 if(!navigator.geolocation)return toast('Location is unavailable. Choose a pin on the map.')
 toast('Finding your location…')
 navigator.geolocation.getCurrentPosition(({coords:c})=>{
   if(c.latitude<51||c.latitude>52||c.longitude<-.95||c.longitude>.9)return toast('Choose a starting point in London.')
   $('toast').hidden=true;done(loc('My location',c.latitude,c.longitude))
 },()=>toast('Location unavailable. Choose a pin or enter a place.'),{timeout:9500,maximumAge:30000})
}
$('locate').onclick=()=>locate(p=>setPlace('from',p))
$('replan').onclick=()=>locate(p=>{resetTime();setPlace('from',p);plan()})
$('swap').onclick=swap
$('planner').onsubmit=e=>{e.preventDefault();plan()}
function status(msg='',error=false){
 $('status').className=error?'error':''
 $('status').textContent=msg
}
function top(){
 $('main').scrollTop=0
 window.scrollTo(0,0)
}
function edit(){
 job?.abort();clearInterval(alive);status();closeMatches();map.close()
 $('planner').hidden=$('go').hidden=$('start').hidden=$('intro').hidden=false
 $('profile').hidden=false
 $('results').hidden=$('trip').hidden=true
 $('go').disabled=false;offline=false;selected=-1
 map.draw(places);startCards();top()
}
$('home').onclick=()=>{edit();setPlace('from',null);setPlace('to',null);resetTime();prefs.noLifts=[]}
$('back').onclick=$('edit').onclick=edit
$('refresh').onclick=()=>{if(offline)resetTime();plan()}
function resetTime(){
 $('when').value='now';$('date').value='';$('when').onchange()
}
$('reverse').onclick=()=>{swap();resetTime();plan()}
function parsePlace(key){
 const name=$(key).value.trim()
 if(!name)return null
 if(places[key]?.name===name)return places[key]
 const exact=[...landmarks,...Object.entries(net.stations).map(([id,s])=>({id,name:s.name,coords:s.coords}))].find(v=>norm(v.name)===norm(name))
 if(exact)return exact
 const matched=venues.filter(v=>norm(v.name)===norm(name))
 if(matched.length===1)return matched[0]
 if(/^51\.\d+,\s*-?0?\.\d+$/.test(name))return {name,coords:name.split(',').map(Number)}
 return {name}
}
function disambiguate(d){
 const key=d.from.length?'from':'to'
 edit()
 $(key).focus();closeMatches()
 matches(key,d[key])
 status('Choose the matching '+(key==='from'?'start':'destination')+' and search again.')
}
async function plan(){
 closeMatches();job?.abort();clearInterval(alive);offline=false
 const controller=job=new AbortController(), signal=controller.signal
 await ready
 if(signal.aborted)return
 const from=parsePlace('from'),to=parsePlace('to')
 const arrive=$('when').value==='arrive',live=$('when').value==='now'
 if(!from||!to){edit();return status('Enter a starting point and destination.',true)}
 const iso=inputDate($('date').value)
 if(!live&&!iso){
   edit();$('date').setAttribute('aria-invalid','true');$('date').focus()
   return status('Enter a valid date in DD/MM/YYYY format.',true)
 }
 const at=live?now():minute(iso+'T'+$('hour').value+':'+$('minute').value)
 if(!Number.isFinite(at)||at<now()-1){edit();return status('Choose a valid London time in the future.',true)}
 if(!live)setJourneyTime(at)
 if((from.coords&&from.coords.join()===to.coords?.join())||(!from.coords&&from.name===to.name)){edit();return status('Choose two different places.',true)}
 places={from,to};map.draw(places);q={from,to,at,arrive,liveFloor:now()-1,prefs:structuredClone(prefs),via}
 q.when=$('when').value
 selected=-1;showAll=false
 $('go').disabled=true
 $('results').hidden=true;$('start').hidden=true
 $('status').className=''
 $('status').innerHTML='<span class="spin"></span><span id="loading">Finding London routes…</span> <button id="cancel">Cancel</button>'
 $('cancel').onclick=edit
 top()
 try{
   const result=await search(net,q,signal,(i,n,stage)=>{
     if($('loading'))$('loading').textContent=stage==='boards'?'Checking live boards and connections…':i<n?'Checking routes and step access…':'Checking nearby stations…'
   })
   if(signal.aborted)return
   if(result.disambiguation)return disambiguate(result.disambiguation)
   // Free-text lookups can succeed even when the local index has no entry.
   // Keep the place TfL actually resolved visible on the result and on edit.
   for(const key of ['from','to']){
     const p=q[key],end=key==='from'?result.legs?.[0]?.departurePoint:result.legs?.at(-1)?.arrivalPoint
     if(!p.coords&&point(end)&&end.commonName){
       p.coords=point(end)
       p.sub='TfL match · '+end.commonName
       showMatch(key,p)
     }
   }
   data=result
   status();showResults()
 }catch(e){
   if(signal.aborted)return
   edit();status(e.message||'Couldn’t plan this journey. Try a nearby station.',true)
 }finally{if(!signal.aborted)$('go').disabled=false}
}
function showResults(){
 $('planner').hidden=$('go').hidden=$('start').hidden=$('intro').hidden=true
 $('profile').hidden=offline
 $('results').hidden=$('trip').hidden=false
 $('origin').textContent=q.from.name+' · '+(q.arrive?'Arrive by ':'Leave ')+clock(q.at)
 $('dest').textContent=q.to.name
 $('other').innerHTML=links(q)
 render();top()
 if(!offline){
   clearInterval(alive)
   alive=setInterval(()=>{metadata();if(document.visibilityState==='visible'&&q.when==='now'&&Date.now()-data.checked>60000&&selected<0&&!$('dialog').open)plan()},15000)
 }
}
function metadata(){
 const age=Date.now()-data.checked
 const notices=[]
 if(offline)notices.push('Offline copy · Times may be out of date. Refresh before travelling.')
 else{
   if(age>60000||!navigator.onLine)notices.push('Times may be stale. Refresh for current options.')
   if(data.partial)notices.push('Some TfL searches were unavailable.')
   if(data.live&&q.boards?.size&&[...q.boards.values()].every(rows=>rows===null))notices.push('Live boards unavailable. Using TfL journey times.')
   if(net.partial)notices.push('Some station and step details are unavailable.')
   if(data.live&&!q.lifts)notices.push('Live lift status unavailable.')
   if(prefs.noLifts.length)notices.push('Avoiding lifts at '+prefs.noLifts.join(', ')+'.')
 }
 const date=dateAt(q.at)
 const resolved=[q.from,q.to].filter(p=>p.sub?.startsWith('TfL match')||p===q.to&&p.sub?.includes(' · ')&&!p.id).map(p=>'<div>✓ '+esc(p.sub)+'</div>').join('')
 $('meta').innerHTML=resolved+esc((date===dateAt(now())?'Today':date)+' · '+(offline?'Saved':data.live?'Boards checked':'Timetables checked')+' '+clock(Math.floor(data.checked/60000))+(data.nearTime&&q.lifts&&!offline?' · Lift reports checked':''))+
 notices.map(x=>'<div class="warning">'+esc(x)+'</div>').join('')+(prefs.noLifts.length&&!offline?'<button id="clearLifts">Restore lift options</button>':'')
 if($('clearLifts'))$('clearLifts').onclick=()=>{prefs.noLifts=[];plan()}
}
function render(){
 metadata()
 const options=data.list
 const fast=Math.min(...options.map(j=>j.elapsed))
 let html=options.slice(0,showAll?options.length:3).map((j,i)=>card(j,i,q,fast,selected===i,offline)).join('')
 if(!options.length){
   html=`<div class="panel"><h3>No confirmed route</h3><p>${data.pending.length?'TfL didn’t return a departure that fits your walking time and connection margin. Try leaving earlier or allowing less spare time.':data.excluded.length?'No returned journey meets your limits. Try different preferences.':'Try another time, a nearby station or a map pin. Check your transport choices.'}</p></div>`
 }
 if(options.length>3)html+=`<button id="more" data-action="more">${showAll?'Show fewer routes':'Show '+(options.length-3)+' more routes'}</button>`
 if(data.excluded.length)html+='<details><summary>Why some routes were hidden</summary>'+data.excluded.map(v=>'<p>'+esc(v)+'</p>').join('')+'</details>'
 if(data.pending.length&&options.length)html+='<small>Connections without a confirmed onward departure and enough spare time are omitted.</small>'
 $('routes').innerHTML=html
 map.draw(q,options[Math.max(selected,0)])
}
function adjustTime(x){
 dialog('Change at '+x.stationLabel,`<form id="adjust"><label class="row">Extra minutes on this change<input type="number" min="0" max="45" required value="${prefs.extra[x.key]||0}" id="extraTime"></label><p>Remembered on this device for this direction.</p><button class="cta">Update route</button></form>`)
 $('adjust').onsubmit=e=>{e.preventDefault();prefs.extra[x.key]=$('extraTime').valueAsNumber;$('dialog').close();changed()}
}
async function board(l){
 const id=boardId(l.departurePoint)
 dialog(stopName(l.departurePoint),'<p id="board">Checking current arrivals…</p>')
 try{
   const rows=(await arrivals(id)).filter(r=>onLine(r,l)&&fresh(r,Date.now())).sort((a,b)=>Date.parse(a.expectedArrival)-Date.parse(b.expectedArrival)).slice(0,18)
   if(!$('board'))return
   $('board').innerHTML='<strong>Live arrivals now · Both directions where available</strong><br><br>'+(rows.length?rows.map(r=>esc([clock(minute(r.expectedArrival)),r.lineName,r.towards||r.destinationName,r.platformName,Math.max(0,Math.round((Date.parse(r.expectedArrival)-Date.now())/60000))+' min'].filter(Boolean).join(' · '))).join('<br><br>'):'No live predictions available for this service.')
 }catch{if($('board'))$('board').textContent='No live predictions available.'}
}
$('routes').onclick=e=>{
 const b=e.target.closest('[data-action]');if(!b)return
 const {action}=b.dataset,i=+b.dataset.i,k=+b.dataset.k
 const route=data.list[i],x=route?.paths[k],leg=route?.seq[k]?.leg
 switch(action){
   case 'more':showAll=!showAll;if(!showAll&&selected>=3)selected=-1;render();break
   case 'expand':{
     const opening=selected!==i
     selected=opening?i:-1;render()
     const trigger=$('card-'+i).querySelector('.bottom')
     trigger.focus({preventScroll:true})
     if(opening)$('card-'+i).scrollIntoView({block:'start'})
     else trigger.scrollIntoView({block:'nearest'})
     break
   }
   case 'map':case 'walkmap':map.draw(q,route,action==='walkmap'?k:null,true);break
   case 'board':board(leg);break
   case 'lift':prefs.noLifts=[...new Set([...prefs.noLifts,x.stationLabel])];plan();break
   case 'extra':adjustTime(x);break
   case 'missed':case 'here':{
     const p=leg.departurePoint
     resetTime();setPlace('from',{name:stopName(p)+(p.stopLetter?' · Stop '+p.stopLetter:''),coords:point(p)})
     if(action==='missed'&&!offline&&q.when!=='now'&&route.seq[k].dep>=now()){
       $('when').value='leave';$('when').onchange();setJourneyTime(route.seq[k].dep+1)
     }
     plan();break
   }
   case 'offline':{
     // Copy itinerary data, not rendered HTML, and omit graph references.
     const copy=JSON.parse(JSON.stringify(route,(key,v)=>['station','from','to'].includes(key)?undefined:v))
     for(const [idx,r] of route.seq.entries())for(const name of ['from','to'])if(r[name])copy.seq[idx][name]={num:r[name].num,doors:r[name].doors}
     if(save('offline',{route:copy,checked:data.checked,q:{from:q.from,to:q.to,at:q.at,arrive:q.arrive,when:q.when}}))toast('Directions saved on this device. Reopen from the start screen.')
     break
   }
   case 'save':
     saved=[{from:q.from,to:q.to},...saved.filter(v=>v.from.name!==q.from.name||v.to.name!==q.to.name)].slice(0,20)
     if(save('saved',saved))toast('Trip saved on this device.')
 }
}
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&!$('results').hidden&&!offline){
   if(Date.now()-data.checked>60000&&q.when==='now'&&selected<0&&!$('dialog').open)plan()
   else metadata()
 }
})
profile();startCards()
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js'+new URL(import.meta.url).search,{scope:'./'}).catch(()=>toast('Offline mode unavailable in this browser.'))
