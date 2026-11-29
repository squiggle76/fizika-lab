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

const root=dirname(fileURLToPath(import.meta.url));
const dbPath=resolve(process.env.DATA_PATH || join(root,'runtime','module303.sqlite'));
const store=await createStore(dbPath);
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const {profiles,start,submit,teacherOverride,publicQuestion}=legacy;
const contents=new Map([[legacy.version,{...legacy,scenes:legacyScenes}],[latest.version,{...latest,scenes:latestScenes}]]);
function contentFor(state){const content=contents.get(state.contentVersion||legacy.version);if(!content)fail(409,'Невідома версія навчального блоку. Потрібна перевірка викладача.');return content}
function fresh(block=0){const s=start(block,latest.blocks);s.contentVersion=latest.version;s.cycle=randomUUID();s.queue=s.queue.map(item=>({...item,instanceId:randomUUID(),question:latest.generate(item.skill,item.index)}));return s}
const getProgress=profile=>store.read(profile);
const ensureProgress=profile=>store.init(profile,fresh(),latest.version);
function publicState(profile,p){
 const s=p.state,c=contentFor(s),b=c.blocks[s.block],item=s.queue[0];
 return {profile,version:c.version,revision:p.revision,cycle:s.cycle,block:s.block,blockCount:c.blocks.length,title:b.title,theory:b.theory,
   scenes:c.scenes[b.id],final:b.id==='final',status:s.status,remaining:s.queue.length,errors:s.errors,feedback:s.lastFeedback||null,
   waived:s.waived||0,needsReview:!!s.needsReview,question:item?{...publicQuestion(item.question||c.generate(item.skill,item.index)),id:item.instanceId}:null};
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
async function mutate(profile,body,kind,fn){
 if(typeof body.requestId!=='string'||! /^[a-zA-Z0-9-]{16,80}$/.test(body.requestId))fail(400,'Потрібен ідентифікатор запиту.');
 const signature=hash(JSON.stringify({kind,questionId:body.questionId,cycle:body.cycle,revision:body.revision,answer:body.answer}));
   const old=await store.previous(profile,body.requestId);
   if(old){if(old.signature!==signature)fail(409,'Ідентифікатор уже використано іншим запитом.');return publicState(profile,await getProgress(profile))}
   const p=await getProgress(profile);if(!p||body.revision!==p.revision||body.cycle!==p.state.cycle)fail(409,'Стан змінився. Оновіть урок.');
   const {state,event}=fn(p.state);
   return publicState(profile,await store.commit(profile,body,kind,state,{signature,version:contentFor(p.state).version,cycle:p.state.cycle,block:p.state.block,...event},signature));
}
const allowed=new Set(['index.html','styles.css','app.js','data.js','diagnostics.js','deep-learning.js','upgrade.js','final-controls.js','subjects.js','euler-course.js','parent-tools.js','module303.js','module303-diagram.js','module303.css']);
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',jpg:'image/jpeg'};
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
   if(path==='/api/profile'&&req.method==='POST'){
    const b=await body(req);if(!profiles.includes(b.profile))fail(400,'Невідомий профіль.');const p=await ensureProgress(b.profile);await store.updateSession(s.id,{profile:b.profile});return json(res,200,publicState(b.profile,p));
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
   if(path==='/api/admin/report'&&req.method==='GET'){
    checkAdmin(s);const report=await Promise.all(profiles.map(async profile=>{const p=await getProgress(profile);return {profile,current:p?publicState(profile,p):null,history:await store.history(profile)}}));return json(res,200,{report});
   }
   if(path==='/api/admin/override'&&req.method==='POST'){
    checkAdmin(s);const b=await body(req);if(!profiles.includes(b.profile))fail(400,'Невідомий профіль.');
    const result=await mutate(b.profile,b,'override',st=>({state:teacherOverride(st,true),event:{teacherSession:s.id,waived:st.queue,attempts:st.attempts}}));return json(res,200,result);
   }
   if(path==='/api/state'&&req.method==='GET'){if(!s.profile)fail(403,'Оберіть профіль.');return json(res,200,publicState(s.profile,await ensureProgress(s.profile)))}
   if(path==='/api/answer'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');await limited('answer:'+s.id,120,60000);const b=await body(req);
    const result=await mutate(s.profile,b,'answer',st=>{
     const item=st.queue[0];if(st.status!=='active'||!item||b.questionId!==item.instanceId)fail(409,'Це не поточне завдання.');
     if(st.needsReview)fail(409,'Спочатку перегляньте пояснення після п’ятої помилки.');
     const c=contentFor(st),q=c.generate(item.skill,item.index);
     // JSONB may reorder object keys; compare all values and array order, not JSON text.
     if(item.question&&!isDeepStrictEqual(item.question,q))fail(409,'Версія завдання змінилася. Потрібна перевірка викладача.');
     if(!(['string','number'].includes(typeof b.answer)||(Array.isArray(b.answer)&&b.answer.length<=8&&b.answer.every(x=>['string','number'].includes(typeof x)))))fail(400,'Некоректна відповідь.');
     const normalize=x=>typeof x==='string'?x.trim().replace(',','.'):x;
     const answer=c.version===latest.version&&q.mode!=='multi_select'?(Array.isArray(b.answer)?b.answer.map(normalize):normalize(b.answer)):b.answer;
     const next=submit(st,answer,b.requestId,c.generate,c.grade);next.contentVersion=c.version;next.queue=next.queue.map(x=>({...x,instanceId:x.instanceId===item.instanceId||!x.instanceId?randomUUID():x.instanceId,question:x.question||c.generate(x.skill,x.index)}));
     next.needsReview=!!next.lastFeedback?.review;
     next.lastFeedback={...(next.lastFeedback||{}),correct:next.attempts.at(-1).correct,message:q.feedback,added:next.lastFeedback?.added||0,review:next.lastFeedback?.review||false};
     return {state:next,event:{instanceId:item.instanceId,question:publicQuestion(q),attempt:next.attempts.at(-1),submittedAnswer:b.answer,remaining:next.queue.length,errors:next.errors}};
    });return json(res,200,result);
   }
   if(path==='/api/review'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'review',st=>{if(st.status!=='active'||!st.needsReview)fail(409,'Перегляд не потрібен.');return {state:{...st,needsReview:false},event:{errors:st.errors,remaining:st.queue.length}}}));
   }
   if(path==='/api/next'&&req.method==='POST'){
    if(!s.profile)fail(403,'Оберіть профіль.');const b=await body(req);
    return json(res,200,await mutate(s.profile,b,'advance',st=>{if(!['passed','teacher_override'].includes(st.status)||st.queue.length||st.block===contentFor(st).blocks.length-1)fail(409,'Спочатку завершіть поточний блок.');return {state:fresh(st.block+1),event:{from:st.block,to:st.block+1,nextVersion:latest.version}}}));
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
