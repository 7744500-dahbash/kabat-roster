'use strict'
const endpoint='https://script.google.com/macros/s/AKfycbx5A2Xn4Zk1aFtXX4k6DXxfvItD-kcQKD-nkRyi_IyW8Pgl4wqdBByj-OXgtWwgFkrCWA/exec'
const $=s=>document.querySelector(s),root=$('#root'),dlg=$('dialog'),feedback=$('#feedback')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const paths=['M3 10 12 3 21 10V21H15V14H9V21H3Z','M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7M9 10V21M15 10V21','M12 3 22 21H2ZM12 10V14M12 17V18','M3 21H21M5 17V11M12 17V3M19 17V7','M4 4H20V21H4ZM8 9H16M8 14L11 17 16 12','M15 21V19A6 5 0 0 0 3 19V21M9 11A4 4 0 1 0 9 3 4 4 0 1 0 9 11M16 4Q23 7 16 11M17 14Q22 15 21 21','M3 7H8M13 7H21M3 17H12M17 17H21M8 5H13V9H8ZM12 15H17V19H12Z','M5 12H19M12 5V19M4 4L20 20M20 4L4 20','M6 6L18 18M18 6L6 18','M3 12H15M10 7L15 12 10 17M13 3H21V21H13','M4 7H20L14 13V20L10 18V13Z','M5 12L10 17 20 6']
const icon=i=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[i]+'"/></svg>'
const labels=['בית','לוח','לטיפול','הוגנות','אילוצים והעדפות','סגל וחפיפות','הגדרות']
let v,page=0,filter='',email='',busy=false,lastUndo=null,retry=null,selected='',pending=null
const btn=(a,t,cl='',id='')=>'<button type="button" data-a="'+a+'" data-id="'+esc(id)+'" class="'+cl+'">'+t+'</button>'
const tag=(t,c='')=>'<span class="tag '+c+'">'+esc(t)+'</span>'
const options=(arr,value)=>arr.map(x=>{const [id,t]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'" '+(id===value?'selected':'')+'>'+esc(t)+'</option>'}).join('')
const field=(title,k,x='',type='text',extra='required')=>'<label>'+title+'<input name="'+k+'" type="'+type+'" value="'+esc(x)+'" '+extra+'></label>'
const pick=(title,k,items,value)=>'<label>'+title+'<select name="'+k+'">'+options(items,value)+'</select></label>'
const form=(action,html,t='שמירה')=>'<form data-form="'+action+'">'+html+'<button class="primary">'+t+'</button></form>'
const brand='<div class="brand"><img src="192.png" width="48" height="48" alt="">תורנויות וכוננויות</div>'
const modal=(title,body)=>{dlg.innerHTML='<div class="row"><h2 id="dt">'+esc(title)+'</h2>'+btn('close',icon(8)+'<span>סגירה</span>')+'</div>'+body;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
const date=d=>'אבגדהוש'[new Date(d).getUTCDay()]+'׳ '+shortDate_(d)
const monthName=()=>new Intl.DateTimeFormat('he',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v.month+'-01'))
const name=id=>v.people.find(p=>p.id===id)?.name||'פנוי'
const shifts=()=>buildShifts(v.input)
const desc=s=>s.code==='T07'?'תורן '+(s.place===1?'דרום':'צפון'):s.label.replaceAll(':00','').replace(/\b0(\d)\b/g,'$1').replace('-','–').replace(/[0-9]+–[0-9]+/,t=>'\u2066'+t+'\u2069')
const active=()=>v.people.filter(x=>x.status!=='לא פעיל').map(x=>[x.id,x.name])
const issues=()=>v.issues.filter(w=>w.level==='error'||w.level==='override'&&!w.approved)
function login(code=false){
 v=null;confirmed=null;lastUndo=retry=pending=null;page=0;filter='';dlg.innerHTML='';dlg.close()
 root.innerHTML='<main class="login">'+brand+'<h1>'+(code?'קוד כניסה':'כניסה למערכת')+'</h1><p>'+(code?'אם הכתובת מורשית, יישלח קוד בן שש ספרות. הקוד תקף לעשר דקות.':'הזינו את כתובת המייל שלכם לקבלת קוד חד־פעמי.')+'</p>'+
 (code?form('verify',field('קוד','code','','text','required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"'),'כניסה')+btn('back','חזרה למייל'):
 form('request',field('כתובת מייל','email',email,'email','required autocomplete="email" dir="ltr"'),'שלחו לי קוד'))+
 '<p>המכשיר יזכור את הכניסה למשך 90 יום. במכשיר משותף יש לצאת בסיום.</p></main>'
}
let timer,confirmed,draining=null
const edits=[]
const errors=document.createElement('div')
errors.id='errors';errors.setAttribute('role','alert');document.body.append(errors)
function clearNotice(){clearTimeout(timer);feedback.replaceChildren()}
function notice(msg,action=''){
 clearNotice();feedback.innerHTML=esc(msg)+action
 if(msg==='נשמר')timer=setTimeout(clearNotice,6000)
}
function problem(msg,again=null){
 clearNotice();retry=again
 errors.innerHTML=esc(msg)+(again?btn('retry','נסו שוב'):'')+btn('dismiss','סגירה')
}
function loading(){root.innerHTML='<main class="login">'+brand+'<h1 role="status">טוען את הלוח…</h1></main>'}
async function requestPacket(body){
 if(!navigator.onLine||!endpoint)throw new TypeError()
 const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(body),cache:'no-store',credentials:'omit'})
 if(!res.ok)throw new TypeError()
 const r=await res.json()
 if(!r.ok)throw Object.assign(Error(r.message),{answer:r})
 return r.data
}
function failure(err,again,suffix=''){
 const r=err.answer
 if(r?.code==='AUTH'){delete localStorage.session;login();problem(r.message+suffix);return}
 if(r?.code==='ROLE'){v=null;root.innerHTML='<main class="login">'+brand+btn('logout','יציאה')+'</main>';problem(r.message+suffix);return}
 if(r?.code==='CONFLICT'){v=r.data;lastUndo=null;render();problem(r.message+suffix);return}
 const msg=r?.message||(!endpoint?'החיבור למערכת טרם הופעל':'החיבור נקטע. בדקו את החיבור לרשת ואת מצב השמירה.')
 problem(msg+suffix,again)
}
function preview(){
 v=structuredClone(confirmed)
 for(const {action,data:d} of edits){
  const id=d.shift
  v.checked=false
  if(action==='assign'){v.assign[id]=d.person;v.manual[id]=!!d.person&&!d.restoreAuto}
  if(action==='note')v.meta[id.slice(0,10)]=[d.police,d.note]
  if(action==='training'){
   if(d.status==='בוטל'){delete v.tr[id];delete v.training[id]}
   else {v.tr[id]=d.person;v.training[id]=d.status}
  }
 }
 render()
 if(edits.length)notice('שומר… ('+edits.length+')')
}
function enqueue(action,data,undo){
 dlg.close()
 if(!navigator.onLine||!endpoint){problem('אין חיבור. השינוי לא נשמר.',()=>send('view'));return}
 if(!edits.length)confirmed=v
 const shift=shifts().find(s=>s.id===data.shift)
 const label={assign:'שיבוץ',note:'הערה',training:'חפיפה'}[action]+' · '+date(shift.date)+' '+desc(shift)+(data.person?' · '+name(data.person):'')
 edits.push({action,data,undo,label,id:crypto.randomUUID()})
 preview()
 if(!draining)draining=drain()
 return draining
}
async function drain(){
 try{
  while(edits.length){
   const e=edits[0]
   const packet={action:e.action,...e.data,id:e.id,token:localStorage.session,month:confirmed.month,version:confirmed.version}
   const result=await requestPacket(packet)
   confirmed=result;lastUndo=e.undo;edits.shift();preview()
  }
  notice('נשמר',lastUndo?btn('undo','ביטול'):'');return true
 }catch(err){
  const names=edits.map((e,i)=>(i+1)+'. '+e.label)
  edits.length=0;dlg.close();v=confirmed;render()
  failure(err,()=>send('view'),(err.answer?' · לא נשמרו: ':' · השמירה לא אושרה, יש לרענן ולבדוק: ')+names.join(' / '))
  return false
 }finally{draining=null}
}
async function send(action,data={},undo=null,packet=null){
 if(busy)return
 if(['assign','training','note'].includes(action))return enqueue(action,data,undo)
 busy=true;dlg.close();root.inert=true
 try{
  if(draining&&!(await draining))return
  const body=packet||{action,id:crypto.randomUUID(),token:localStorage.session,month:v?.month,version:v?.version,...data}
  if(action==='logout'&&!navigator.onLine){delete localStorage.session;login();return}
  if(v||action!=='view')notice(['view','personDetails'].includes(action)?'טוען…':'שומר…')
  let result
  try{result=await requestPacket(body)}
  catch(err){failure(err,()=>send(action,data,undo,body));return}
  clearNotice()
  if(action==='request'){login(true);return}
  if(action==='verify'){localStorage.session=result.token;loading();busy=false;return await send('view')}
  if(action==='logout'){delete localStorage.session;login();return}
  if(action==='personDetails'){
   if(result.version!==v.version){problem('הלוח התעדכן. יש לרענן לפני עריכה.',()=>send('view'));return}
   personForm(result);return
  }
  if(v?.month!==result.month||result.locked||action==='generate')lastUndo=null
  v=result
  if(action==='generate')page=1
  if(action==='check')page=0
  if(action==='view')filter=''
  render()
  if(action!=='view')notice(v.message||'נשמר')
 }finally{busy=false;root.inert=false}
}
function personForm(r){
 const x=v.people.find(p=>p.id===r.person)
 selected=x.id
 modal(x.name,form('person',pick('סטטוס','status',v.statuses,r.status)+pick('רשאי לחנוך','mentor',['כן','לא'],r.mentor)+
 field('מייל','mail',r.mail,'email','dir="ltr"')+field('טלפון','phone',r.phone,'tel','dir="ltr"')+
 (v.locked?'<p>נוכחות בחודש הנעול · '+x.presence+'%</p>':field('אחוז נוכחות','pct',x.presence,'number','min="0" max="100" required'))))
}

