(()=> {
'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rows=[],idx=-1,pos=null,map=null,markers=null,route=null,startPoint=null,selectedFamilyCode=null,addressFilterTerm='',filteredRows=null,searchCenter=null,radiusLayer=null,searchRadiusKm=5,trackingWatchId=null,lastRouteOrigin=null;
function normalizeCoordinateText(value){return String(value??'').replace(/[٠-٩]/g,ch=>String(ch.charCodeAt(0)-1632)).replace(/[۰-۹]/g,ch=>String(ch.charCodeAt(0)-1776)).replace(/٫/g,'.').replace(/[،٬]/g,',');}
function coords(raw){let s=normalizeCoordinateText(String(raw||'').replace(/&amp;/gi,'&').replace(/&#x2C;|&#44;/gi,','));try{s=decodeURIComponent(s.replace(/\+/g,'%20'));}catch(e){}const patterns=[/[?&](?:query|q|ll|center|destination|daddr|saddr)=(-?\d+(?:\.\d+)?)(?:%2C|,|%252C|%25252C)(-?\d+(?:\.\d+)?)/i,/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/];for(const re of patterns){const m=s.match(re);if(m){const a=+m[1],b=+m[2];if(Math.abs(a)<=90&&Math.abs(b)<=180)return {lat:a,lon:b};}}return null;}
function mapLinkCandidates(f){return [f?.map,f?.googleMaps,f?.maps,f?.location,f?.coordinates,f?.gps].map(v=>String(v||'').trim()).filter((v,i,a)=>v&&a.indexOf(v)===i);}
async function resolveMapCoords(raw){
 const value=String(raw??'').trim(),direct=coords(value);
 if(direct)return direct;
 const inBasra=p=>p&&p.lat>=29.35&&p.lat<=31.25&&p.lon>=47.15&&p.lon<=48.65;
 const googleUrl=/^https?:\\/\\/(?:maps\\.app\\.goo\\.gl|goo\\.gl\\/maps|(?:www\\.)?google\\.[^/]+\\/maps|maps\\.google\\.[^/]+\\/)/i.test(value);
 if(googleUrl){
  const targets=[value.replace(/^http:/i,'https:'),value.replace(/^https:/i,'http:')];
  for(const target of targets){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
   try{
    const response=await fetch('https://r.jina.ai/'+target,{signal:controller.signal,headers:{Accept:'text/plain'}});
    if(!response.ok)continue;
    const body=(await response.text()).replace(/&amp;/gi,'&');
    const found=coords(body);if(found&&inBasra(found))return found;
    const candidates=body.match(/https?:\\/\\/[^\\s"'<>]+/gi)||[];
    for(const link of candidates){
     const c=coords(link);if(c&&inBasra(c))return c;
    }
    const expanded=body.match(/(?:https?:\\/\\/)?(?:maps\\.app\\.goo\\.gl|goo\\.gl\\/maps)[^\\s"'<>]*/gi)||[];
    for(const link of expanded){
     const c=coords(link);if(c&&inBasra(c))return c;
    }
   }catch(e){}finally{clearTimeout(timer);}
  }
  return null;
 }
 // Resolve Google Plus Codes only when the text contains a recognizable code;
 // geocoding a general street/address would risk placing a family at an imprecise centroid.
 const plusCode=value.match(/(?:^|[^A-Z0-9])([23456789CFGHJMPQRVWX]{4,8}\\+[23456789CFGHJMPQRVWX]{2,3})(?:[^A-Z0-9]|$)/i);
 if(!plusCode)return null;
 const query=value+', أبو الخصيب، البصرة، العراق';
 try{
  const url='https://photon.komoot.io/api/?limit=8&lang=ar&q='+encodeURIComponent(query);
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
  if(response.ok){
   const data=await response.json(),items=(data.features||[]).map(x=>({lat:+x.geometry?.coordinates?.[1],lon:+x.geometry?.coordinates?.[0]})).filter(inBasra);
   if(items.length)return items[0];
  }
 }catch(e){}
 try{
  const params=new URLSearchParams({q:query,format:'jsonv2',limit:'5',countrycodes:'iq','accept-language':'ar'});
  const response=await fetch('https://nominatim.openstreetmap.org/search?'+params.toString(),{signal:AbortSignal.timeout(12000)});
  if(response.ok){
   const data=await response.json(),items=(data||[]).map(x=>({lat:+x.lat,lon:+x.lon})).filter(inBasra);
   if(items.length)return items[0];
  }
 }catch(e){}
 return null;
}
function familyName(f){return f?.head||f?.n||('العائلة '+f?.c);}
function loadMap(){if(window.L)return Promise.resolve();if(window.__fdmLoad)return window.__fdmLoad;window.__fdmLoad=new Promise((ok,no)=>{let l=document.createElement('link');l.rel='stylesheet';l.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';document.head.appendChild(l);let s=document.createElement('script');s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';s.onload=ok;s.onerror=no;document.head.appendChild(s);});return window.__fdmLoad;}
function close(){if(trackingWatchId!==null&&navigator.geolocation){navigator.geolocation.clearWatch(trackingWatchId);trackingWatchId=null;}if(map){map.remove();map=null;}$('fdmOverlay')?.remove();}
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
 const destination=encodeURIComponent(row.coords.lat+','+row.coords.lon);
 const origin=startPoint?'&origin='+encodeURIComponent(startPoint.lat+','+startPoint.lon):'';
 window.open('https://www.google.com/maps/dir/?api=1'+origin+'&destination='+destination+'&travelmode=driving','_blank','noopener');
}
function normAddress(v){return String(v||'').toLowerCase().replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[ـ]/g,'').replace(/[،,]/g,' ').replace(/\s+/g,' ').trim();}
function mapRows(){return filteredRows||rows;}
function visibleRows(){const base=mapRows();if(selectedFamilyCode!==null)return base.filter(r=>String(r.code)===String(selectedFamilyCode));return base;}
function clearAreaSearch(){selectedFamilyCode=null;addressFilterTerm='';filteredRows=null;searchCenter=null;startPoint=null;if(radiusLayer&&map){map.removeLayer(radiusLayer);radiusLayer=null;}if(route&&map){map.removeLayer(route);route=null;}if($('fdmAddressSearch'))$('fdmAddressSearch').value='';$('fdmSearchResults').innerHTML='';$('fdmSelectedPlace').innerHTML='';$('fdmStatus').textContent='';render();if(map){const located=rows.filter(r=>r.coords);if(located.length)map.fitBounds(L.featureGroup(located.map(r=>L.marker([r.coords.lat,r.coords.lon]))).getBounds().pad(.15));}}
function stats(){
 const scope=mapRows(),visited=scope.filter(x=>x.visited).length,unvisited=scope.length-visited,missing=scope.filter(x=>!x.coords).length;
 $('fdmStats').textContent=scope.length+' عائلة · '+visited+' مستلم · '+unvisited+' غير مستلم · '+missing+' تحتاج تحديث موقع';
 const el=$('fdmMapSummary');if(el)el.innerHTML='<b>'+scope.length+' عائلة</b><span class="fdm-stat-received">مستلم: '+visited+'</span><span class="fdm-stat-pending">غير مستلم: '+unvisited+'</span><span class="fdm-stat-missing">تحتاج تحديث موقع: '+missing+'</span>';const legend=$('fdmMapLegendMissing');if(legend)legend.textContent='⚪ تحتاج تحديث موقع: '+missing;
}
function render(){
 const displayRows=visibleRows();
 $('fdmList').innerHTML=(filteredRows?'<div class="fdm-filter-banner"><span>نطاق البحث: '+displayRows.length+' عائلة / '+displayRows.filter(r=>!r.visited).length+' غير مستلم / '+displayRows.filter(r=>!r.coords).length+' بدون موقع</span><label for="fdmRadiusInput">نصف القطر <input id="fdmRadiusInput" type="number" min="1" max="50" step="1" value="'+searchRadiusKm+'"> كم</label></div>':'')+displayRows.map(r=>{const i=rows.indexOf(r);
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
 }).join('') || '<div class="fdm-empty-filter">لم يتم العثور على العائلة المحددة.</div>';
 $('fdmRadiusInput')?.addEventListener('change',e=>{const n=Math.max(1,Math.min(50,Number(e.target.value)||5));searchRadiusKm=n;e.target.value=String(n);applyRadiusFilter();});
 $('fdmList').querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>nav(rows[+b.dataset.nav]));
 $('fdmList').querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>routeToFamily(rows[+b.dataset.route]));
 $('fdmList').querySelectorAll('[data-location]').forEach(b=>b.onclick=()=>showLocation(rows[+b.dataset.location]));
 $('fdmList').querySelectorAll('[data-visit]').forEach(b=>b.onclick=()=>visit(+b.dataset.visit));
 stats();drawMarkers();drawNearestPendingRoute();
}
function selectFamilyFromMarker(row){
 const code=String(row.code);
 selectedFamilyCode=selectedFamilyCode===code?null:code;
 render();
 if(selectedFamilyCode===null){
  $('fdmStatus').textContent='تم إلغاء اختيار العائلة؛ عادت قائمة العوائل كاملة.';
  return;
 }
 const target=rows.find(r=>String(r.code)===code);
 $('fdmStatus').textContent='تم اختيار عائلة '+familyName(target.family)+'؛ تفاصيلها معروضة أسفل الخريطة. انقر على علامتها مرة ثانية لإلغاء الاختيار.';
 const card=$('fdmList')?.querySelector('.fdm-row');
 card?.scrollIntoView({behavior:'smooth',block:'nearest'});
}
let nearestRouteLayer=null,nearestRouteTarget=null;
async function drawNearestPendingRoute(){
 if(!map)return;
 const origin=startPoint||pos;
 if(!origin){if(nearestRouteLayer){map.removeLayer(nearestRouteLayer);nearestRouteLayer=null;}nearestRouteTarget=null;return;}
 const candidates=mapRows().filter(r=>r.coords&&!r.visited);
 if(!candidates.length){if(nearestRouteLayer){map.removeLayer(nearestRouteLayer);nearestRouteLayer=null;}nearestRouteTarget=null;return;}
 const nearest=candidates.reduce((best,r)=>!best||dist(origin,r.coords)<dist(origin,best.coords)?r:best,null);
 if(nearestRouteTarget===String(nearest.code)&&nearestRouteLayer&&lastRouteOrigin&&dist(origin,lastRouteOrigin)<40)return;
 nearestRouteTarget=String(nearest.code);lastRouteOrigin={lat:origin.lat,lon:origin.lon};
 try{
  const u='https://router.project-osrm.org/route/v1/driving/'+origin.lon+','+origin.lat+';'+nearest.coords.lon+','+nearest.coords.lat+'?overview=full&geometries=geojson&steps=false';
  const res=await fetch(u);if(!res.ok)throw Error('route');
  const d=await res.json();if(d.code!=='Ok'||!d.routes?.[0])throw Error('route');
  if(nearestRouteLayer&&map)map.removeLayer(nearestRouteLayer);
  nearestRouteLayer=L.geoJSON(d.routes[0].geometry,{style:{color:'#dc2626',weight:6,opacity:.95,dashArray:'10 6'}}).addTo(map);
  if(trackingWatchId!==null){map.fitBounds(nearestRouteLayer.getBounds().pad(.12),{maxZoom:17,animate:true});setTimeout(()=>map.invalidateSize(),180);}
  nearestRouteLayer.bindPopup('أقرب عائلة غير مستلمة: '+esc(familyName(nearest.family))+' · '+fmt(d.routes[0].distance));
  $('fdmStatus').textContent='مسار أقرب عائلة غير مستلمة: '+familyName(nearest.family)+' · '+fmt(d.routes[0].distance)+' · '+Math.max(1,Math.round(d.routes[0].duration/60))+' دقيقة تقريباً.';
 }catch(e){nearestRouteTarget=null;$('fdmStatus').textContent='تعذر رسم مسار أقرب عائلة حالياً؛ بقيت مواقع العوائل ظاهرة.';}
}
function drawMarkers(){
 if(!map||!markers)return;
 markers.clearLayers();
 mapRows().filter(r=>r.coords).forEach(r=>{
  const selected=selectedFamilyCode!==null&&String(r.code)===String(selectedFamilyCode);
  const marker=L.circleMarker([r.coords.lat,r.coords.lon],{radius:selected?13:9,color:selected?'#facc15':'#fff',weight:selected?4:2,fillColor:r.visited?'#16a34a':'#dc2626',fillOpacity:1}).addTo(markers);
  marker.bindPopup('<b>'+esc(familyName(r.family))+'</b><br>'+(r.visited?'تمت الزيارة':'لم تتم الزيارة'));
  marker.on('click',()=>selectFamilyFromMarker(r));
 });
}
async function visit(i){let r=rows[i],p=programs[idx],old=Array.isArray(p.fieldVisits)?p.fieldVisits.slice():[],key=String(r.code),has=old.some(v=>String(v.familyCode)===key);p.fieldVisits=has?old.filter(v=>String(v.familyCode)!==key):old.concat([{familyCode:+r.code,visitedAt:new Date().toISOString()}]);r.visited=!has;nearestRouteTarget=null;render();drawNearestPendingRoute();$('fdmStatus').textContent='جارٍ حفظ حالة الزيارة…';try{if(typeof persistProgramRecipientsToCloud!=='function'||!await persistProgramRecipientsToCloud(idx))throw Error('save');$('fdmStatus').textContent='تم حفظ حالة الزيارة سحابياً ✓';}catch(e){p.fieldVisits=old;r.visited=has;nearestRouteTarget=null;render();drawNearestPendingRoute();$('fdmStatus').textContent='تعذر الحفظ السحابي؛ لم نعتمد التغيير.';alert('تعذر حفظ الزيارة. تحقق من الاتصال وحاول مجدداً.');}}
function dist(a,b){let R=6371000,rad=x=>x*Math.PI/180,d1=rad(b.lat-a.lat),d2=rad(b.lon-a.lon),z=Math.sin(d1/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(d2/2)**2;return 2*R*Math.asin(Math.sqrt(z));}
function fmt(n){return n<1000?Math.round(n)+' م':(n/1000).toFixed(1)+' كم';}
async function rank(){
 if(!startPoint){$('fdmStatus').textContent='اختر نقطة الانطلاق من البحث أولاً؛ لن نعتمد موقعك الحالي لترتيب العوائل.';return;}
 let dest=rows.filter(r=>r.coords&&!r.visited);
 if(!dest.length){$('fdmStatus').textContent='لا توجد عوائل متبقية بمواقع محددة.';return;}
 $('fdmStatus').textContent='جارٍ حساب مسافة كل عائلة من نقطة الانطلاق…';
 try{
  for(let i=0;i<dest.length;i+=60){
   const chunk=dest.slice(i,i+60),cs=[startPoint.lon+','+startPoint.lat,...chunk.map(r=>r.coords.lon+','+r.coords.lat)].join(';');
   const url='https://router.project-osrm.org/table/v1/driving/'+cs+'?sources=0&destinations='+chunk.map((_,j)=>j+1).join(';')+'&annotations=distance,duration';
   const res=await fetch(url);if(!res.ok)throw Error('table');const d=await res.json();if(d.code!=='Ok')throw Error('table');
   chunk.forEach((r,j)=>{const meters=d.distances?.[0]?.[j],seconds=d.durations?.[0]?.[j];r.originDistance=Number.isFinite(meters)?meters:null;r.originDuration=Number.isFinite(seconds)?seconds:null;r.distanceText=Number.isFinite(meters)?fmt(meters)+' · '+Math.max(1,Math.round(seconds/60))+' دقيقة من نقطة الانطلاق':'المسار غير متاح';});
  }
  dest.sort((x,y)=>(x.originDistance??Infinity)-(y.originDistance??Infinity));
  rows=rows.filter(r=>r.visited).concat(dest,rows.filter(r=>!r.coords));
  const first=dest.find(r=>Number.isFinite(r.originDistance));
  if(first){const u='https://router.project-osrm.org/route/v1/driving/'+startPoint.lon+','+startPoint.lat+';'+first.coords.lon+','+first.coords.lat+'?overview=full&geometries=geojson&steps=false';const rr=await fetch(u),rd=await rr.json();if(rd.routes?.[0]){if(route&&map)map.removeLayer(route);route=L.geoJSON(rd.routes[0].geometry,{style:{color:'#2563eb',weight:6,opacity:.9}}).addTo(map);map.fitBounds(route.getBounds().pad(.14));}}
  $('fdmStatus').textContent='تم ترتيب العوائل حسب مسافة الطريق من نقطة الانطلاق المختارة، وليس موقعك الحالي.';
 }catch(e){
  dest.forEach(r=>{r.originDistance=dist(startPoint,r.coords);r.originDuration=null;r.distanceText=fmt(r.originDistance)+' (مسافة مباشرة)';});
  dest.sort((x,y)=>x.originDistance-y.originDistance);rows=rows.filter(r=>r.visited).concat(dest,rows.filter(r=>!r.coords));
  $('fdmStatus').textContent='تعذر حساب مسافة الطريق لبعض العوائل؛ عُرضت المسافة المباشرة من نقطة الانطلاق بوضوح.';
 }
 render();
}
async function routeToFamily(row){
 if(!startPoint||!row?.coords){$('fdmStatus').textContent='اختر نقطة الانطلاق أولاً وتأكد من وجود موقع العائلة.';return;}
 $('fdmStatus').textContent='جارٍ رسم المسار من نقطة الانطلاق إلى '+familyName(row.family)+'…';
 try{const u='https://router.project-osrm.org/route/v1/driving/'+startPoint.lon+','+startPoint.lat+';'+row.coords.lon+','+row.coords.lat+'?overview=full&geometries=geojson&steps=false';const res=await fetch(u);if(!res.ok)throw Error('route');const d=await res.json();if(d.code!=='Ok'||!d.routes?.[0])throw Error('route');if(route&&map)map.removeLayer(route);route=L.geoJSON(d.routes[0].geometry,{style:{color:'#2563eb',weight:6,opacity:.92}}).addTo(map);map.fitBounds(route.getBounds().pad(.14));$('fdmStatus').textContent='المسافة من نقطة الانطلاق: '+fmt(d.routes[0].distance)+' · '+Math.max(1,Math.round(d.routes[0].duration/60))+' دقيقة تقريباً.';}catch(e){$('fdmStatus').textContent='تعذر رسم المسار حالياً. يمكنك استخدام زر الملاحة الخارجية.';}
}
function focusTrackingArea(){
 if(!map)return;
 const targets=[pos,...mapRows().filter(r=>r.coords&&!r.visited).slice(0,1).map(r=>r.coords)].filter(Boolean);
 if(searchCenter)targets.push(searchCenter);
 if(targets.length>1){const bounds=L.latLngBounds(targets.map(p=>[p.lat,p.lon]));if(radiusLayer&&searchCenter)bounds.extend(radiusLayer.getBounds());map.fitBounds(bounds.pad(.24),{maxZoom:16,animate:true});}
 else if(targets.length===1)map.setView([targets[0].lat,targets[0].lon],16,{animate:true});
 setTimeout(()=>map.invalidateSize(),180);
}
let trackingFirstFix=true;
function updateTrackedPosition(p){
 pos={lat:p.coords.latitude,lon:p.coords.longitude};startPoint={...pos};
 if(window.__fdmUserMarker&&map)map.removeLayer(window.__fdmUserMarker);
 if(map){window.__fdmUserMarker=L.circleMarker([pos.lat,pos.lon],{radius:10,color:'#fff',weight:3,fillColor:'#2563eb',fillOpacity:1}).addTo(map).bindPopup('📍 موقعك الحالي');if(trackingFirstFix){focusTrackingArea();trackingFirstFix=false;}else map.panTo([pos.lat,pos.lon],{animate:true,duration:.5});}
 drawNearestPendingRoute();
 const accuracy=Number.isFinite(p.coords.accuracy)?' · دقة GPS نحو '+Math.round(p.coords.accuracy)+' م':'';
 $('fdmStatus').textContent='تتبّع المسار نشط؛ يجري تحديث موقعك والمسار إلى أقرب عائلة غير مستلمة.'+accuracy;
}
function toggleTracking(){
 if(!navigator.geolocation){$('fdmStatus').textContent='المتصفح لا يدعم تحديد الموقع.';return;}
 if(!map){$('fdmStatus').textContent='الخريطة لم تكتمل بعد؛ حاول مرة أخرى.';return;}
 const button=$('fdmTrack');
 if(trackingWatchId!==null){navigator.geolocation.clearWatch(trackingWatchId);trackingWatchId=null;trackingFirstFix=true;button.textContent='➤';button.title='بدء تتبّع المسار';$('fdmStatus').textContent='تم إيقاف تتبّع الموقع.';return;}
 trackingFirstFix=true;button.disabled=true;button.setAttribute('aria-busy','true');$('fdmStatus').textContent='جارٍ تشغيل GPS وتكبير منطقة العمل… وافق على إذن الموقع إذا ظهر.';
 trackingWatchId=navigator.geolocation.watchPosition(p=>{updateTrackedPosition(p);button.disabled=false;button.removeAttribute('aria-busy');button.textContent='■';button.title='إيقاف تتبّع المسار';},e=>{
  const msg=e.code===1?'لم يُسمح بالوصول إلى الموقع. فعّل إذن الموقع للمتصفح ولموقع fazahraa.org.':e.code===2?'تعذر تحديد موقع الجهاز. فعّل GPS وتحقق من إعدادات الموقع.':'انتهت مهلة تحديد الموقع. تأكد من تشغيل GPS.';
  $('fdmStatus').textContent=msg;button.disabled=false;button.removeAttribute('aria-busy');
  if(trackingWatchId!==null){navigator.geolocation.clearWatch(trackingWatchId);trackingWatchId=null;button.textContent='➤';}
 },{enableHighAccuracy:true,timeout:30000,maximumAge:3000});
 button.textContent='⏹ إيقاف التتبع';
}
async function openMap(){let detail=$('programDetailOverlay');if(!detail)throw new Error('نافذة تفاصيل البرنامج غير موجودة');idx=+detail.dataset.programIndex;let p=programs[idx];if(!p)throw new Error('تعذر تحديد البرنامج المختار');const sb=window.warithSupabase||await window.warithSupabaseReady;if(!sb)throw new Error('اتصال Supabase غير متاح');const {data:locationRows,error:locationError}=await sb.from('family_locations').select('family_code,latitude,longitude,status');if(locationError)throw locationError;const locationByCode=new Map((locationRows||[]).map(x=>[String(x.family_code),x]));let sel=normalizeProgramFamilies(p),vis=Array.isArray(p.fieldVisits)?p.fieldVisits:[];rows=sel.map(v=>{let f=families.find(z=>+z.c===+v.familyCode),links=mapLinkCandidates(f),loc=locationByCode.get(String(v.familyCode)),direct=loc&&['converted','manually_verified'].includes(loc.status)&&Number.isFinite(Number(loc.latitude))&&Number.isFinite(Number(loc.longitude))?{lat:Number(loc.latitude),lon:Number(loc.longitude)}:null;return f?{code:+v.familyCode,family:f,coords:direct,mapLinks:links,visited:!!v.received||vis.some(x=>+x.familyCode===+v.familyCode),distanceText:'',locationStatus:loc?.status||'missing'}:null;}).filter(Boolean);const unresolved=rows.filter(r=>!r.coords&&r.mapLinks?.length);if(unresolved.length){let cursor=0;const workers=Array.from({length:Math.min(5,unresolved.length)},async()=>{while(cursor<unresolved.length){const r=unresolved[cursor++];for(const link of r.mapLinks){r.coords=await resolveMapCoords(link);if(r.coords)break;}if(r.coords){const {error}=await sb.from('family_locations').update({latitude:r.coords.lat,longitude:r.coords.lon,status:'converted',updated_at:new Date().toISOString()}).eq('family_code',r.code);if(error){console.error('تعذر تحديث إحداثيات العائلة في Supabase:',error);r.coords=null;}}}});await Promise.all(workers);}
 startPoint=null;chosenPlace=null;selectedFamilyCode=null;filteredRows=null;searchCenter=null;addressFilterTerm='';radiusLayer=null;searchRadiusKm=5;let o=document.createElement('div');o.id='fdmOverlay';o.className='fdm-overlay';o.innerHTML='<section class="fdm-shell" dir="rtl"><button id="fdmClose" class="fdm-close-icon" type="button" title="إغلاق الخريطة" aria-label="إغلاق الخريطة">×</button><div class="fdm-search-panel"><div class="fdm-search-line"><input id="fdmAddressSearch" type="search" placeholder="نقطة الانطلاق" autocomplete="off"><button class="fdm-icon-btn primary" id="fdmSearchBtn" type="button" title="بحث" aria-label="بحث">⌕</button><button class="fdm-icon-btn" id="fdmTrack" type="button" title="تتبّع المسار وتكبير المنطقة" aria-label="تتبّع المسار">➤</button></div><div id="fdmSearchResults"></div><div id="fdmSelectedPlace"></div></div><div class="fdm-toolbar fdm-quiet-status" aria-live="polite"><span id="fdmStatus"></span></div><div id="fdmRouteChoices"></div><div id="fdmStats" class="fdm-stats-hidden"></div><div class="fdm-layout"><div id="fdmMap"><div id="fdmMapSummary" class="fdm-map-summary" aria-live="polite"></div><div class="fdm-map-legend"><span>🟢 تمت الزيارة</span><span>🔴 لم تتم الزيارة</span><span>🔵 موقعك</span><span id="fdmMapLegendMissing">⚪ بدون موقع: 0</span></div></div><aside><b>أولوية الزيارة</b><div id="fdmList"></div></aside></div></section>';document.body.appendChild(o);$('fdmClose').onclick=close;$('fdmTrack').onclick=toggleTracking;$('fdmSearchBtn').onclick=searchAddress;$('fdmAddressSearch').addEventListener('keydown',e=>{if(e.key==='Enter')searchAddress();});$('fdmAddressSearch').addEventListener('input',()=>{clearTimeout(window.__fdmSearchTimer);if(!$('fdmAddressSearch').value.trim()){clearAreaSearch();return;}window.__fdmSearchTimer=setTimeout(()=>{if($('fdmAddressSearch').value.trim().length>=3)searchAddress();},700);});o.onclick=e=>{if(e.target===o)close();};render();
 try{await loadMap();map=L.map('fdmMap').setView([30.5085,47.7804],11);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);markers=L.featureGroup().addTo(map);drawMarkers();let located=rows.filter(r=>r.coords);if(located.length)map.fitBounds(markers.getBounds().pad(.15));drawNearestPendingRoute();setTimeout(()=>map.invalidateSize(),200);}catch(e){$('fdmStatus').textContent='تعذر تحميل الخريطة. تحقق من الاتصال بالإنترنت.';}
}

let chosenPlace=null, chosenStreet=null, routeOptions=[], selectedRoute=0, routeExtraLayers=[], streetLayer=null;
function clearRouteLayers(){if(map&&routeExtraLayers.length)routeExtraLayers.forEach(x=>map.removeLayer(x));routeExtraLayers=[];}
async function searchAddress(){
 const input=$('fdmAddressSearch'),q=input?.value.trim();if(!q)return;
 $('fdmStatus').textContent='جارٍ تحديد مركز البحث داخل البصرة…';$('fdmSearchResults').innerHTML='';selectedFamilyCode=null;filteredRows=null;searchCenter=null;addressFilterTerm='';if(radiusLayer&&map){map.removeLayer(radiusLayer);radiusLayer=null;}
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
function applyRadiusFilter(){
 if(!searchCenter)return;
 const nearby=rows.filter(r=>r.coords&&dist(searchCenter,r.coords)<=searchRadiusKm*1000);
 const missingLocation=rows.filter(r=>!r.coords&&addressFilterTerm&&normAddress(r.family?.address).includes(addressFilterTerm));
 filteredRows=[...nearby,...missingLocation.filter(r=>!nearby.includes(r))];
 filteredRows.sort((a,b)=>Number(a.visited)-Number(b.visited)||(a.coords&&b.coords?dist(searchCenter,a.coords)-dist(searchCenter,b.coords):a.coords?-1:b.coords?1:0));
 if(radiusLayer&&map){radiusLayer.setRadius(searchRadiusKm*1000);map.fitBounds(radiusLayer.getBounds());}
 render();
}
async function selectAddress(item){
 chosenPlace={lat:+item.lat,lon:+item.lon,name:item.name||item.display_name.split(',')[0],display_name:item.display_name,osm_type:item.osm_type,osm_id:item.osm_id,class:item.class,type:item.type,boundingbox:item.boundingbox};
 searchCenter={lat:chosenPlace.lat,lon:chosenPlace.lon,name:chosenPlace.name,display:chosenPlace.display_name};
 startPoint={...searchCenter};nearestRouteTarget=null;
 addressFilterTerm=normAddress($('fdmAddressSearch')?.value||'');
 applyRadiusFilter();
 $('fdmSearchResults').innerHTML='';
 $('fdmSelectedPlace').innerHTML='';
 if(radiusLayer&&map)map.removeLayer(radiusLayer);
 if(map){radiusLayer=L.circle([searchCenter.lat,searchCenter.lon],{radius:searchRadiusKm*1000,color:'#d4a63a',weight:2,fillColor:'#d4a63a',fillOpacity:.08,dashArray:'7 6'}).addTo(map);map.fitBounds(radiusLayer.getBounds());}
 $('fdmStatus').textContent='نتائج ضمن دائرة 5 كم من '+searchCenter.name+'. العوائل غير المزارة أولاً؛ والعوائل بلا إحداثيات تظهر إذا كان عنوانها المسجل يطابق البحث.';
 render();drawNearestPendingRoute();
 const first=$('fdmList')?.querySelector('.fdm-row');first?.scrollIntoView({behavior:'smooth',block:'nearest'});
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

function inject(){const d=$('programDetailOverlay');if(!d)return;let b=d.querySelector('#fdmOpenButton');if(!b){const target=d.querySelector('.program-share-actions')||$('programShareCount')?.parentElement||d.querySelector('.card');if(!target)return;b=document.createElement('button');b.id='fdmOpenButton';b.type='button';b.className='action primary';b.textContent='🗺️ عرض الخريطة';b.title='فتح الخريطة الميدانية لعوائل البرنامج';b.style.cssText='flex:1 1 0;min-width:0;padding:9px 4px;white-space:nowrap;font-size:clamp(10px,2.8vw,14px)';target.appendChild(b);}if(b.dataset.fdmBound!=='1'){b.dataset.fdmBound='1';b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();openMap().catch(err=>{console.error('FDM openMap failed:',err);alert('تعذر فتح الخريطة. تحقق من تحميل بيانات البرنامج ثم حاول مجدداً.');});});}}
window.openFieldMapForProgram=async function(){try{await openMap();}catch(err){console.error('Field map launch failed:',err);const status=$('fdmStatus');if(status)status.textContent='تعذر تشغيل الخريطة الميدانية: '+(err?.message||err);else alert('تعذر تشغيل الخريطة الميدانية: '+(err?.message||err));}};
function start(){new MutationObserver(inject).observe(document.body,{childList:true,subtree:true});inject();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();