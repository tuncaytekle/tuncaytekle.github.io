import {point,geometry,mode} from './access.js'
import {color,icon} from './ui.js'

export function createMap(onSelect){
 const $=id=>document.getElementById(id)
 let map,route,pins,choice
 const mobile=()=>matchMedia('(max-width:800px)').matches
 function close(){
   document.body.classList.remove('map-open')
   $('main').inert=false
   $('pick').hidden=true
   if(choice)choice.remove()
 }
 $('hideMap').onclick=close
 $('cancelPin').onclick=()=>{choice?.remove();$('pick').hidden=true}
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close()})
 function marker(coords,title,type=''){
   return L.marker(coords,{title,icon:L.divIcon({className:'',html:`<div class="dot ${type==='B'?'b':''}"><span>${type||'+'}</span></div>`,iconSize:[30,30],iconAnchor:[15,34]})})
 }
 function setup(){
   if(map)return
   if(!window.L){$('mapTitle').textContent='Map unavailable. Use the search fields instead.';return}
   map=L.map('map',{zoomControl:false,attributionControl:true}).setView([51.508,-.125],13)
   L.control.zoom({position:'bottomright'}).addTo(map)
   map.attributionControl.setPrefix(false)
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>',maxZoom:19}).addTo(map)
   route=L.layerGroup().addTo(map)
   pins=L.layerGroup().addTo(map)
   map.on('click',e=>{
     const {lat,lng}=e.latlng
     if(lat<51||lat>52||lng<-.95||lng>.9){$('mapTitle').textContent='Choose a point in Greater London.';return}
     const coords=[+lat.toFixed(6),+lng.toFixed(6)]
     choice?.remove()
     choice=marker(coords,'Selected pin').addTo(map)
     $('picked').textContent=coords.map(x=>x.toFixed(4)).join(', ')
     $('pick').hidden=false
     for(const key of ['From','To'])$('pick'+key).onclick=()=>{close();onSelect(key.toLowerCase(),{name:'Pin · '+$('picked').textContent,coords})}
   })
 }
 function show(){
   if(mobile()){
     document.body.classList.add('map-open')
     $('main').inert=true
     $('hideMap').focus()
   }
   setup()
   map?.invalidateSize()
 }
 function draw(q,j,k,open=false){
   if(open)show()
   if(!map && mobile())return
   setup()
   if(!map)return
   route.clearLayers();pins.clearLayers();choice?.remove();$('pick').hidden=true
   const bounds=[]
   function add(l,walk){
     const line=geometry(l)
     const c=line.length?line:[point(l.departurePoint),point(l.arrivalPoint)].filter(Boolean)
     if(c.length<2)return
     const paint={weight:walk?4:5,color:walk?'#124e40':color(l),dashArray:walk?'3 8':line.length?null:'7 7',opacity:.96}
     L.polyline(c,{...paint,weight:paint.weight+3,color:'white',opacity:.8}).addTo(route)
     L.polyline(c,paint).addTo(route);bounds.push(...c)
     if(!walk)for(const p of [c[0],c.at(-1)])L.circleMarker(p,{weight:3,color:color(l),radius:5,fillColor:'white',fillOpacity:1}).addTo(pins)
   }
   if(j){
     j.seq.forEach(r=>add(r.leg,false))
     j.paths.forEach(x=>x.legs.forEach(l=>add(l,true)))
   }
   for(const [key,type] of [['from','A'],['to','B']]){
     const p=q?.[key]
     const coords=p?.coords || (j?point(key==='from'?(j.paths[0].legs[0]||j.seq[0]?.leg)?.departurePoint:(j.paths.at(-1).legs.at(-1)||j.seq.at(-1)?.leg)?.arrivalPoint):null)
     if(coords){bounds.push(coords);marker(coords,p.name,type).addTo(pins)}
   }
   const focus=j?.paths[k]?.legs.flatMap(l=>[point(l.departurePoint),point(l.arrivalPoint)]).filter(Boolean)
   if(bounds.length)map.fitBounds(focus?.length?focus:bounds,{animate:false,paddingTopLeft:[44,92],paddingBottomRight:[44,92],maxZoom:focus?.length?17:15})
   else map.setView([51.509,-.124],13)
   $('mapTitle').innerHTML=icon('pin')+'<span>'+(focus?.length?'Walking section · Follow local signs':j?'Route overview · Dotted lines show walks or approximate links':'Tap the map to choose a place')+'</span>'
 }
 if(!mobile())setup()
 window.addEventListener('resize',()=>{if(!mobile()){close();setup()}map?.invalidateSize()})
 return {draw,show,close}
}
