// Family pilot: existing static UI + Node 24 HTTP, Supabase REST; local SQLite for QA.
import http from 'node:http';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as legacy from './server/module303/lesson.mjs';
import * as latest from './server/module303/lesson-v2.mjs';
import { scenes as legacyScenes } from './server/module303/scenes.mjs';
import { scenes as latestScenes } from './server/module303/scenes-v2.mjs';
import { createStore } from './server/store.mjs';
import { moduleStore } from './server/module-store.mjs';
import { catalog,runtime,publicCatalog,progressSummary } from './server/catalog.mjs';
import { startDiagnostic,answerDiagnosticModule,nextDiagnosticModule } from './server/chem7/progression.mjs';
import { articles as chemArticles,referenceEntries,attachExplanation } from './server/chem7/revision.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const dbPath=resolve(process.env.DATA_PATH || join(root,'runtime','module303.sqlite'));
const store=moduleStore(await createStore(dbPath));
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const {profiles,start,submit,teacherOverride,publicQuestion}=legacy;
function contentFor(state){const content=runtime.get(state.moduleId||'module303')?.versions.get(state.contentVersion||legacy.version);if(!content)fail(409,'Невідома версія навчального блоку. Потрібна перевірка викладача.');return content}
function fresh(block=0,moduleId='module303'){const entry=runtime.get(moduleId),c=entry.current;if(entry.runtime.kind==='diagnostic')return {...startDiagnostic(c),textbookFlow:true,textbookOpened:[]};const s=start(block,c.blocks);s.contentVersion=c.version;if(moduleId!=='module303')s.moduleId=moduleId;s.cycle=randomUUID();s.queue=s.queue.map(item=>({...item,instanceId:randomUUID(),question:c.generate(item.skill,item.index)}));return s}
const getProgress=(profile,moduleId='module303')=>store.read(profile,moduleId);
const ensureProgress=(profile,moduleId='module303')=>store.init(profile,fresh(0,moduleId),runtime.get(moduleId).current.version,moduleId);
function publicState(profile,p){
 const s=p.state,c=contentFor(s),b=c.blocks[s.block],item=s.queue[0];
 const entry=runtime.get(s.moduleId||'module303'),diagnostic=s.phase==='diagnostic';
 const chemistry=entry.id==='chem-combustion-7',explanationPending=chemistry&&s.needsReview&&!!s.lastFeedback?.explanation;
 const textbookRequired=chemistry&&b.id!=='final'&&['active','not_started'].includes(s.status)&&!s.needsReview&&((s.textbookFlow&&!s.textbookOpened?.includes(s.block)&&!(diagnostic&&s.diagnosticSelected))||(diagnostic&&!s.attempts.length&&!s.textbookOpened?.includes(0)));
 return {profile,runId:s.runId||'legacy',moduleId:entry.id,moduleName:entry.title,subjectId:entry.subjectId,version:c.version,revision:p.revision,cycle:s.cycle,block:s.block,blockCount:c.blocks.length,title:diagnostic?'Вхідна діагностика':b.title,theory:diagnostic?[]:Array.isArray(b.theory)?b.theory:[b.theory].filter(Boolean),why:diagnostic?'Визначимо, що вже засвоєно, щоб пропустити знайомі блоки.':b.why||'',phase:s.phase||'practice',progress:progressSummary(s,c.blocks.length,c.blocks),sceneLabels:b.steps||[],
   scenes:diagnostic?[]:typeof c.scenes==='function'?c.scenes(b.id):c.scenes[b.id],reference:diagnostic||b.id==='final'?null:chemistry?{...c.reference,entries:referenceEntries}:c.reference,...(chemistry?{article:!diagnostic&&b.id!=='final'?chemArticles[b.id]||null:null}:{}),blockMap:c.blocks.map((x,i)=>({title:x.title,status:s.skippedBlocks?.includes(i)?'skipped':s.waivedBlocks?.includes(i)?'waived':s.completedBlocks?.includes(i)||i<s.block?'completed':i===s.block?'current':'pending'})),pendingPractice:Object.values(s.pending||{}).reduce((n,x)=>n+x,0),final:b.id==='final'&&!diagnostic,status:s.status,remaining:s.queue.length,errors:s.errors,feedback:s.lastFeedback||null,
   ...(chemistry?{textbookRequired,textbookBlock:b.id,diagnosticOptional:diagnostic&&!s.attempts.length}:{}),waived:s.waived||0,needsReview:!!s.needsReview,question:item&&!explanationPending?{...publicQuestion(item.question||c.generate(item.skill,item.index)),id:item.instanceId}:null};
}
async function session(req,res){
 const id=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('lab303='))?.slice(7);
 let s=id&&await store.session(hash(id));
 if(!s){const raw=token();s={id:hash(raw),csrf:token(),profile:null,admin_until:0,expires:Date.now()+7*86400000};await store.newSession(s);res.setHeader('Set-Cookie',`lab303=${raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${process.env.VERCEL||process.env.PUBLIC_ORIGIN?.startsWith('https:')?'; Secure':''}`)}
 return s;
}
const limited=(key,max,window=900000)=>store.limit(key,max,window);
const checkAdmin=s=>{if(s.admin_until<Date.now())fail(403,'Потрібен вхід викладача.')};
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
async function body(req){
 // Vercel may parse req.body; local Node provides the raw stream.
 if(req.body!==undefined){const text=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(Buffer.byteLength(text)>16384)fail(413,'Запит завеликий.');try{return JSON.parse(text)}catch{fail(400,'Некоректний JSON.')}}
 let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>16384)fail(413,'Запит завеликий.')}try{return JSON.parse(text)}catch{fail(400,'Некоректний JSON.')}
}
async function mutate(profile,body,kind,fn,moduleId='module303'){
 if(typeof body.requestId!=='string'||! /^[a-zA-Z0-9-]{16,80}$/.test(body.requestId))fail(400,'Потрібен ідентифікатор запиту.');
 const signature=hash(JSON.stringify({kind,questionId:body.questionId,cycle:body.cycle,revision:body.revision,answer:body.answer,...(moduleId==='module303'?{}:{moduleId})}));
   const old=await store.previous(profile,body.requestId,moduleId);
   if(old){if(old.signature!==signature)fail(409,'Ідентифікатор уже використано іншим запитом.');return publicState(profile,await getProgress(profile,moduleId))}
   const p=await getProgress(profile,moduleId);if(!p||body.revision!==p.revision||body.cycle!==p.state.cycle)fail(409,'Стан змінився. Оновіть урок.');
   const {state,event}=fn(p.state);if(p.state.runId)state.runId=p.state.runId;
   return publicState(profile,await store.commit(profile,body,kind,state,{signature,version:contentFor(p.state).version,cycle:p.state.cycle,runId:p.state.runId||'legacy',block:p.state.block,...(moduleId==='module303'?{}:{moduleId,phase:p.state.phase}),...event},signature,moduleId));
}
const allowed=new Set(['index.html','styles.css','app.js','data.js','diagnostics.js','deep-learning.js','upgrade.js','final-controls.js','subjects.js','euler-course.js','parent-tools.js','module303.js','module303-diagram.js','module303.css','platform.js','platform-model.js','platform.css','chem-diagram.js','legacy-catalog.js','textbook.mjs','textbook-view.mjs']);
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',jpg:'image/jpeg'};
export default async function handler(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
 try{
  const url=new URL(req.url,'http://localhost'),path=url.pathname;
  if(path.startsWith('/api/')){
   const s=await session(req,res);
   if(req.method==='POST'){
    const expected=process.env.PUBLIC_ORIGIN||`${process.env.VERCEL?'https':'http'}://${req.headers.host}`;
    if(req.headers.origin!==expected||req.headers['x-csrf-token']!==s.csrf||!req.headers['content-type']?.startsWith('application/json'))fail(403,'Запит не дозволено.');
   }
   if(path==='/api/session'&&req.method==='GET')return json(res,200,{csrf:s.csrf,profile:s.profile,profiles,admin:s.admin_until>Date.now()});
   if(path==='/api/catalog'&&req.method==='GET'){
    const progress=[];
    if(s.profile)for(const m of runtime.values()){try{const p=await getProgress(s.profile,m.id);progress.push({moduleId:m.id,available:true,...(p?{...progressSummary(p.state,contentFor(p.state).blocks.length,contentFor(p.state).blocks),lastActivity:await store.lastActivity(s.profile,m.id)}:{status:'not_started',percent:0,lastActivity:null})})}catch(e){if(e.status!==503)throw e;progress.push({moduleId:m.id,available:false,status:'unavailable',message:e.message})}}
    return json(res,200,{...publicCatalog(),profile:s.profile,progress});
   }
   const moduleId=url.searchParams.get('module')||'module303';if(!runtime.has(moduleId))fail(404,'Невідомий навчальний модуль.');
   if(path==='/api/profile'&&req.method==='POST'){
    const b=await body(req);if(!profiles.includes(b.profile))fail(400,'Невідомий профіль.');if(url.searchParams.get('selectOnly')==='1'){await store.updateSession(s.id,{profile:b.profile});return json(res,200,{profile:b.profile})}const p=await ensureProgress(b.profile,moduleId);await store.updateSession(s.id,{profile:b.profile});return json(res,200,publicState(b.profile,p));
   }
   if(path==='/api/admin/login'&&req.method==='POST'){
    const ip=process.env.VERCEL?req.headers['x-vercel-forwarded-for']||'unknown':req.socket.remoteAddress||'local';
    await limited('pin:'+hash(String(ip)),5);await limited('pin:global',30);
    const b=await body(req),pin=process.env.TEACHER_PIN;
    if(!pin)fail(503,'Власник ще не налаштував TEACHER_PIN на сервері.');
    if(typeof b.pin!=='string'||!timingSafeEqual(Buffer.from(hash(b.pin)),Buffer.from(hash(pin))))fail(403,'Невірний PIN.');
    await store.updateSession(s.id,{admin_until:Date.now()+15*60000});return json(res,200,{ok:true});
   }
   if(path==='/api/admin/logout'&&req.method==='POST'){await store.updateSession(s.id,{admin_until:0});return json(res,200,{ok:true})}
   if(path==='/api/admin/restart'&&req.method==='POST'){
    checkAdmin(s);const b=await body(req),target=b.moduleId||moduleId;
    if(!profiles.includes(b.profile)||!runtime.has(target))fail(400,'Оберіть профіль і модуль.');
    if(typeof b.requestId!=='string'||! /^[a-zA-Z0-9-]{16,80}$/.test(b.requestId))fail(400,'Потрібен ідентифікатор запиту.');
    const next=fresh(0,target);next.queue=[];next.counts={};next.status='not_started';next.runId=next.cycle;
    const signature=hash(JSON.stringify({kind:'restart',profile:b.profile,moduleId:target,cycle:b.cycle,revision:b.revision}));
    return json(res,200,publicState(b.profile,await store.restart(b.profile,b,next,signature,s.id,target)));
   }
   if(path==='/api/start'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'start',st=>{if(st.status!=='not_started')fail(409,'Урок уже розпочато.');const next=fresh(0,moduleId);next.cycle=st.cycle;return {state:next,event:{action:'resume_new_run'}}},moduleId));
   }
   if(path==='/api/textbook/continue'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'review',st=>{
     if(moduleId!=='chem-combustion-7'||st.needsReview||st.status!=='active'||contentFor(st).blocks[st.block].id==='final')fail(409,'Поверніться до поточного завдання.');
     let next=structuredClone(st);const direct=b.answer==='practice'&&st.phase==='diagnostic'&&!st.attempts.length;
     if(direct)next=nextDiagnosticModule({...next,counts:{}},contentFor(st));
     next.textbookOpened=[...new Set([...(st.textbookOpened||[]),st.block])];next.textbookFlow=true;next.diagnosticSelected=st.phase==='diagnostic'&&!direct;
     return {state:next,event:{action:'textbook_viewed',route:direct?'practice':st.phase,acknowledgementOnly:true,...(direct?{previousQueue:st.queue}:{})}};
    },moduleId));
   }
   if(path==='/api/admin/report'&&req.method==='GET'){
    checkAdmin(s);const report=[],cycles=new Set();for(const m of catalog.modules){if(url.searchParams.get('subject')&&m.subjectId!==url.searchParams.get('subject')||url.searchParams.get('moduleFilter')&&m.id!==url.searchParams.get('moduleFilter'))continue;if(m.storage==='local'){if(url.searchParams.get('subject')||url.searchParams.get('moduleFilter'))report.push({profile:'—',moduleId:m.id,moduleName:m.title,current:null,history:[],local:true,error:'Локальний модуль: серверної історії та поділу A/S/V немає.'});continue}for(const profile of profiles){if(url.searchParams.get('profile')&&profile!==url.searchParams.get('profile'))continue;try{const p=await getProgress(profile,m.id);report.push({profile,moduleId:m.id,moduleName:m.title,subjectId:m.subjectId,current:p?publicState(profile,p):null,history:await store.history(profile,m.id)})}catch(e){if(e.status!==503)throw e;report.push({profile,moduleId:m.id,moduleName:m.title,error:e.message,current:null,history:[]})}}}for(const item of report){for(const event of item.history)cycles.add(event.payload.runId||'legacy');if(item.current)cycles.add(item.current.runId);if(url.searchParams.get('cycle'))item.history=item.history.filter(e=>(e.payload.runId||'legacy')===url.searchParams.get('cycle'))}return json(res,200,{report,cycles:[...cycles],subjects:catalog.subjects,modules:catalog.modules.map(m=>({id:m.id,title:m.title,subjectId:m.subjectId,storage:m.storage}))});
   }
   if(path==='/api/admin/override'&&req.method==='POST'){
    checkAdmin(s);const b=await body(req);if(!profiles.includes(b.profile))fail(400,'Невідомий профіль.');
    const target=b.moduleId||moduleId;if(!runtime.has(target))fail(404,'Невідомий модуль.');const result=await mutate(b.profile,b,'override',st=>({state:teacherOverride(st,true),event:{teacherSession:s.id,waived:st.queue,attempts:st.attempts}}),target);return json(res,200,result);
   }
   if(path==='/api/state'&&req.method==='GET'){if(!s.profile)fail(403,'Оберіть профіль.');return json(res,200,publicState(s.profile,await ensureProgress(s.profile,moduleId)))}
   if(path==='/api/answer'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');await limited('answer:'+s.id,120,60000);const b=await body(req);
    const result=await mutate(s.profile,b,'answer',st=>{
     const item=st.queue[0];if(st.status!=='active'||!item||b.questionId!==item.instanceId)fail(409,'Це не поточне завдання.');
     if(st.needsReview)fail(409,'Спочатку перегляньте пояснення після серії помилок.');
     const c=contentFor(st),q=c.generate(item.skill,item.index);
     // JSONB may reorder object keys; compare all values and array order, not JSON text.
     if(item.question&&!isDeepStrictEqual(item.question,q))fail(409,'Версія завдання змінилася. Потрібна перевірка викладача.');
     if(!(['string','number'].includes(typeof b.answer)||(Array.isArray(b.answer)&&b.answer.length<=8&&b.answer.every(x=>['string','number'].includes(typeof x)))))fail(400,'Некоректна відповідь.');
     const normalize=x=>typeof x==='string'?x.trim().replace(',','.'):x;
     const answer=c.version===latest.version&&q.mode!=='multi_select'?(Array.isArray(b.answer)?b.answer.map(normalize):normalize(b.answer)):b.answer;
     const next=runtime.get(moduleId).runtime.kind==='diagnostic'?answerDiagnosticModule(st,answer,b.requestId,c):submit(st,answer,b.requestId,c.generate,c.grade);next.contentVersion=c.version;next.queue=next.queue.map(x=>({...x,instanceId:x.instanceId===item.instanceId||!x.instanceId?randomUUID():x.instanceId,question:x.question||c.generate(x.skill,x.index)}));
     next.needsReview=!!next.lastFeedback?.review;
     next.lastFeedback={...(next.lastFeedback||{}),correct:next.attempts.at(-1).correct,message:q.feedback,added:next.lastFeedback?.added||0,review:next.lastFeedback?.review||false};
     if(moduleId==='chem-combustion-7')attachExplanation(next,item.question||q,b.answer,item.instanceId,c,item.sourceSkill||item.skill);
     return {state:next,event:{instanceId:item.instanceId,question:publicQuestion(q),attempt:next.attempts.at(-1),submittedAnswer:b.answer,remaining:next.queue.length,errors:next.errors,...(moduleId==='chem-combustion-7'?{explanation:next.lastFeedback.explanation}:{})}};
    },moduleId);return json(res,200,result);
   }
   if(path==='/api/explanation/open'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'review',st=>{if(moduleId!=='chem-combustion-7'||!st.needsReview||!st.lastFeedback?.explanation||b.questionId!==st.lastFeedback.explanationFor)fail(409,'Цей розбір не очікує перегляду.');return {state:{...st,lastFeedback:{...st.lastFeedback,explanationOpened:true}},event:{action:'explanation_opened',questionId:b.questionId,remaining:st.queue.length}}},moduleId));
   }
   if(path==='/api/review'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'review',st=>{if(!['active','passed'].includes(st.status)||!st.needsReview)fail(409,'Перегляд не потрібен.');const detailed=moduleId==='chem-combustion-7'&&st.lastFeedback?.explanation;if(detailed&&(!st.lastFeedback.explanationOpened||b.questionId!==st.lastFeedback.explanationFor))fail(409,'Спочатку розкрийте поточний розбір помилки.');return {state:{...st,needsReview:false,...(st.phase==='diagnostic'||st.errorsBySkill?{streak:0}:{})},event:{errors:st.errors,remaining:st.queue.length,...(detailed?{action:'explanation_acknowledged',questionId:b.questionId,acknowledgementOnly:true}:{})}}},moduleId));
   }
   if(path==='/api/next'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'advance',st=>{if(!['passed','teacher_override'].includes(st.status)||st.queue.length||st.needsReview&&st.status!=='teacher_override'||st.block===contentFor(st).blocks.length-1)fail(409,'Спочатку завершіть поточний блок і перегляньте пояснення.');const next=runtime.get(moduleId).runtime.kind==='diagnostic'?nextDiagnosticModule(st,contentFor(st)):fresh(st.block+1,moduleId);if(moduleId==='chem-combustion-7')next.textbookFlow=true;return {state:next,event:{from:st.block,to:next.block,nextVersion:next.contentVersion,skippedBlocks:next.skippedBlocks||[]}}},moduleId));
   }
   fail(404,'Такої операції немає.');
  }
  if(req.method!=='GET'&&req.method!=='HEAD')fail(405,'Метод не дозволено.');
  const file=path==='/'?'index.html':path.slice(1);
  if(!allowed.has(file)&&! /^assets\/[a-zA-Z0-9_-]+\.(png|jpg)$/.test(file))fail(404,'Файл не знайдено.');
  const bytes=await readFile(join(root,file));res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(req.method==='HEAD'?undefined:bytes);
 }catch(e){if(!e.status&&e.code!=='ENOENT')console.error('Request failed:',e.message);json(res,e.status||(e.code==='ENOENT'?404:500),{error:e.status?e.message:e.code==='ENOENT'?'Файл не знайдено.':'Помилка сервера. Спробуйте оновити сторінку.'})}
}
if(!process.env.VERCEL&&process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const server=http.createServer(handler);
 server.listen(Number(process.env.PORT||3030),process.env.HOST||'127.0.0.1',()=>console.log(`Module303 preview: http://${process.env.HOST||'127.0.0.1'}:${server.address().port}`));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>{store.close();process.exit()}));
}
