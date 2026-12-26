'use strict'
const endpoint='' // כתובת הפריסה לאחר אישור הביקורת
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
const notice=(msg,action='')=>feedback.innerHTML=esc(msg)+action
const modal=(title,body)=>{dlg.innerHTML='<div class="row"><h2 id="dt">'+esc(title)+'</h2>'+btn('close',icon(8)+'<span>סגירה</span>')+'</div>'+body;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
const date=d=>'אבגדהוש'[new Date(d).getUTCDay()]+'׳ '+shortDate_(d)
const monthName=()=>new Intl.DateTimeFormat('he',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v.month+'-01'))
const name=id=>v.people.find(p=>p.id===id)?.name||'פנוי'
const shifts=()=>buildShifts(v.input)
const desc=s=>s.code==='T07'?'תורן '+(s.place===1?'דרום':'צפון'):s.label.replaceAll(':00','').replace('-','–').replace(/[0-9]+–[0-9]+/,t=>'\u2066'+t+'\u2069')
const active=()=>v.people.filter(x=>x.status!=='לא פעיל').map(x=>[x.id,x.name])
const issues=()=>v.issues.filter(w=>!w.approved)
function login(code=false){
 v=null;lastUndo=retry=pending=null;page=0;filter='';dlg.innerHTML='';dlg.close()
 root.innerHTML='<main class="login">'+brand+'<h1>'+(code?'קוד כניסה':'כניסה למערכת')+'</h1><p>'+(code?'אם הכתובת מורשית, יישלח קוד בן שש ספרות. הקוד תקף לעשר דקות.':'הזינו את כתובת המייל שלכם לקבלת קוד חד־פעמי.')+'</p>'+
 (code?form('verify',field('קוד','code','','text','required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"'),'כניסה')+btn('back','חזרה למייל'):
 form('request',field('כתובת מייל','email',email,'email','required autocomplete="email" dir="ltr"'),'שלחו לי קוד'))+
 '<p>המכשיר יזכור את הכניסה למשך 90 יום. במכשיר משותף יש לצאת בסיום.</p></main>'
}
async function send(action,data={},undo=null,packet=null){
 if(busy)return
 const body=packet||{action,id:crypto.randomUUID(),token:localStorage.session,month:v?.month,version:v?.version,...data}
 if(!navigator.onLine||!endpoint){dlg.close();if(action==='logout'){delete localStorage.session;login();return}notice(!endpoint?'החיבור למערכת טרם הופעל':'אין קליטה. אפשר לשמור לאחר החיבור מחדש.');return}
 const old=v
 busy=true;dlg.close();root.inert=true
 if(action==='assign'){v={...v,assign:{...v.assign,[data.shift]:data.person}};render()}
 notice(action==='view'?'טוען…':'שומר…')
 try{
 const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(body),cache:'no-store',credentials:'omit'})
 const r=await res.json()
 if(!r.ok){
 if(r.code==='AUTH'||r.code==='ROLE'){delete localStorage.session;login();notice(r.message);return}
 if(r.code==='CONFLICT'){v=r.data;lastUndo=null;render();notice(r.message+' • מוצג המצב העדכני');return}
 throw Error(r.message)
 }
 notice('')
 if(action==='request'){login(true);return}
 if(action==='verify'){localStorage.session=r.data.token;busy=false;return await send('view')}
 if(action==='logout'){delete localStorage.session;login();return}
 v=r.data;lastUndo=undo;retry=null
 if(action==='generate')page=1
 if(action==='check')page=0
 if(action==='view')filter=''
 render()
 if(action!=='view')notice(v.message||'נשמר',undo?btn('undo','ביטול'):'')
 }catch(err){
 v=old;if(v)render()
 retry=()=>send(action,data,undo,body)
 notice(err instanceof TypeError?'החיבור נקטע. יש לבדוק את מצב השמירה.':err.message,btn('retry','נסו שוב')+(v?btn('refresh','רענון'):''))
 }finally{busy=false;root.inert=false}
}
function nav(i){return btn('nav',icon(i)+labels[i]+(i===2&&issues().length?'<b>'+issues().length+'</b>':''),page===i?'current':'',i)}
function render(){
 const done=Object.values(v.assign).filter(Boolean).length,total=shifts().length,n=issues().length
 const state=v.locked?'נעול':v.ready?'טיוטה':'טרם הופקה טיוטה'
 const alerts=issues().some(w=>w.level!=='warn')
 const next=!v.ready?['generate','הפקת טיוטה']:alerts||n&&!v.checked&&page===0&&!v.reviewed?['warnings','טיפול באזהרות']:!v.checked?['check','בדיקת הלוח']:['lock','נעילת הלוח']
 const status=tag(state,v.locked?'green':'blue')+tag(done+' מתוך '+total+' מאוישות',done===total?'green':'')+btn('warnings',icon(2)+n+' לטיפול','alert')
 const home='<section class="panel"><h2>'+esc(monthName())+' · '+state+'</h2><p>'+done+' מתוך '+total+' משמרות מאוישות, '+n+' לטיפול.</p>'+(v.locked?'השליחה תיפתח בשלב הפרסום.':btn(...next,'primary'))+'</section>'+warnings()
 const content=[()=>home,board,warnings,fair,constraints,staff,settings][page]()
 root.innerHTML='<aside>'+brand+'<p>מרחב המזכירה</p><nav>'+labels.map((x,i)=>nav(i)).join('')+'</nav><footer>'+btn('theme',icon(7)+'מראה בהיר או כהה')+btn('logout',icon(9)+'יציאה')+'</footer></aside>'+
 '<main><header class="row"><div><small>מרחב המזכירה'+(v.test?' · מצב בדיקה':'')+'</small><h1>'+['תמונת מצב','לוח תורנויות',...labels.slice(2)][page]+'</h1></div><div class="month">'+btn('prev','<span aria-label="חודש קודם">›</span>')+'<strong>'+monthName()+'</strong>'+btn('next','<span aria-label="חודש הבא">‹</span>')+'</div></header>'+
 (page?'<div class="tools">'+status+'</div>':'')+content+
 '<div class="tools">'+btn('refresh','רענון')+(v.locked?btn('unlock','ביטול נעילה'):v.ready?btn('generate','הפקה מחדש'):'')+(lastUndo?btn('undo','ביטול שינוי אחרון'):'')+'</div></main><nav class="mobile">'+[0,1,2].map(nav).join('')+btn('more',icon(6)+'עוד')+'</nav>'
}
function board(){
 if(!v.ready)return btn('generate','הפקת טיוטה','primary')
 const days={}
 for(const s of shifts()){
 const d=days[s.date]??=Array(5).fill(null)
 d[s.kind==='T'?s.place-1:({K07:2,K15:3,K23:4})[s.code]]=s
 }
 const titles=['תורן','תורן 2','כונן בוקר','כונן צהריים','כונן לילה']
 let html='<div class="row filter">'+icon(10)+'<select aria-label="סינון לפי קב״ט" id="filter">'+options([['','כל הקב״טים'],...v.people.map(p=>[p.id,p.name])],filter)+'</select>'+(v.locked?'':btn(v.checked?'lock':'check',v.checked?'נעילת הלוח':'בדיקת הלוח','primary'))+'</div>'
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
 return '<section class="panel"><h2>נושאים לטיפול</h2>'+(!v.issues.length?'<p>אין אזהרות</p>':'')+v.issues.map(w=>'<div class="item">'+tag(w.approved?'אושר':({warn:'התראה',error:'חמור',override:'חריגה'})[w.level],w.approved?'green':w.level==='error'?'bad':'alert')+esc(w.text)+(w.shiftId?btn('shift','למשמרת','',w.shiftId):w.personId?btn('person','לפרטי הסגל','',w.personId):'')+(w.level==='override'&&!w.approved?btn('approve','אישור חריגה','',w.key):'')+'</div>').join('')+'</section>'+(page===2&&v.ready&&!v.locked?btn('check','בדיקת הלוח','primary'):'')
}
function fair(){
 if(!v.fair)return 'דוח ההוגנות יוצג אחרי הפקת הטיוטה'
 return '<section class="panel"><h2>עומס מול הממוצע המצטבר</h2>'+v.fair.rows.map(r=>'<article><strong>'+esc(r.name)+'</strong><p>'+r.T+' תורנויות · '+r.K+' כוננויות · '+r.hours+' שעות · '+r.wishesMet+' מתוך '+r.wishes+' העדפות</p><div class="tools">'+FAIR_FIELDS.filter(f=>r.trend[f.key]).map(f=>{const b=r.balance[f.key];return tag(f.name+' '+(Math.abs(b)<.05?'בממוצע':Math.abs(b).toFixed(1)+(b>0?' מעל':' מתחת'))+' · '+r.trend[f.key],Math.abs(b)>2?'alert':'green')}).join('')+'</div></article>').join('')+'</section>'
}
function constraints(){
 const min=v.month+'-01',max=shifts().at(-1).date,limit='min="'+min+'" max="'+max+'"'
 return '<section class="panel"><h2>טרם הגישו</h2><p>'+esc(v.people.filter(p=>!p.submitted&&p.status!=='לא פעיל').map(p=>p.name).join(' · ')||'כולם הגישו')+'</p>'+
 (v.locked?'':form('constraint',pick('קב״ט','person',active())+pick('סימון','kind',['אי אפשר','עדיף שלא','מעדיף'])+pick('היקף','scope',v.scopes)+pick('סיבה לאילוץ','reason',v.reasons)+pick('חזרה','week',[['','טווח תאריכים'],...'אבגדהוש'].map(x=>typeof x==='string'?[x,'כל יום '+x+'׳']:x))+field('מתאריך','from',min,'date',limit)+field('עד תאריך','to',min,'date',limit),'הוספה'))+
 v.constraints.map(r=>'<article>'+esc([r[1],r[4]?'כל יום '+r[4]:date(r[2])+' עד '+date(r[3]||r[2]),r[8],r[9],r[10]].filter(Boolean).join(' · '))+(r[11]==='מזכירה'&&!v.locked?btn('remove','הסרה לחודש זה','',r[0])+(r[4]?btn('all','הסרה לתמיד','',r[0]):''):'')+'</article>').join('')+'</section>'
}
function staff(){
 return '<section class="panel"><div class="row"><h2>אנשי סגל</h2>'+(v.locked?'':btn('add','הוספת קב״ט','primary'))+'</div>'+v.people.map(x=>btn('person','<strong>'+esc(x.name)+'</strong>'+esc(x.status)+' · '+x.presence+'%','item',x.id)).join('')+'</section><section class="panel"><h2>חפיפות</h2>'+Object.keys(v.tr).map(id=>btn('shift',date(id.slice(0,10))+' · '+esc(name(v.tr[id]))+' · '+esc(v.training[id]),'item',id)).join('')+'<p>אפשר לעדכן חפיפה בבחירת משמרת בלוח.</p></section>'
}
function settings(){return '<section class="panel"><h2>מועדי החודש ויעדי חפיפה</h2>'+form('settings',Object.entries(v.settings).map(([k,x])=>field(esc(k),esc(k),x,'number','min="1" max="31" required')).join(''))+btn('install','הוספה למסך הבית')+'</section>'}
function openShift(id){
 const s=shifts().find(x=>x.id===id);if(!s)return
 selected=id
 const title=date(s.date)+' · '+desc(s)
 if(v.locked)return modal(title,esc(name(v.assign[id]))+' · החודש נעול')
 const candidates=v.input.people.map(p=>{
 const count=Object.values(v.assign).filter(x=>x===p.id).length
 const alerts=checkSchedule(v.input,{...v.assign,[id]:p.id},v.tr).filter(w=>w.personId===p.id&&w.shiftId===id)
 const reason=alerts.find(w=>w.level==='error')||alerts.find(w=>w.level==='override')||alerts[0]
 return {p,count,reason}
 }).sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||a.count-b.count)
 const tr=v.input.trainees.map(p=>[p.id,p.name])
 modal(title,'<p>שיבוץ נוכחי · '+esc(name(v.assign[id]))+'</p>'+btn('clear','פינוי המשמרת')+candidates.map(({p,count,reason})=>btn(reason?'exception':'assign','<b>'+esc(p.name)+'</b>'+count+' משמרות '+(reason?tag(reason.text,'alert'):tag('מתאים','green')),'item',p.id)).join('')+(tr.length?'<h3>חפיפה</h3>'+form('training',pick('חופף','person',tr,v.tr[id])+pick('מצב','status',['מתוכנן','בוצע','בוטל'],v.training[id]),'שמירת חפיפה'):''))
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
 case 'retry':retry?.();break
 case 'undo':if(lastUndo)send(...lastUndo);break
 case 'nav':case 'warnings':dlg.close();page=a==='warnings'?2:+id;render();window.scrollTo(0,0);break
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
 case 'person':{const x=v.people.find(p=>p.id===id);selected=id
 modal(x.name,v.locked?'החודש נעול':form('person',pick('סטטוס','status',v.statuses,x.status)+pick('רשאי לחנוך','mentor',['כן','לא'],x.mentor)+field('אחוז נוכחות','pct',x.presence,'number','min="0" max="100" required')));break}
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
 if(a==='person'){d.pct=Number(d.pct);d.person=selected}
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
login();if(localStorage.session)send('view')
if(!localStorage.hint&&matchMedia('(max-width:760px)').matches){hint();localStorage.hint='seen'}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(reg=>{
 function update(){const b=$('#update');b.innerHTML=btn('update','יש עדכון, לרענן');b.onclick=()=>{navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});reg.waiting?.postMessage('refresh')}}
 if(reg.waiting)update()
 reg.onupdatefound=()=>{const worker=reg.installing;worker.onstatechange=()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)update()}}
 }).catch(()=>notice('לא ניתן לשמור את האפליקציה לשימוש ללא קליטה'))
}