function nav(i){return btn('nav',icon(i)+labels[i]+(i===2&&issues().length?'<b>'+issues().length+'</b>':''),page===i?'current':'',i)}
function render(){
 const done=Object.values(v.assign).filter(Boolean).length,total=shifts().length,n=issues().length
 const state=v.locked?'נעול':v.ready?'טיוטה':'טרם הופקה טיוטה'
 const alerts=issues().some(w=>w.level!=='warn')
 const next=!v.ready?['generate','הפקת טיוטה']:alerts?['warnings','טיפול באזהרות']:!v.checked?['check','בדיקת הלוח']:['lock','נעילת הלוח']
 const status=tag(state,v.locked?'green':'blue')+tag(done+' מתוך '+total+' מאוישות',done===total?'green':'')+(n?btn('warnings',icon(2)+n+' לטיפול','alert'):tag('אין נושאים לטיפול','green'))
 const home='<section class="panel"><h2>'+esc(monthName())+' · '+state+'</h2><p>'+done+' מתוך '+total+' משמרות מאוישות, '+n+' לטיפול.</p>'+(v.locked?'השליחה תיפתח בשלב הפרסום.':btn(...next,'primary'))+'</section>'+warnings()
 const content=[()=>home,board,warnings,fair,constraints,staff,settings][page]()
 root.innerHTML='<aside>'+brand+'<p>מרחב המזכירה</p><nav>'+labels.map((x,i)=>nav(i)).join('')+'</nav><footer>'+btn('theme',icon(7)+'מראה בהיר או כהה')+btn('logout',icon(9)+'יציאה')+'</footer></aside>'+
 '<main><header class="row"><div><small>מרחב המזכירה'+(v.test?' · מצב בדיקה':'')+'</small><h1>'+['תמונת מצב','לוח תורנויות',...labels.slice(2)][page]+'</h1></div><div class="month">'+btn('prev','<span aria-label="חודש קודם">›</span>')+'<strong>'+monthName()+'</strong>'+btn('next','<span aria-label="חודש הבא">‹</span>')+'</div></header>'+
 (page?'<div class="tools">'+status+'</div>':'')+content+
 '<div class="tools">'+btn('refresh','רענון')+(v.locked?btn('unlock','ביטול נעילה'):v.ready?btn('generate','הפקה מחדש'):'')+(lastUndo&&page===1&&!edits.length?btn('undo','ביטול שינוי אחרון'):'')+'</div></main><nav class="mobile">'+[0,1,2].map(nav).join('')+btn('more',icon(6)+'עוד')+'</nav>'
}
function board(){
 if(!v.ready)return btn('generate','הפקת טיוטה','primary')
 const days={}
 for(const s of shifts()){
 const d=days[s.date]??=Array(5).fill(null)
 d[s.kind==='T'?s.place-1:({K07:2,K15:3,K23:4})[s.code]]=s
 }
 const titles=['תורן','תורן 2','כונן בוקר','כונן צהריים','כונן לילה']
 let html='<div class="row filter">'+icon(10)+'<select aria-label="סינון לפי קב״ט" id="filter">'+options([['','כל הקב״טים'],...v.people.map(p=>[p.id,p.name])],filter)+'</select>'+(lastUndo&&!edits.length&&!v.locked?btn('undo','ביטול'):'')+(v.locked?'':btn(...(issues().length?['warnings','טיפול באזהרות']:v.checked?['lock','נעילת הלוח']:['check','בדיקת הלוח']),'primary'))+'</div>'
 html+='<div class="grid" role="table" aria-label="שיבוץ חודשי"><div class="day headings" role="row">'+['תאריך',...titles].map((x,i)=>'<div role="columnheader">'+x+'<small dir="ltr">'+['','', 'שישי','7–15','15–23','23–7'][i]+'</small></div>').join('')+'</div>'
 for(const [d,slots] of Object.entries(days)){
 if(filter&&!slots.some(s=>s&&(v.assign[s.id]===filter||v.tr[s.id]===filter)))continue
 const meta=v.meta[d]||[]
 html+='<div role="row" class="day '+(new Date(d).getUTCDay()>4?'weekend':'')+'"><div role="rowheader">'+btn('note',date(d)+(meta.some(Boolean)?' • הערה':''),'date',slots.find(Boolean).id)+'</div>'
 slots.forEach((s,i)=>{
 if(!s){html+='<div role="cell" class="empty">—</div>';return}
 const id=s.id,who=v.assign[id],warn=issues().find(w=>w.shiftId===id)
 const extra=(v.manual[id]?tag('ידני','blue'):'')+(warn?tag('לטיפול','alert'):'')+(v.tr[id]?'<small>חפיפה · '+esc(name(v.tr[id]))+'</small>':'')
 html+='<div role="cell">'+btn('shift','<span class="slot">'+desc(s)+'</span><span>'+esc(name(who))+extra+'</span>','shift '+(!who?'bad':filter&&filter===who?'chosen':''),id)+'</div>'
 })
 html+='</div>'
 }
 return html+'</div>'
}
function warnings(){
 const action=issues(),info=v.issues.filter(w=>w.level==='warn'||w.level==='override'&&w.approved)
 const row=w=>'<div class="item">'+tag(w.approved?'אושר':({warn:'לידיעה',error:'חמור',override:'חריגה'})[w.level],w.approved?'green':w.level==='error'?'bad':w.level==='warn'?'blue':'alert')+esc(w.text)+(w.shiftId?btn('shift','למשמרת','',w.shiftId):w.personId?btn('person','לפרטי הסגל','',w.personId):'')+(w.level==='override'&&!w.approved?btn('approve','אישור חריגה','',w.key):'')+'</div>'
 return (action.length?'<section class="panel"><h2>לטיפול</h2>'+action.map(row).join('')+'</section>':page===2?'<p>אין נושאים לטיפול</p>':'')+
 (info.length?'<section class="panel"><h2>לידיעה</h2>'+info.map(row).join('')+'</section>':'')+
 (page===2&&v.ready&&!v.locked?btn('check','בדיקת הלוח','primary'):'')
}
function fair(){
 if(!v.fair)return 'דוח ההוגנות יוצג אחרי הפקת הטיוטה'
 function phrase(r,f){
  const b=r.balance[f.key]
  return f.name+' · '+(Math.abs(b)<.05?'בממוצע':Math.abs(b).toFixed(1)+(b>0?' מעל הממוצע':' מתחת לממוצע'))
 }
 const rows=v.fair.rows.map(r=>{
  const fields=FAIR_FIELDS.filter(f=>r.trend[f.key])
  const peak=fields.sort((a,b)=>Math.abs(r.balance[b.key])-Math.abs(r.balance[a.key]))[0]
  const size=peak?Math.abs(r.balance[peak.key]):0
  return {r,fields,peak,size,flag:!!peak&&size>peak.limit}
 }).sort((a,b)=>Number(b.flag)-Number(a.flag)||b.size-a.size)
 return '<section class="panel fairness"><h2>עומס מצטבר</h2>'+rows.map(({r,fields,peak,flag})=>
 '<details><summary><b>'+esc(r.name)+'</b><span>'+r.T+' תורנויות · '+r.K+' כוננויות</span><small class="'+(flag?'deviation':'')+'">'+(peak?phrase(r,peak):'אין נתונים')+'</small></summary>'+
 '<p>'+r.F+' בשישי · '+r.N+' לילות · '+r.W+' בסוף שבוע · '+r.hours+' שעות · '+r.wishesMet+' מתוך '+r.wishes+' העדפות</p>'+
 fields.map(f=>'<p>'+phrase(r,f)+' · '+esc(r.trend[f.key])+'</p>').join('')+'</details>').join('')+'</section>'
}
function constraintForm(){
 const min=v.month+'-01',max=shifts().at(-1).date,limit='min="'+min+'" max="'+max+'"'
 const choose=(title,k,items)=>pick(title,k,[['','בחרו'],...items],'').replace('<select ','<select required ')
 modal('הוספת אילוץ או העדפה',form('constraint',choose('קב״ט','person',active())+pick('סימון','kind',['אי אפשר','עדיף שלא','מעדיף'])+pick('היקף','scope',v.scopes)+choose('סיבה לאילוץ','reason',v.reasons)+pick('חזרה','week',[['','טווח תאריכים'],...[...'אבגדהוש'].map(x=>[x,'כל יום '+x+'׳'])])+field('מתאריך','from',min,'date',limit)+field('עד תאריך','to',min,'date',limit),'הוספה'))
}
function constraints(){
 return '<section class="panel">'+(v.locked?'':btn('newConstraint','הוספת אילוץ או העדפה','primary'))+
 (v.sent?'<h2>טרם הגישו</h2><p>'+esc(v.people.filter(p=>!p.submitted&&p.status!=='לא פעיל').map(p=>p.name).join(' · ')||'כולם הגישו')+'</p>':'')+
 (v.constraints.length?v.constraints.map(r=>{
 const carried=!r[4]&&r[2].slice(0,7)!==v.month
 return '<article><strong>'+esc(r[1])+'</strong><p>'+esc([r[4]?'כל יום '+r[4]:date(r[2])+(r[3]&&r[3]!==r[2]?' עד '+date(r[3]):''),r[8],r[9],r[10]].filter(Boolean).join(' · '))+'</p>'+
 (carried?tag('נמשך מחודש אחר','blue'):r[11]==='מזכירה'&&!v.locked?btn('remove','הסרה לחודש זה','',r[0])+(r[4]?btn('all','הסרה לתמיד','',r[0]):''):'')+'</article>'
 }).join(''):'<p>עדיין אין אילוצים או העדפות לחודש זה.</p>')+'</section>'
}

