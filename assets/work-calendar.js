
(function(){
'use strict';
const $=(id)=>document.getElementById(id);
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalizePhone=(v)=>{let d=String(v||'').replace(/\\D/g,'');if(d.startsWith('00964'))d='0'+d.slice(5);else if(d.startsWith('964'))d='0'+d.slice(3);else if(d.length===10&&d.startsWith('7'))d='0'+d;return d};
const dateOnlyFmt=(v)=>{const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('ar-IQ',{weekday:'long',year:'numeric',month:'2-digit',day:'2-digit'})};
const timeOnlyFmt=(v)=>{const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleTimeString('ar-IQ',{hour:'2-digit',minute:'2-digit',hour12:true})};
const optionFmt=(o)=>dateOnlyFmt(o.starts_at)+' · من '+timeOnlyFmt(o.starts_at)+' إلى '+timeOnlyFmt(o.ends_at);
const dateFmt=(v)=>dateOnlyFmt(v)+' · '+timeOnlyFmt(v);
const token=()=>{const b=new Uint8Array(32);crypto.getRandomValues(b);return Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join('')};
const hash=async(v)=>{const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,'0')).join('')};
let wcTab='requests',wcMembers=[],wcRequests=[],wcActorId=null,wcResponses={},wcOptions={},wcAttendance={};
const roleList=['مسؤول المالية والتبرعات','مسؤول العوائل والكشوفات','مسؤول المخزن','إدخال البيانات','مشاهد/قارئ'];
function setupPermissions(){
 try{
  if(typeof PERM_LABELS!=='undefined')PERM_LABELS['work-calendar']='روزنامة متابعة العمل';
  if(typeof ROLE_PERMISSIONS!=='undefined'){
   ['مسؤول المالية والتبرعات','مسؤول العوائل والكشوفات','مسؤول المخزن','إدخال البيانات','مشاهد/قارئ'].forEach(r=>{if(Array.isArray(ROLE_PERMISSIONS[r])&&!ROLE_PERMISSIONS[r].includes('work-calendar'))ROLE_PERMISSIONS[r].push('work-calendar')});
  }
  if(typeof window.applyPermissionUI==='function')window.applyPermissionUI();
 }catch(e){}
 const baseAccess=window.canAccessScreen;
 if(typeof baseAccess==='function'&&!baseAccess.__wcWrapped){
  const wrapped=function(id){if(id==='settings-hub')return baseAccess(id)||!!window.hasPermission?.('work-calendar');if(id==='work-calendar')return !!window.hasPermission?.('work-calendar');return baseAccess(id)};
  wrapped.__wcWrapped=true;window.canAccessScreen=wrapped;
 }
 const baseShow=window.showScreen;
 if(typeof baseShow==='function'&&!baseShow.__wcWrapped){
  const wrapped=function(id){baseShow(id);if(id==='work-calendar')window.renderWorkCalendar?.()};
  wrapped.__wcWrapped=true;window.showScreen=wrapped;
 }
}
function canCreate(){const r=window.currentRole?.()||'';return ['المالك','مدير الجمعية','مسؤول المالية والتبرعات','مسؤول العوائل والكشوفات','مسؤول المخزن','إدخال البيانات'].includes(r)}
function canEdit(r){const role=window.currentRole?.()||'';return role==='المالك'||role==='مدير الجمعية'||r.created_by===wcActorId}
async function db(){const sb=window.warithSupabase||await window.warithSupabaseReady;if(!sb)throw new Error('تعذر الاتصال بقاعدة البيانات');return sb}
async function actorId(sb){const {data:{user},error}=await sb.auth.getUser();if(error||!user)throw new Error('يرجى تسجيل الدخول أولاً');const q=await sb.from('app_users').select('id').eq('auth_user_id',user.id).maybeSingle();if(q.error)throw q.error;if(!q.data?.id)throw new Error('حسابك غير مربوط بسجل المستخدمين');return q.data.id}
function tabs(){return '<div class="wc-tabs">'+[['requests','الطلبات والمواعيد'],['create','إنشاء طلب'],['members','دليل الأعضاء'],['mine','روزنامتي'],['hours','سجل الساعات']].map(([k,t])=>'<button class="wc-tab '+(wcTab===k?'active':'')+'" onclick="wcSetTab(\''+k+'\')">'+t+'</button>').join('')+'</div>'}
window.wcSetTab=(tab)=>{wcTab=tab;window.renderWorkCalendar()};
window.renderWorkCalendar=async function(){
 const root=$('work-calendar-content');if(!root)return;
 setupPermissions();
 root.innerHTML=tabs()+'<div class="wc-empty">جارٍ تحميل البيانات…</div>';
 try{
  const sb=await db();wcActorId=await actorId(sb);
  const [m,r]=await Promise.all([
   sb.from('work_members').select('id,full_name,phone,phone_normalized,created_at').order('full_name'),
   sb.from('work_requests').select('id,title,description,location,required_people,duration_days,target_mode,status,scheduled_option_id,created_by,created_at').order('created_at',{ascending:false})
  ]);
  if(m.error)throw m.error;if(r.error)throw r.error;
  wcMembers=m.data||[];wcRequests=r.data||[];
  if(wcTab==='requests')await renderRequests(sb,root);
  else if(wcTab==='create')renderCreate(root);
  else if(wcTab==='members')renderMembers(root);
  else if(wcTab==='mine')await renderMine(sb,root);
  else if(wcTab==='hours')await renderHours(sb,root);
 }catch(e){root.innerHTML=tabs()+'<div class="wc-panel"><b>تعذر تحميل روزنامة العمل</b><p class="wc-muted">'+esc(e.message||e)+'</p><button class="wc-btn secondary" onclick="renderWorkCalendar()">إعادة المحاولة</button></div>'}
};
async function renderRequests(sb,root){
 if(!wcRequests.length){root.innerHTML=tabs()+'<div class="wc-empty">لا توجد طلبات عمل حالياً.</div>';return}
 const ids=wcRequests.map(x=>x.id);
 const [op,res]=await Promise.all([
  sb.from('work_request_options').select('id,request_id,starts_at,ends_at,is_approved').in('request_id',ids).order('starts_at'),
  sb.from('work_responses').select('id,request_id,app_user_id,guest_name,guest_phone,guest_phone_normalized,app_users(display_name)').in('request_id',ids)
 ]);
 if(op.error)throw op.error;if(res.error)throw res.error;
 const responseIds=(res.data||[]).map(x=>x.id);
 const [votes,att]=await Promise.all([
  responseIds.length?sb.from('work_response_options').select('response_id,option_id').in('response_id',responseIds):Promise.resolve({data:[],error:null}),
  responseIds.length?sb.from('work_attendance').select('id,response_id,option_id,attended,actual_minutes,notes,recorded_at').in('response_id',responseIds):Promise.resolve({data:[],error:null})
 ]);
 if(votes.error)throw votes.error;if(att.error)throw att.error;
 wcOptions={};(op.data||[]).forEach(x=>(wcOptions[x.request_id]??=[]).push(x));
 wcResponses={};(res.data||[]).forEach(x=>(wcResponses[x.request_id]??=[]).push(x));
 const responseMap={};(res.data||[]).forEach(x=>responseMap[x.id]=x);
 (votes.data||[]).forEach(x=>{const v=responseMap[x.response_id];if(v)(v._optionIds??=[]).push(x.option_id)});
 wcAttendance={};(att.data||[]).forEach(x=>wcAttendance[x.response_id+':'+x.option_id]=x);
 root.innerHTML=tabs()+wcRequests.map(requestCard).join('');
 function requestCard(r){
  const options=wcOptions[r.id]||[],responses=wcResponses[r.id]||[],editor=canEdit(r),mine=responses.find(x=>x.app_user_id===wcActorId);
  const status={open:'مفتوح للتصويت',scheduled:'تم اعتماد الأيام',cancelled:'ملغي',completed:'منجز'}[r.status]||r.status;
  const dateCard=(o,interactive=false)=>'<div class="wc-day-card"><div class="wc-day-head"><b>'+dateOnlyFmt(o.starts_at)+'</b>'+(interactive?'<label class="wc-vote-check"><input type="checkbox" name="wc-vote-'+r.id+'" value="'+o.id+'" '+(mine&&(mine._optionIds||[]).includes(o.id)?'checked':'')+'> مناسب لي</label>':'')+'</div><div class="wc-day-foot"><span>من '+timeOnlyFmt(o.starts_at)+' إلى '+timeOnlyFmt(o.ends_at)+'</span></div></div>';
  const voteOptions=options.map(o=>dateCard(o,true)).join('');
  const counts=options.map(o=>'<div class="wc-result-row"><span>'+dateOnlyFmt(o.starts_at)+'</span><b>'+responses.filter(x=>(x._optionIds||[]).includes(o.id)).length+' متاح</b></div>').join('');
  const people=editor?responses.map(x=>'<div class="wc-result-row"><span>'+esc(x.guest_name||x.app_users?.display_name||'عضو مسجل')+'</span><span class="wc-muted">'+(x.guest_phone?esc(x.guest_phone):'حساب نظام')+'</span></div>').join(''):'';
  const approveBox=editor&&r.status==='open'?'<div class="wc-results"><b>اعتماد أيام العمل المناسبة</b><div class="wc-muted">حدد يوماً أو أكثر بصورة مستقلة، ولا يشترط أن تكون الأيام متتالية.</div>'+options.map(o=>'<label class="wc-option"><input type="checkbox" name="wc-approve-'+r.id+'" value="'+o.id+'" '+(o.is_approved?'checked':'')+'><span>'+optionFmt(o)+'</span></label>').join('')+'<button class="wc-btn" onclick="wcApprove(\''+r.id+'\')">اعتماد الأيام المحددة</button></div>':'';
  const approved=options.filter(o=>o.is_approved);
  const attendance=editor&&r.status==='scheduled'?'<div class="wc-results"><b>الأيام المعتمدة وتسجيل التنفيذ</b>'+approved.map(o=>'<div class="wc-approved-day"><div><b>'+dateOnlyFmt(o.starts_at)+'</b><div class="wc-muted">من '+timeOnlyFmt(o.starts_at)+' إلى '+timeOnlyFmt(o.ends_at)+'</div></div><button class="wc-btn secondary" onclick="wcAttendanceForm(\''+r.id+'\',\''+o.id+'\')">الحضور والساعات</button></div><div id="wc-attendance-'+r.id+'-'+o.id+'"></div>').join('')+'</div>':'';
  return '<article class="wc-request"><div class="wc-request-heading"><h3>'+esc(r.title)+'</h3><span class="wc-chip">'+status+'</span></div><div class="wc-muted">'+esc(r.description||'')+'</div><div class="wc-muted">الموقع: '+esc(r.location||'غير محدد')+' · المطلوب: '+r.required_people+' أشخاص · أيام العمل: '+r.duration_days+' · '+(r.target_mode==='all'?'مفتوح للجميع':'موجه لأعضاء محددين')+'</div>'+
  (r.status==='open'&&r.target_mode==='all'?'<div class="wc-vote-area"><b>حدد الأيام المناسبة لك</b><div class="wc-muted">يمكنك اختيار أكثر من يوم، حتى لو كانت الأيام متباعدة. إذا كان لديك حساب بالنظام فلا تحتاج إلى إدخال اسمك أو هاتفك.</div>'+voteOptions+'<button class="wc-btn" onclick="wcVote(\''+r.id+'\')">إرسال اختياراتي</button></div>':'')+
  (editor?'<div class="wc-results"><b>نتائج التصويت ('+responses.length+' مشارك)</b>'+counts+people+'</div>':'')+approveBox+attendance+
  (editor&&r.target_mode==='all'&&r.status==='open'?'<div style="margin-top:8px"><button class="wc-btn secondary" onclick="wcCopyInvite(\''+r.id+'\')">نسخ رابط الدعوة</button></div>':'')+
  '</article>';
 }
}
function renderCreate(root){
 root.innerHTML=tabs()+'<div class="wc-panel"><h3 style="margin-top:0">إنشاء طلب عمل أو موعد</h3><div class="wc-grid"><div class="wc-field"><label>عنوان المهمة أو الاجتماع</label><input id="wc-title" placeholder="مثلاً: ترتيب وتنظيم المخزن"></div><div class="wc-field"><label>الموقع</label><input id="wc-location" placeholder="مخزن الجمعية"></div><div class="wc-field"><label>عدد الأشخاص المطلوبين</label><input id="wc-people" type="number" min="1" max="500" value="4"></div></div><div class="wc-field"><label>تفاصيل المهمة</label><textarea id="wc-description" placeholder="اكتب تفاصيل العمل والاحتياج..."></textarea></div><div class="wc-field"><label>توجيه الطلب</label><select id="wc-target-mode" onchange="wcToggleTargets()"><option value="all">مفتوح لجميع الأعضاء</option><option value="selected">موجه لأعضاء محددين</option></select></div><div id="wc-target-list" style="display:none"><b style="font-size:12px">اختر الأعضاء المدعوين</b><div id="wc-targets">'+(wcMembers.length?wcMembers.map(m=>'<label class="wc-member"><input type="checkbox" value="'+m.id+'"><span>'+esc(m.full_name)+' · '+esc(m.phone)+'</span></label>').join(''):'<div class="wc-empty">أضف المشاركين من دون حساب أولاً من دليل الأعضاء.</div>')+'</div></div><hr style="border:0;border-top:1px solid #e7eee9;margin:14px 0"><div class="wc-days-summary"><b>أيام العمل المطلوبة</b><span id="wc-day-count">1 يوم</span></div><div class="wc-muted">أضف كل يوم عمل بصورة مستقلة. يمكنك اختيار تواريخ متباعدة، ولكل يوم وقت بداية ونهاية خاص به.</div><div id="wc-option-list"></div><button class="wc-btn secondary" type="button" onclick="wcAddOption()">+ إضافة يوم عمل</button><button class="wc-btn" style="width:100%;margin-top:10px" onclick="wcCreateRequest()">نشر الطلب للتصويت</button><div id="wc-create-result"></div></div>';
 wcAddOption();
}
window.wcToggleTargets=()=>{const el=$('wc-target-list');if(el)el.style.display=$('wc-target-mode')?.value==='selected'?'block':'none'};
window.wcAddOption=()=>{
 const box=$('wc-option-list');if(!box)return;if(box.children.length>=60)return alert('الحد الأعلى 60 يوم عمل');
 const row=document.createElement('div');row.className='wc-option-row';
 row.innerHTML='<div class="wc-field"><label>اليوم والتاريخ</label><input type="date" class="wc-date" required></div><div class="wc-option-times"><div class="wc-field"><label>من</label><input type="time" class="wc-start" value="09:00" required></div><div class="wc-field"><label>إلى</label><input type="time" class="wc-end" value="13:00" required></div></div><button type="button" class="wc-btn danger wc-remove-option" onclick="this.parentElement.remove();wcUpdateDayCount()">حذف اليوم</button>';
 box.appendChild(row);wcUpdateDayCount();
};
window.wcUpdateDayCount=()=>{const n=$('wc-option-list')?.children.length||0;const el=$('wc-day-count');if(el)el.textContent=n+' '+(n===1?'يوم':n===2?'يومان':'أيام')};
window.wcCreateRequest=async()=>{
 const out=$('wc-create-result');
 try{
  const sb=await db(),title=$('wc-title').value.trim(),location=$('wc-location').value.trim(),description=$('wc-description').value.trim(),people=Number($('wc-people').value),mode=$('wc-target-mode').value;
  if(title.length<3||!Number.isInteger(people)||people<1)throw new Error('أكمل العنوان وعدد الأشخاص بصورة صحيحة');
  const rows=[...document.querySelectorAll('#wc-option-list .wc-option-row')];if(!rows.length)throw new Error('أضف يوم عمل واحداً على الأقل');
  const dates=new Set();
  const optionData=rows.map(row=>{const date=row.querySelector('.wc-date').value,start=row.querySelector('.wc-start').value,end=row.querySelector('.wc-end').value;if(!date||!start||!end||end<=start)throw new Error('تحقق من تاريخ ووقت كل يوم، ويجب أن يكون وقت النهاية بعد البداية');if(dates.has(date))throw new Error('لا تكرر التاريخ نفسه؛ كل يوم يجب أن يكون مستقلاً');dates.add(date);return {starts_at:new Date(date+'T'+start+':00').toISOString(),ends_at:new Date(date+'T'+end+':00').toISOString()}}).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
  const selected=mode==='selected'?[...document.querySelectorAll('#wc-targets input:checked')].map(x=>x.value):[];
  if(mode==='selected'&&!selected.length)throw new Error('اختر عضواً واحداً على الأقل');
  const generalToken=mode==='all'?token():null;
  const {data:req,error}=await sb.from('work_requests').insert({title,location,description,required_people:people,duration_days:optionData.length,target_mode:mode,invite_token_hash:generalToken?await hash(generalToken):null}).select('id').single();
  if(error)throw error;
  if(generalToken)localStorage.setItem('wc-invite-'+req.id,generalToken);
  const {error:oe}=await sb.from('work_request_options').insert(optionData.map(x=>({...x,request_id:req.id})));
  if(oe){await sb.from('work_requests').delete().eq('id',req.id);throw oe}
  let inviteLinks=[];
  if(mode==='selected'){
   const targets=selected.map(id=>({member_id:id,request_id:req.id,raw:token()}));
   const {error:te}=await sb.from('work_request_targets').insert(await Promise.all(targets.map(async x=>({member_id:x.member_id,request_id:x.request_id,invite_token_hash:await hash(x.raw)}))));
   if(te){await sb.from('work_requests').delete().eq('id',req.id);throw te}
   inviteLinks=targets.map(x=>{const m=wcMembers.find(y=>y.id===x.member_id);return {name:m?.full_name||'عضو',phone:m?.phone||'',url:locationUrl(x.raw)}});
  }else inviteLinks=[{name:'رابط الدعوة العام',phone:'',url:locationUrl(generalToken)}];
  out.innerHTML='<div class="wc-results"><b>تم نشر الطلب بنجاح ✓</b>'+inviteLinks.map(x=>'<div style="margin-top:8px"><b style="font-size:11px">'+esc(x.name)+'</b><div class="wc-link">'+esc(x.url)+'</div><button class="wc-btn secondary" data-url="'+esc(x.url)+'" data-title="'+esc(title)+'" onclick="wcShareButton(this)">مشاركة الدعوة عبر واتساب</button></div>').join('')+'</div>';
 }catch(e){out.innerHTML='<p style="color:#a33;font-size:11px">'+esc(e.message||e)+'</p>'}
};
function locationUrl(t){return location.origin+location.pathname+'?workInvite='+encodeURIComponent(t)}
window.wcShareButton=(el)=>window.wcShareLink(el.dataset.url,el.dataset.title);
window.wcShareLink=(url,title)=>{const text='دعوة للمشاركة في '+title+' - يرجى اختيار المواعيد المناسبة: '+url;window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener')};
window.wcCopyInvite=async(id)=>{const t=localStorage.getItem('wc-invite-'+id);if(!t)return alert('رابط الدعوة غير محفوظ على هذا الجهاز. استخدم الرابط الذي تم إنشاؤه عند نشر الطلب.');const url=locationUrl(t);try{await navigator.clipboard.writeText(url);alert('تم نسخ رابط الدعوة ✓')}catch(e){prompt('انسخ رابط الدعوة:',url)}};
window.wcVote=async(id)=>{
 try{const sb=await db(),actor=await actorId(sb),chosen=[...document.querySelectorAll('input[name="wc-vote-'+id+'"]:checked')].map(x=>x.value);if(!chosen.length)throw new Error('اختر موعداً واحداً على الأقل');let q=await sb.from('work_responses').select('id').eq('request_id',id).eq('app_user_id',actor).maybeSingle();if(q.error)throw q.error;let responseId=q.data?.id;if(responseId){const u=await sb.from('work_responses').update({guest_name:window.currentUser?.()?.name||window.currentUser?.()?.display_name||'عضو مسجل',updated_at:new Date().toISOString()}).eq('id',responseId);if(u.error)throw u.error;const d=await sb.from('work_response_options').delete().eq('response_id',responseId);if(d.error)throw d.error}else{const ins=await sb.from('work_responses').insert({request_id:id,app_user_id:actor,guest_name:window.currentUser?.()?.name||window.currentUser?.()?.display_name||'عضو مسجل'}).select('id').single();if(ins.error)throw ins.error;responseId=ins.data.id}const add=await sb.from('work_response_options').insert(chosen.map(option_id=>({response_id:responseId,option_id})));if(add.error)throw add.error;alert('تم تسجيل المواعيد المناسبة لك ✓');window.renderWorkCalendar()}catch(e){alert(e.message||e)}
};
window.wcApprove=async(id)=>{
 try{
  const sb=await db(),selected=[...document.querySelectorAll('input[name="wc-approve-'+id+'"]:checked')].map(x=>x.value),options=wcOptions[id]||[];
  if(!selected.length)throw new Error('حدد يوماً واحداً على الأقل لاعتماده');
  if(!confirm('سيتم اعتماد '+selected.length+' يوم عمل وإغلاق التصويت. هل تريد المتابعة؟'))return;
  for(const o of options){const q=await sb.from('work_request_options').update({is_approved:selected.includes(o.id)}).eq('id',o.id);if(q.error)throw q.error}
  const q=await sb.from('work_requests').update({scheduled_option_id:selected[0],status:'scheduled',updated_at:new Date().toISOString()}).eq('id',id);if(q.error)throw q.error;
  alert('تم اعتماد الأيام المحددة بنجاح ✓');window.renderWorkCalendar();
 }catch(e){alert(e.message||e)}
};

window.wcAttendanceForm=(id,optionId)=>{
 const box=$('wc-attendance-'+id+'-'+optionId);if(!box)return;
 const responses=(wcResponses[id]||[]).filter(r=>(r._optionIds||[]).includes(optionId));
 const day=(wcOptions[id]||[]).find(o=>o.id===optionId);
 box.innerHTML='<div class="wc-results"><b>تسجيل حضور يوم '+(day?dateOnlyFmt(day.starts_at):'')+'</b>'+ (responses.length?responses.map(r=>{const a=wcAttendance[r.id+':'+optionId]||{};return '<div class="wc-hours-row"><span>'+esc(r.guest_name||r.app_users?.display_name||'عضو مسجل')+'</span><label><input type="checkbox" id="wc-present-'+r.id+'-'+optionId+'" '+(a.attended===false?'':'checked')+'> حضر</label><div class="wc-hours-input"><label>الساعات</label><input type="number" min="0" max="24" step=".25" id="wc-hours-'+r.id+'-'+optionId+'" value="'+((a.actual_minutes||0)/60)+'" placeholder="0"></div><div class="wc-hours-note"><label>تفاصيل / ملاحظات</label><input type="text" id="wc-notes-'+r.id+'-'+optionId+'" value="'+esc(a.notes||'')+'" placeholder="ما الذي أنجزه العضو؟"></div></div>'}).join(''):'<div class="wc-empty">لا يوجد مصوتون لهذا اليوم.</div>')+'<button class="wc-btn" style="margin-top:10px" onclick="wcSaveAttendance(\''+id+'\',\''+optionId+'\')">حفظ سجل هذا اليوم</button></div>';
};
window.wcSaveAttendance=async(id,optionId)=>{
 try{
  const sb=await db(),responses=(wcResponses[id]||[]).filter(r=>(r._optionIds||[]).includes(optionId));
  for(const r of responses){
   const attended=$('wc-present-'+r.id+'-'+optionId).checked,hours=Number($('wc-hours-'+r.id+'-'+optionId).value||0),notes=$('wc-notes-'+r.id+'-'+optionId).value.trim();
   if(!Number.isFinite(hours)||hours<0||hours>24)throw new Error('عدد الساعات يجب أن يكون بين صفر و24 لكل يوم');
   const q=await sb.from('work_attendance').upsert({response_id:r.id,option_id:optionId,attended,actual_minutes:Math.round(hours*60),notes,recorded_at:new Date().toISOString()},{onConflict:'response_id,option_id'});
   if(q.error)throw q.error;
  }
  alert('تم حفظ حضور وساعات هذا اليوم ✓');window.renderWorkCalendar();
 }catch(e){alert(e.message||e)}
};
async function renderHours(sb,root){
 const q=await sb.from('work_attendance').select('id,attended,actual_minutes,notes,recorded_at,option_id,work_responses(guest_name,guest_phone_normalized,app_user_id,app_users(display_name),work_requests(title)),work_request_options(starts_at,ends_at)').order('recorded_at',{ascending:false});
 if(q.error)throw q.error;
 const rows=q.data||[],totals={};
 rows.forEach(x=>{const r=x.work_responses||{},name=r.guest_name||r.app_users?.display_name||'عضو',key=r.guest_phone_normalized||r.app_user_id||name;if(!totals[key])totals[key]={name,minutes:0,days:0};if(x.attended){totals[key].minutes+=Number(x.actual_minutes||0);totals[key].days++}});
 const summary=Object.values(totals).sort((a,b)=>b.minutes-a.minutes);
 const details=rows.map(x=>{const r=x.work_responses||{},o=x.work_request_options||{};return '<div class="wc-hour-detail"><div class="wc-request-heading"><b>'+esc(r.guest_name||r.app_users?.display_name||'عضو')+'</b><span class="wc-chip '+(x.attended?'':'wc-chip-muted')+'">'+(x.attended?'حاضر':'غائب')+'</span></div><div class="wc-hour-task">'+esc(r.work_requests?.title||'مهمة عمل')+'</div><div class="wc-muted">'+dateOnlyFmt(o.starts_at)+' · من '+timeOnlyFmt(o.starts_at)+' إلى '+timeOnlyFmt(o.ends_at)+'</div><div class="wc-hour-total">'+(x.attended?Math.floor(Number(x.actual_minutes||0)/60)+' ساعة و'+(Number(x.actual_minutes||0)%60)+' دقيقة':'—')+'</div>'+(x.notes?'<div class="wc-muted">التفاصيل: '+esc(x.notes)+'</div>':'<div class="wc-muted">لا توجد ملاحظات مسجلة</div>')+'</div>'}).join('');
 root.innerHTML=tabs()+'<div class="wc-panel"><h3 style="margin-top:0">ملخص ساعات العمل</h3>'+(summary.length?summary.map(x=>'<div class="wc-result-row"><b>'+esc(x.name)+'</b><span>'+Math.floor(x.minutes/60)+' ساعة و'+(x.minutes%60)+' دقيقة · '+x.days+' أيام حضور</span></div>').join(''):'<div class="wc-empty">لا توجد ساعات عمل مسجلة بعد.</div>')+'</div><div class="wc-panel"><h3 style="margin-top:0">تفاصيل المشاركات</h3>'+(details||'<div class="wc-empty">لا توجد تفاصيل بعد.</div>')+'</div>';
}

function renderMembers(root){
 root.innerHTML=tabs()+'<div class="wc-panel"><h3 style="margin-top:0">دليل أعضاء الجمعية</h3><div class="wc-grid"><div class="wc-field"><label>اسم العضو</label><input id="wc-member-name" placeholder="الاسم الثلاثي"></div><div class="wc-field"><label>رقم الهاتف</label><input id="wc-member-phone" placeholder="07xxxxxxxxx" inputmode="tel"></div></div><button class="wc-btn" onclick="wcAddMember()">إضافة العضو</button><div style="margin-top:12px">'+(wcMembers.length?wcMembers.map(m=>'<div class="wc-member"><span><b>'+esc(m.full_name)+'</b><br><small>'+esc(m.phone)+'</small></span></div>').join(''):'<div class="wc-empty">لا توجد أسماء محفوظة بعد. أصحاب الحسابات في النظام لا يحتاجون إلى التسجيل هنا أو إدخال بياناتهم عند التصويت.</div>')+'</div></div>';
}
window.wcAddMember=async()=>{try{const name=$('wc-member-name').value.trim(),phone=$('wc-member-phone').value.trim(),normalized=normalizePhone(phone);if(name.length<3)throw new Error('أدخل الاسم الثلاثي');if(normalized.length<8||normalized.length>15)throw new Error('رقم الهاتف غير صحيح');const sb=await db(),q=await sb.from('work_members').insert({full_name:name,phone,phone_normalized:normalized});if(q.error)throw q.error;alert('تم حفظ العضو في الدليل ✓');window.renderWorkCalendar()}catch(e){alert(e.message||e)}};
async function renderMine(sb,root){const q=await sb.from('work_responses').select('id,request_id,created_at,work_requests(title,status,duration_days),work_response_options(option_id,work_request_options(starts_at,ends_at))').eq('app_user_id',wcActorId).order('created_at',{ascending:false});if(q.error)throw q.error;root.innerHTML=tabs()+(q.data?.length?q.data.map(x=>'<div class="wc-request"><h3>'+esc(x.work_requests?.title||'طلب عمل')+'</h3><span class="wc-chip">'+esc(x.work_requests?.status||'')+'</span><div class="wc-muted">المواعيد التي اخترتها:</div>'+x.work_response_options.map(o=>'<div class="wc-muted">• '+optionFmt(o.work_request_options||{})+'</div>').join('')+'</div>').join(''):'<div class="wc-empty">لم تسجل اختيارات في أي طلب حتى الآن.</div>')};
async function renderHours(sb,root){const q=await sb.from('work_attendance').select('attended,actual_minutes,work_responses(guest_name,guest_phone_normalized,app_user_id,app_users(display_name),work_requests(title))');if(q.error)throw q.error;const map={};(q.data||[]).forEach(x=>{if(!x.attended)return;const r=x.work_responses||{},name=r.guest_name||r.app_users?.display_name||'عضو',key=r.guest_phone_normalized||r.app_user_id||name;if(!map[key])map[key]={name,minutes:0};map[key].minutes+=Number(x.actual_minutes||0)});const rows=Object.values(map).sort((a,b)=>b.minutes-a.minutes);root.innerHTML=tabs()+'<div class="wc-panel"><h3 style="margin-top:0">ملخص ساعات العمل الفعلية</h3>'+(rows.length?rows.map(x=>'<div class="wc-result-row"><b>'+esc(x.name)+'</b><span>'+Math.floor(x.minutes/60)+' ساعة و'+(x.minutes%60)+' دقيقة</span></div>').join(''):'<div class="wc-empty">لا توجد ساعات عمل مسجلة بعد.</div>')+'</div>'}
async function publicCall(payload){const url=window.WARITH_SUPABASE_URL+'/functions/v1/work-calendar-public';const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','apikey':window.WARITH_SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify(payload)});const data=await res.json().catch(()=>({}));if(!res.ok||!data.ok)throw new Error(data.error||'تعذر إكمال العملية');return data}
async function initPublicInvite(){
 const params=new URLSearchParams(location.search),invite=params.get('workInvite');if(!invite)return;
 const overlay=document.createElement('div');overlay.id='work-public-invite';overlay.innerHTML='<div class="wc-public-card"><div style="text-align:center;font-size:28px">🤝</div><h2>دعوة للمشاركة في أعمال الجمعية</h2><p class="wc-muted">يرجى اختيار الأيام والأوقات المناسبة لك. لا تحتاج إلى حساب دخول. رقم الهاتف يساعد على منع تكرار التصويت، ولا يتم إنشاء حساب لك.</p><div id="wc-public-body" class="wc-empty">جارٍ تحميل تفاصيل الدعوة…</div></div>';document.body.appendChild(overlay);
 try{
  const data=await publicCall({action:'details',token:invite}),r=data.request,opts=data.options||[],body=$('wc-public-body');
  body.innerHTML='<div class="wc-panel"><b>'+esc(r.title)+'</b><p class="wc-muted">'+esc(r.description||'')+'</p><div class="wc-muted">الموقع: '+esc(r.location||'غير محدد')+' · المطلوب: '+r.required_people+' أشخاص · المدة: '+r.duration_days+' يوم</div></div><b style="font-size:12px">اختر المواعيد المناسبة لك (يمكن اختيار أكثر من موعد)</b>'+opts.map(o=>'<label class="wc-option"><input type="checkbox" name="wc-public-option" value="'+o.id+'"><span>'+dateFmt(o.starts_at)+' — '+dateFmt(o.ends_at)+'</span></label>').join('')+'<div class="wc-field" style="margin-top:14px"><label>الاسم الثلاثي</label><input id="wc-public-name" value="'+esc(data.target?.name||'')+'" placeholder="اكتب اسمك الثلاثي"></div><div class="wc-field"><label>رقم الهاتف</label><input id="wc-public-phone" value="'+esc(data.target?.phone||'')+'" placeholder="07xxxxxxxxx" inputmode="tel"></div><label style="display:flex;gap:8px;align-items:center;font-size:11px;margin:10px 0"><input id="wc-public-save" type="checkbox"> حفظ بياناتي في دليل أعضاء الجمعية لاستخدامها مستقبلاً</label><button class="wc-btn wc-public-submit" id="wc-public-submit">تأكيد اختياراتي</button><div id="wc-public-message" class="wc-muted" style="margin-top:10px"></div>';
  $('wc-public-submit').onclick=async()=>{const msg=$('wc-public-message');try{const option_ids=[...document.querySelectorAll('input[name="wc-public-option"]:checked')].map(x=>x.value);const name=$('wc-public-name').value.trim(),phone=$('wc-public-phone').value.trim();if(!option_ids.length)throw new Error('اختر موعداً واحداً على الأقل');if(name.length<3)throw new Error('أدخل اسمك الثلاثي');if(normalizePhone(phone).length<8)throw new Error('أدخل رقم هاتف صحيح');$('wc-public-submit').disabled=true;await publicCall({action:'vote',token:invite,name,phone,option_ids,save_member:$('wc-public-save').checked});body.innerHTML='<div class="wc-panel" style="text-align:center"><div style="font-size:30px">✓</div><b>تم تسجيل اختياراتك بنجاح</b><p class="wc-muted">سيتم اعتماد الموعد النهائي من مسؤول الطلب، وسيتم التواصل معك عند تثبيته.</p></div>'}catch(e){msg.textContent=e.message||e;$('wc-public-submit').disabled=false}};
 }catch(e){$('wc-public-body').innerHTML='<div class="wc-panel" style="color:#a33">'+esc(e.message||e)+'</div>'}
}
const ready=()=>{setupPermissions();initPublicInvite().catch(e=>console.warn('Work invite init:',e))};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();