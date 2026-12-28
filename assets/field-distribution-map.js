(()=> {
'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rows=[],idx=-1,pos=null,map=null,markers=null,route=null;
function coords(raw){const s=String(raw||'');let m=s.match(/[?&](?:query|q)=(-?\d+(?:\.\d+)?)(?:%2C|,)(-?\d+(?:\.\d+)?)/i)||s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)||s.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);if(!m)return null;let a=+m[1],b=+m[2];return Math.abs(a)<=90&&Math.abs(b)<=180?{lat:a,lon:b}:null;}
function familyName(f){return f?.head||f?.n||('العائلة '+f?.c);}
function loadMap(){if(window.L)return Promise.resolve();if(window.__fdmLoad)return window.__fdmLoad;window.__fdmLoad=new Promise((ok,no)=>{let l=document.createElement('link');l.rel='stylesheet';l.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';document.head.appendChild(l);let s=document.createElement('script');s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';s.onload=ok;s.onerror=no;document.head.appendChild(s);});return window.__fdmLoad;}
function close(){if(map){map.remove();map=null;}$('fdmOverlay')?.remove();}
function phoneDigits(v){return String(v||'').replace(/[^\\d+]/g,'');}
function phoneLinks(v){
 let n=phoneDigits(v).replace(/^\\+/,'');
 if(n.startsWith('00'))n=n.slice(2);
 if(n.startsWith('0'))n='964'+n.slice(1);
 else if(n.startsWith('7'))n='964'+n;
 return n;
}
function showLocation(row){
 if(!row.coords||!map)return;
 map.setView([row.coords.lat,row.coords.lon],17);
 markers.eachLayer(layer=>{const ll=layer.getLatLng?.();if(ll&&Math.abs(ll.lat-row.coords.lat)<0.000001&&Math.abs(ll.lng-row.coords.lon)<0.000001)layer.openPopup();});
}
function nav(row){
 if(!row.coords)return;
 let c=row.coords,q=encodeURIComponent(c.lat+','+c.lon),label=encodeURIComponent(familyName(row.family));
 const url='https://www.google.com/maps/dir/?api=1&destination='+q+'&destination_place_id=';
 window.open(url,'_blank','noopener');
}
function stats(){let v=rows.filter(x=>x.visited).length,l=rows.filter(x=>x.coords).length;$('fdmStats').textContent=rows.length+' عائلة · '+l+' مواقع · '+v+' تمت زيارتها · '+(rows.length-v)+' متبقية';}
function render(){
 $('fdmList').innerHTML=rows.map((r,i)=>{
  const f=r.family||{},phone=phoneLinks(f.phone),address=f.address||'العنوان غير مسجل',landmark=f.landmark||'أقرب نقطة غير مسجلة';
  const status=r.visited?'تمت الزيارة':r.coords?'لم تتم الزيارة':'الموقع غير محدد';
  return '<article class="fdm-row"><div class="fdm-family-head"><b>'+esc(familyName(f))+'</b><span class="fdm-tag '+(r.visited?'done':r.coords?'pending':'missing')+'">'+status+'</span></div>'+
   '<div class="fdm-family-meta"><span>رمز '+esc(r.code)+'</span><span>'+esc(f.m||0)+' أفراد</span></div>'+
   '<div class="fdm-family-detail"><span>📍 العنوان</span><b>'+esc(address)+'</b></div>'+
   '<div class="fdm-family-detail"><span>🧭 أقرب نقطة</span><b>'+esc(landmark)+'</b></div>'+
   (f.phone?'<div class="fdm-family-detail"><span>☎ الهاتف</span><b dir="ltr">'+esc(f.phone)+'</b></div>':'')+
   '<div class="fdm-family-actions">'+
   (r.coords?'<button class="action" data-location="'+i+'">📍 الموقع</button><button class="action" data-nav="'+i+'">🧭 الملاحة</button>':'<span class="fdm-no-location">الموقع غير مثبت</span>')+
   (f.phone?'<a class="action" href="tel:'+esc(phone)+'">☎ اتصال</a><a class="action fdm-whatsapp" href="https://wa.me/'+esc(phone)+'" target="_blank" rel="noopener">واتساب</a>':'')+
   '<button class="action primary" data-visit="'+i+'">'+(r.visited?'إلغاء الزيارة':'✓ تمت الزيارة')+'</button></div></div></article>';
 }).join('');
 $('fdmList').querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>nav(rows[+b.dataset.nav]));
 $('fdmList').querySelectorAll('[data-location]').forEach(b=>b.onclick=()=>showLocation(rows[+b.dataset.location]));
 $('fdmList').querySelectorAll('[data-visit]').forEach(b=>b.onclick=()=>visit(+b.dataset.visit));
 stats();drawMarkers();
}
function drawMarkers(){if(!map||!markers)return;markers.clearLayers();rows.filter(r=>r.coords).forEach(r=>L.circleMarker([r.coords.lat,r.coords.lon],{radius:9,color:'#fff',weight:2,fillColor:r.visited?'#16a34a':'#dc2626',fillOpacity:1}).addTo(markers).bindPopup('<b>'+esc(familyName(r.family))+'</b><br>'+(r.visited?'تمت الزيارة':'لم تتم الزيارة')));}
async function visit(i){let r=rows[i],p=programs[idx],old=Array.isArray(p.fieldVisits)?p.fieldVisits.slice():[],key=String(r.code),has=old.some(v=>String(v.familyCode)===key);p.fieldVisits=has?old.filter(v=>String(v.familyCode)!==key):old.concat([{familyCode:+r.code,visitedAt:new Date().toISOString()}]);r.visited=!has;render();$('fdmStatus').textContent='جارٍ حفظ حالة الزيارة…';try{if(typeof persistProgramRecipientsToCloud!=='function'||!await persistProgramRecipientsToCloud(idx))throw Error('save');$('fdmStatus').textContent='تم حفظ حالة الزيارة سحابياً ✓';}catch(e){p.fieldVisits=old;r.visited=has;render();$('fdmStatus').textContent='تعذر الحفظ السحابي؛ لم نعتمد التغيير.';alert('تعذر حفظ الزيارة. تحقق من الاتصال وحاول مجدداً.');}}
function dist(a,b){let R=6371000,rad=x=>x*Math.PI/180,d1=rad(b.lat-a.lat),d2=rad(b.lon-a.lon),z=Math.sin(d1/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(d2/2)**2;return 2*R*Math.asin(Math.sqrt(z));}
function fmt(n){return n<1000?Math.round(n)+' م':(n/1000).toFixed(1)+' كم';}
async function rank(){
 let dest=rows.filter(r=>r.coords&&!r.visited);if(!dest.length){$('fdmStatus').textContent='لا توجد عوائل متبقية بمواقع محددة.';return;}
 $('fdmStatus').textContent='جارٍ حساب أقرب مسار بالسيارة…';
 try{
  if(dest.length>45)throw Error('limit');
  let pts=[pos].concat(dest.map(r=>r.coords)),cs=pts.map(p=>p.lon+','+p.lat).join(';');
  let res=await fetch('https://router.project-osrm.org/table/v1/driving/'+cs+'?annotations=distance,duration'),d=await res.json();if(d.code!=='Ok')throw Error('route');
  let remaining=dest.map((r,i)=>({r,node:i+1})),ordered=[],from=0;while(remaining.length){let best=0,bestTime=Infinity;remaining.forEach((x,i)=>{let t=d.durations[from]?.[x.node];if(t!=null&&t<bestTime){bestTime=t;best=i;}});let chosen=remaining.splice(best,1)[0],r=chosen.r;r.road=bestTime;r.distanceText=d.distances[from]?.[chosen.node]==null?'المسار غير متاح':fmt(d.distances[from][chosen.node])+' · '+Math.round(bestTime/60)+' دقيقة من النقطة السابقة';ordered.push(r);from=chosen.node;}dest=ordered;
  rows=rows.filter(r=>r.visited).concat(dest,rows.filter(r=>!r.coords));
  if(dest.length<25){let all=[pos].concat(dest.map(r=>r.coords)),s=all.map(p=>p.lon+','+p.lat).join(';'),rr=await fetch('https://router.project-osrm.org/route/v1/driving/'+s+'?overview=full&geometries=geojson&steps=false'),rd=await rr.json();if(rd.routes?.[0]){if(route)map.removeLayer(route);route=L.geoJSON(rd.routes[0].geometry,{style:{color:'#2563eb',weight:5}}).addTo(map);map.fitBounds(route.getBounds().pad(.1));}}
  $('fdmStatus').textContent='الأولوية مرتبة حسب زمن الطريق بالسيارة. الأوقات تقديرية.';
 }catch(e){dest.forEach(r=>{r.distanceText=fmt(dist(pos,r.coords))+' (مباشرة)';r.road=dist(pos,r.coords);});dest.sort((a,b)=>a.road-b.road);rows=rows.filter(r=>r.visited).concat(dest,rows.filter(r=>!r.coords));$('fdmStatus').textContent='تعذر حساب الطريق؛ الترتيب الحالي حسب المسافة المباشرة وليس الطريق.';}
 render();
}
function locate(){if(!navigator.geolocation){$('fdmStatus').textContent='المتصفح لا يدعم تحديد الموقع.';return;}$('fdmStatus').textContent='بانتظار إذن الموقع…';navigator.geolocation.getCurrentPosition(async p=>{pos={lat:p.coords.latitude,lon:p.coords.longitude};if(chosenPlace)await buildSmartRoute();else await rank();},e=>{$('fdmStatus').textContent=e.code===1?'تم رفض إذن الموقع. فعّل صلاحية الموقع.':'تعذر تحديد موقعك؛ تحقق من GPS وحاول مرة أخرى.';},{enableHighAccuracy:true,timeout:20000,maximumAge:0});}
async function openMap(){let detail=$('programDetailOverlay');if(!detail)return;idx=+detail.dataset.programIndex;let p=programs[idx];if(!p)return;let sel=normalizeProgramFamilies(p),vis=Array.isArray(p.fieldVisits)?p.fieldVisits:[];rows=sel.map(v=>{let f=families.find(z=>+z.c===+v.familyCode);return f?{code:+v.familyCode,family:f,coords:coords(f.map||f.googleMaps||f.maps),visited:vis.some(x=>+x.familyCode===+v.familyCode),distanceText:''}:null;}).filter(Boolean);
 let o=document.createElement('div');o.id='fdmOverlay';o.className='fdm-overlay';o.innerHTML='<section class="fdm-shell" dir="rtl"><button id="fdmClose" class="fdm-close-icon" type="button" title="إغلاق الخريطة" aria-label="إغلاق الخريطة">×</button><div class="fdm-search-panel"><div class="fdm-search-line"><input id="fdmAddressSearch" type="search" placeholder="ابحث عن منطقة أو شارع أو عنوان في البصرة…" autocomplete="off"><button class="fdm-icon-btn primary" id="fdmSearchBtn" type="button" title="بحث" aria-label="بحث">⌕</button><button class="fdm-icon-btn" id="fdmLocate" type="button" title="موقعي الحالي" aria-label="موقعي الحالي">📍</button><button class="fdm-icon-btn" id="fdmRefresh" type="button" title="تحديث أولوية العوائل" aria-label="تحديث أولوية العوائل">↻</button></div><div id="fdmSearchResults"></div><div id="fdmSelectedPlace"></div></div><div class="fdm-toolbar"><span id="fdmStatus">ابحث عن الشارع أو المنطقة التي تريد بدء التوزيع منها.</span></div><div id="fdmRouteChoices"></div><div id="fdmStats"></div><div class="fdm-layout"><div id="fdmMap"></div><aside><b>أولوية الزيارة</b><div id="fdmList"></div></aside></div><footer>🟢 تمت الزيارة　 🔴 لم تتم الزيارة　 🟡 موقع غير محدد</footer></section>';document.body.appendChild(o);$('fdmClose').onclick=close;$('fdmLocate').onclick=locate;$('fdmRefresh').onclick=()=>pos?rank():locate();$('fdmSearchBtn').onclick=searchAddress;$('fdmAddressSearch').addEventListener('keydown',e=>{if(e.key==='Enter')searchAddress();});$('fdmAddressSearch').addEventListener('input',()=>{clearTimeout(window.__fdmSearchTimer);window.__fdmSearchTimer=setTimeout(()=>{if($('fdmAddressSearch').value.trim().length>=3)searchAddress();},700);});o.onclick=e=>{if(e.target===o)close();};render();
 try{await loadMap();map=L.map('fdmMap').setView([30.5085,47.7804],11);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);markers=L.featureGroup().addTo(map);drawMarkers();let located=rows.filter(r=>r.coords);if(located.length)map.fitBounds(markers.getBounds().pad(.15));setTimeout(()=>map.invalidateSize(),200);}catch(e){$('fdmStatus').textContent='تعذر تحميل الخريطة. تحقق من الاتصال بالإنترنت.';}
}