function staff(){
 return '<section class="panel"><div class="row"><h2>אנשי סגל</h2>'+btn('add','הוספת קב״ט','primary')+'</div>'+v.people.map(x=>btn('person','<strong>'+esc(x.name)+'</strong>'+esc(x.status)+' · '+x.presence+'%','item',x.id)).join('')+'</section><section class="panel"><h2>חפיפות</h2>'+Object.keys(v.tr).map(id=>btn('shift',date(id.slice(0,10))+' · '+esc(name(v.tr[id]))+' · '+esc(v.training[id]),'item',id)).join('')+'<p>אפשר לעדכן חפיפה בבחירת משמרת בלוח.</p></section>'
}
function settings(){return '<section class="panel"><h2>מועדי החודש ויעדי חפיפה</h2>'+form('settings',Object.entries(v.settings).map(([k,x])=>field(esc(k),esc(k),x,'number','min="1" max="31" required')).join(''))+btn('install','הוספה למסך הבית')+'</section>'}
function openShift(id){
 const s=shifts().find(x=>x.id===id);if(!s)return
 selected=id
 const title=date(s.date)+' · '+desc(s)
 if(v.locked)return modal(title,esc(name(v.assign[id]))+' · החודש נעול')
 const c=prepare_(v.input),j=c.sIndex[id],kind=s.kind==='K'?'כוננויות':'תורנויות'
 const candidates=c.P.map((p,i)=>{
  const own=c.S.filter(t=>v.assign[t.id]===p.id)
  const count=own.filter(t=>t.kind===s.kind).length,limit=(s.kind==='K'?c.qK:c.qT)[i]||0
  const clashes=c.prev[i].concat(own).filter(t=>t.id!==id).map(t=>t.start<=s.start?pairIssue_(t,s):pairIssue_(s,t)).filter(Boolean)
  let rank=0,reason=v.assign[id]===p.id?'משובץ כעת':'מתאים'
  if(!c.able(i,s)){rank=4;reason='לא כשיר'}
  else if(i in c.hard[j]||!c.presence[i]||clashes.includes('OVERLAP')){
   rank=3;reason=!c.presence[i]?'ללא נוכחות':clashes.includes('OVERLAP')?'חפיפת שעות':c.hard[j][i]==='ללא סיבה'?'חסום':c.hard[j][i]
  }else if(clashes.length||i in c.soft[j]){rank=2;reason=clashes.length?'משמרת צמודה':'עדיף שלא'}
  else if(count+Number(v.assign[id]!==p.id)>limit){rank=1;reason='מעבר למכסה'}
  return {p,count,limit,reason,rank}
 }).sort((a,b)=>a.rank-b.rank||a.count-b.count)
 const candidate=({p,count,limit,reason,rank})=>btn(rank?'exception':'assign','<span><b>'+esc(p.name)+'</b><small>'+kind+': '+count+' מתוך '+limit+'</small></span>'+tag(reason,rank>=3?'bad':rank?'alert':'green'),'item candidate',p.id)
 const unfit=candidates.filter(x=>x.rank===4)
 const list=candidates.filter(x=>x.rank<4).map(candidate).join('')+(unfit.length?'<details><summary>לא כשיר ('+unfit.length+')</summary>'+unfit.map(candidate).join('')+'</details>':'')

 const tr=v.input.trainees.map(p=>[p.id,p.name])
 modal(title,'<p>שיבוץ נוכחי · '+esc(name(v.assign[id]))+'</p>'+btn('clear','פינוי המשמרת')+list+(tr.length?'<h3>חפיפה</h3>'+form('training',pick('חופף','person',tr,v.tr[id])+pick('מצב','status',['מתוכנן','בוצע','בוטל'],v.training[id]),'שמירת חפיפה'):''))
}
function assign(person,confirm){
 const before=v.assign[selected]||''
 if(person===before)return dlg.close()
 const data={shift:selected,person,before,confirm}
 send('assign',data,['assign',{shift:selected,before:person,person:before,restoreAuto:!v.manual[selected],confirm:true}])
}
function hint(){modal('הוספה למסך הבית','<p>באייפון פתחו את תפריט השיתוף בדפדפן ובחרו ״הוספה למסך הבית״.</p><p>באנדרואיד פתחו את תפריט הדפדפן ובחרו ״התקנת אפליקציה״ או ״הוספה למסך הבית״.</p>')}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-a]');if(!el||busy)return
 const {a,id}=el.dataset
 const ask=(msg,fn)=>{pending=fn;modal('אישור פעולה','<p>'+esc(msg)+'</p>'+btn('yes','אישור','primary')+btn('close','ביטול'))}
 switch(a){
 case 'yes':dlg.close();pending?.();break
 case 'close':dlg.close();break
 case 'install':hint();break
 case 'back':login();break
 case 'dismiss':errors.replaceChildren();retry=null;break
 case 'retry':errors.replaceChildren();retry?.();break
 case 'newConstraint':constraintForm();break
 case 'undo':if(lastUndo)send(...lastUndo);break
 case 'nav':case 'warnings':dlg.close();if(!edits.length)clearNotice();page=a==='warnings'?2:+id;render();window.scrollTo(0,0);break
 case 'more':modal('עוד אפשרויות',labels.slice(3).map((_,i)=>nav(i+3)).join('')+btn('theme','שינוי מראה')+btn('logout','יציאה'));break
 case 'theme':document.documentElement.dataset.theme=localStorage.theme=getComputedStyle(document.documentElement).colorScheme==='dark'?'light':'dark';break
 case 'logout':send('logout');break
 case 'prev':case 'next':{
 const d=new Date(v.month+'-01');d.setUTCMonth(d.getUTCMonth()+(a==='prev'?-1:1));const m=d.toISOString().slice(0,7)
 if(m>='2027-01')send('view',{month:m});break}
 case 'refresh':send('view');break
 case 'generate':if(v.ready)ask('להפיק טיוטה מחדש? השיבוצים הידניים יישמרו ושאר השיבוצים עשויים להשתנות.',()=>send(a));else send(a);break
 case 'check':send(a);break
 case 'lock':case 'unlock':ask((a==='lock'?'לנעול':'לבטל את נעילת')+' את לוח '+monthName()+'? לא יישלחו זימונים.',()=>send(a,{confirm:true}));break
 case 'shift':openShift(id);break
 case 'approve':ask('לאשר את החריגה שסומנה?',()=>send(a,{key:id,confirm:true}));break
 case 'exception':ask('לשבץ את '+name(id)+' למרות ההתראה? שגיאה חמורה תמנע נעילה.',()=>assign(id,true));break
 case 'assign':case 'clear':assign(id,false);break
 case 'note':{selected=id;const d=id.slice(0,10),x=v.meta[d]||[]
 modal(date(d),v.locked?esc(x.join(' ')):form('note',(new Date(d).getUTCDay()===6?field('חפ״ק משטרה','police',x[0],'text','maxlength="350"'):'')+field('הערות','note',x[1],'text','maxlength="350"')));break}
 case 'add':modal('הוספת קב״ט',form('add',field('שם מלא','name')+field('מייל','mail','','email')+field('טלפון','phone','','tel')));break
 case 'person':send('personDetails',{person:id});break
 case 'all':case 'remove':ask(a==='all'?'להסיר מהחודש הזה ואילך?':'להסיר מהחודש הזה?',()=>send('remove',{row:id,all:a==='all'}));break
 }
})
document.addEventListener('change',e=>{
 if(e.target.id==='filter'){filter=e.target.value;render();$('#filter').focus()}
 if(e.target.name==='week'||e.target.name==='kind'){
 const f=e.target.form.elements
 f.from.disabled=f.to.disabled=!!f.week.value;f.reason.disabled=f.kind.value!=='אי אפשר'
 }
})
document.addEventListener('submit',e=>{
 e.preventDefault()
 const a=e.target.dataset.form,d=Object.fromEntries(new FormData(e.target))
 if(a==='request')email=d.email
 if(a==='verify')d.email=email
 if(a==='person'){if('pct' in d)d.pct=Number(d.pct);d.person=selected}
 if(a==='training'){
 d.shift=selected
 return send(a,d,[a,{shift:selected,person:v.tr[selected]||d.person,status:v.training[selected]||'בוטל'}])
 }
 if(a==='note'){
 d.shift=selected;d.police||=''
 const x=v.meta[selected.slice(0,10)]||[]
 return send(a,d,[a,{shift:selected,police:x[0]||'',note:x[1]||''}])
 }
 send(a,a==='settings'?{values:d}:d)
})
document.documentElement.dataset.theme=localStorage.theme||''
if(localStorage.session){loading();send('view')}else login()
if(!localStorage.session&&!localStorage.hint&&matchMedia('(max-width:760px)').matches){hint();localStorage.hint='seen'}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(reg=>{
 function update(){const b=$('#update');b.innerHTML=btn('update','יש עדכון, לרענן');b.onclick=()=>{navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});reg.waiting?.postMessage('refresh')}}
 if(reg.waiting)update()
 reg.onupdatefound=()=>{const worker=reg.installing;worker.onstatechange=()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)update()}}
 }).catch(()=>problem('לא ניתן לשמור את האפליקציה לשימוש ללא קליטה'))
}