let chosenPlace=null, chosenStreet=null, routeOptions=[], selectedRoute=0, routeExtraLayers=[], streetLayer=null;
function clearRouteLayers(){if(map&&routeExtraLayers.length)routeExtraLayers.forEach(x=>map.removeLayer(x));routeExtraLayers=[];}
async function searchAddress(){
 const input=$('fdmAddressSearch'),q=input?.value.trim();if(!q)return;
 $('fdmStatus').textContent='جارٍ البحث داخل محافظة البصرة…';$('fdmSearchResults').innerHTML='';
 const priority={lat:30.45,lon:48.02},bias=pos||priority;
 const timeoutFetch=async url=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{const res=await fetch(url,{signal:controller.signal,headers:{'Accept':'application/json'}});if(!res.ok)throw Error('HTTP '+res.status);return await res.json();}
  finally{clearTimeout(timer);}
 };
 const inBasra=x=>x.lat>=29.35&&x.lat<=31.25&&x.lon>=47.15&&x.lon<=48.65;
 const score=x=>Math.hypot((x.lat-priority.lat)*111,(x.lon-priority.lon)*96);
 let data=[],errors=[];
 try{
  const url='https://photon.komoot.io/api/?limit=20&lang=ar&lat='+bias.lat+'&lon='+bias.lon+'&q='+encodeURIComponent(q+', البصرة، العراق');
  const raw=await timeoutFetch(url);
  data=(raw.features||[]).map(feature=>{
   const p=feature.properties||{},xy=feature.geometry?.coordinates||[];
   const parts=[p.name,p.street,p.district,p.city,p.county,p.state,p.country].filter((v,i,a)=>v&&a.indexOf(v)===i);
   return {lat:+xy[1],lon:+xy[0],name:p.name||p.street||p.city||'موقع',display_name:parts.join('، '),osm_type:p.osm_type==='W'?'way':p.osm_type==='R'?'relation':p.osm_type,osm_id:p.osm_id,class:p.osm_key,type:p.osm_value};
  }).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&inBasra(x));
 }catch(e){errors.push('Photon: '+(e.name==='AbortError'?'انتهت مهلة الاتصال':e.message||'فشل الاتصال'));}
 if(!data.length){
  try{
   const params=new URLSearchParams({q:q+', محافظة البصرة، العراق',format:'jsonv2',addressdetails:'1',limit:'20','accept-language':'ar',countrycodes:'iq',viewbox:'47.15,31.25,48.65,29.35',bounded:'1'});
   const raw=await timeoutFetch('https://nominatim.openstreetmap.org/search?'+params.toString());
   data=(raw||[]).map(x=>{
    const a=x.address||{},parts=[x.name,a.road,a.neighbourhood,a.suburb,a.city||a.town||a.village,a.county,a.state,a.country].filter((v,i,z)=>v&&z.indexOf(v)===i);
    return {lat:+x.lat,lon:+x.lon,name:x.name||a.road||a.neighbourhood||a.suburb||'موقع',display_name:parts.join('، ')||x.display_name,osm_type:x.osm_type,osm_id:x.osm_id,class:x.class,type:x.type,boundingbox:x.boundingbox};
   }).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&inBasra(x));
  }catch(e){errors.push('Nominatim: '+(e.name==='AbortError'?'انتهت مهلة الاتصال':e.message||'فشل الاتصال'));}
 }
 data.sort((a,b)=>score(a)-score(b));
 if(!data.length){
  $('fdmStatus').textContent=errors.length===2?'تعذر الاتصال بخدمتي البحث الجغرافي. حاول مجدداً بعد قليل.':'لم نعثر على نتائج داخل محافظة البصرة. جرّب إضافة اسم القضاء أو الناحية.';
  return;
 }
 $('fdmSearchResults').innerHTML=data.slice(0,12).map((x,i)=>{
  const title=x.name||x.display_name.split('،')[0],sub=x.display_name;
  return '<button type="button" class="fdm-search-result" data-result="'+i+'"><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></button>';
 }).join('');
 $('fdmSearchResults').querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>selectAddress(data[+b.dataset.result]));
 $('fdmStatus').textContent='نتائج ضمن محافظة البصرة، مع تقديم الأقرب إلى أبي الخصيب. اختر الموقع الصحيح.';
}
async function selectAddress(item){
 chosenPlace={lat:+item.lat,lon:+item.lon,name:item.name||item.display_name.split(',')[0],display:item.display_name,osmType:item.osm_type,osmId:item.osm_id,className:item.class,type:item.type,bbox:item.boundingbox};
 $('fdmSelectedPlace').innerHTML='<b>نقطة الانطلاق المختارة:</b> '+esc(chosenPlace.name)+'<small>'+esc(chosenPlace.display)+'</small><button class="action primary" id="fdmBuildRoute">ارسم مسار الوصول والشارع</button>';
 $('fdmSearchResults').innerHTML='';
 $('fdmBuildRoute').onclick=buildSmartRoute;
 if(map){L.marker([chosenPlace.lat,chosenPlace.lon]).addTo(markers).bindPopup('<b>'+esc(chosenPlace.name)+'</b><br>نقطة الانطلاق المختارة').openPopup();map.setView([chosenPlace.lat,chosenPlace.lon],15);}
 $('fdmStatus').textContent='تم اختيار الموقع. حدّد موقعك الحالي لرسم مسار الوصول.';
 if(!pos)locate();
}
async function getStreetGeometry(place){
 if(!place||place.osmType!=='way'||!place.osmId)return null;
 try{
  const query='[out:json][timeout:15];way('+place.osmId+');out geom;';
  const res=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query));
  if(!res.ok)throw Error('overpass');
  const data=await res.json(),way=data.elements?.[0];
  if(!way?.geometry||way.geometry.length<2)return null;
  return way.geometry.map(p=>({lat:p.lat,lon:p.lon}));
 }catch(e){return null;}
}
function showRouteChoices(routes){
 routeOptions=routes||[];selectedRoute=0;
 const el=$('fdmRouteChoices');if(!el)return;
 if(!routeOptions.length){el.innerHTML='';return;}
 el.innerHTML='<div class="fdm-route-title">مسارات الوصول البديلة</div>'+routeOptions.map((r,i)=>'<button type="button" class="fdm-route-choice '+(i===0?'active':'')+'" data-route="'+i+'"><b>'+(i===0?'المسار الأساسي':'مسار بديل '+i)+'</b><small>'+fmt(r.distance)+' · '+Math.round(r.duration/60)+' دقيقة</small></button>').join('');
 el.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>chooseRoute(+b.dataset.route));
}
function chooseRoute(i){
 selectedRoute=i;clearRouteLayers();
 routeOptions.forEach((r,n)=>{
  const line=L.geoJSON(r.geometry,{style:{color:n===i?'#2563eb':'#94a3b8',weight:n===i?7:4,opacity:n===i?.95:.65,dashArray:n===i?null:'7 7'}}).addTo(map);
  routeExtraLayers.push(line);
 });
 $('fdmRouteChoices')?.querySelectorAll('[data-route]').forEach(b=>b.classList.toggle('active',+b.dataset.route===i));
 if(routeOptions[i])map.fitBounds(L.geoJSON(routeOptions[i].geometry).getBounds().pad(.12));
}
async function buildSmartRoute(){
 if(!chosenPlace)return;
 if(streetLayer&&map){map.removeLayer(streetLayer);streetLayer=null;}
 if(!pos){$('fdmStatus').textContent='حدد موقعك الحالي أولاً.';locate();return;}
 $('fdmStatus').textContent='جارٍ استخراج امتداد الشارع وحساب المسارات…';
 clearRouteLayers();
 chosenStreet=await getStreetGeometry(chosenPlace);
 let target=chosenPlace;
 if(chosenStreet?.length){
  const first=chosenStreet[0],last=chosenStreet[chosenStreet.length-1];
  target=dist(pos,first)<dist(pos,last)?first:last;
  streetLayer=L.polyline(chosenStreet.map(p=>[p.lat,p.lon]),{color:'#f59e0b',weight:7,opacity:.9}).addTo(map);
  L.circleMarker([target.lat,target.lon],{radius:8,color:'#fff',weight:2,fillColor:'#f59e0b',fillOpacity:1}).addTo(map).bindPopup('بداية امتداد الشارع المختار');
  L.circleMarker([chosenStreet[chosenStreet.length-1].lat,chosenStreet[chosenStreet.length-1].lon],{radius:7,color:'#fff',weight:2,fillColor:'#7c3aed',fillOpacity:1}).addTo(map).bindPopup('نهاية الشارع');
 }
 try{
  const url='https://router.project-osrm.org/route/v1/driving/'+pos.lon+','+pos.lat+';'+target.lon+','+target.lat+'?alternatives=3&overview=full&geometries=geojson&steps=true';
  const res=await fetch(url);if(!res.ok)throw Error('routing');
  const data=await res.json();if(data.code!=='Ok'||!data.routes?.length)throw Error('no routes');
  routeOptions=data.routes||[];
  chooseRoute(0);
  $('fdmRouteChoices').innerHTML='';
  $('fdmStatus').textContent='تم رسم مسار الوصول إلى المنطقة المختارة على الخريطة.';
  if(chosenStreet?.length){
   const wayCoords=chosenStreet.map(p=>[p.lat,p.lon]);
   const fit=L.featureGroup([L.polyline(wayCoords),...routeExtraLayers]);map.fitBounds(fit.getBounds().pad(.12));
  }
 }catch(e){$('fdmStatus').textContent='تعذر حساب مسار القيادة. بقي امتداد الشارع ظاهراً إن توفر، ويمكن فتح الملاحة الخارجية.';}
}

function inject(){let d=$('programDetailOverlay'),bar=$('programShareCount')?.parentElement;if(!d||!bar||$('fdmOpenButton'))return;let b=document.createElement('button');b.id='fdmOpenButton';b.type='button';b.className='action primary';b.textContent='🗺️ الخريطة الميدانية';b.onclick=openMap;bar.appendChild(b);}
function start(){new MutationObserver(inject).observe(document.body,{childList:true,subtree:true});inject();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();