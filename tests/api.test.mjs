import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { generate,start } from '../server/module303/lesson.mjs';
import { generate as generateV2 } from '../server/module303/lesson-v2.mjs';
import { diagram,arcPath } from '../module303-diagram.js';

// Persisted pre-upgrade state intentionally has no contentVersion field.
function seedLegacy(path){const db=new DatabaseSync(path),state=start();state.cycle=randomUUID();state.queue=state.queue.map(x=>({...x,instanceId:randomUUID(),question:generate(x.skill,x.index)}));db.prepare('INSERT INTO progress VALUES(?,?,?)').run('A',0,JSON.stringify(state));db.prepare('INSERT INTO events(profile,request_id,kind,at,payload) VALUES(?,?,?,?,?)').run('A',state.cycle,'start',new Date().toISOString(),JSON.stringify({version:'303.1',cycle:state.cycle}));db.close()}

test('JSONB key ordering preserves question identity; actual changes remain blocked',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'module303-jsonb-')),dbPath=join(dir,'test.sqlite');
 const proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,VERCEL:'',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',DATA_PATH:dbPath,PORT:'0',PUBLIC_ORIGIN:''},stdio:['ignore','pipe','pipe']});
 let origin,out='';
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server did not start')),10000);proc.stdout.on('data',chunk=>{out+=chunk;if(out.includes('Module303 preview:')){origin=out.match(/http:\/\/[^\s]+/)[0];clearTimeout(timer);resolve()}});proc.once('exit',code=>{clearTimeout(timer);reject(Error('server exited '+code))})});
  seedLegacy(dbPath);
  const res=await fetch(origin+'/api/session'),session=await res.json(),cookie=res.headers.get('set-cookie').split(';')[0];
  const call=async(path,data)=>{const r=await fetch(origin+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,...(data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrf})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()}};
  let state=(await call('profile',{profile:'A'})).body;
  const originalId=state.question.id,originalCycle=state.cycle;
  const db=new DatabaseSync(dbPath);
  try{
   const reorder=v=>Array.isArray(v)?v.map(reorder):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).reverse().map(k=>[k,reorder(v[k])])):v;
   const snapshot=()=>JSON.parse(db.prepare("SELECT state FROM progress WHERE profile='A'").get().state);
   const persist=s=>db.prepare("UPDATE progress SET revision=revision+1,state=? WHERE profile='A'").run(JSON.stringify(s));
   persist(reorder(snapshot()));
   state=(await call('state')).body;
   assert.equal(state.question.id,originalId);assert.equal(state.cycle,originalCycle);assert.equal(state.version,'303.1');
   const reply=await call('answer',{revision:state.revision,cycle:state.cycle,questionId:state.question.id,answer:'3',requestId:randomUUID()});
   assert.equal(reply.status,200,JSON.stringify(reply.body));state=reply.body;
   assert.equal(state.feedback.correct,true);assert.equal(state.remaining,1);
   const baseline=snapshot();
   for(const change of [q=>q.answer='yes-changed',q=>q.id='recognize:999',q=>q.diagram.points.A=999,q=>q.diagram.edges.reverse(),q=>q.extra='unexpected']){
    const changed=structuredClone(baseline);change(changed.queue[0].question);persist(changed);state=(await call('state')).body;
    const bad=await call('answer',{revision:state.revision,cycle:state.cycle,questionId:state.question.id,answer:'yes',requestId:randomUUID()});
    assert.equal(bad.status,409);assert.match(bad.body.error,/Версія завдання/);
    assert.equal(db.prepare("SELECT count(*) n FROM events WHERE kind='answer'").get().n,1);
   }
   persist(reorder(baseline));state=(await call('state')).body;
   const second=await call('answer',{revision:state.revision,cycle:state.cycle,questionId:state.question.id,answer:'yes',requestId:randomUUID()});
   assert.equal(second.status,200);assert.equal(second.body.status,'passed');assert.equal(second.body.remaining,0);
   assert.equal(db.prepare("SELECT count(*) n FROM events WHERE kind='answer'").get().n,2);
  }finally{db.close()}
 }finally{if(proc.exitCode===null){const exited=once(proc,'exit');proc.kill();await exited}}
});

test('HTTP integration: sessions, grading, persistence, atomic history, profiles and teacher',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'module303-test-')),dbPath=join(dir,'test.sqlite'),pin=randomUUID();
 let proc,origin;
 async function launch(){
  proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,VERCEL:'',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',TEACHER_PIN:pin,DATA_PATH:dbPath,PORT:'0',PUBLIC_ORIGIN:''},stdio:['ignore','pipe','pipe']});
  let out='';await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server did not start')),10000);proc.stdout.on('data',chunk=>{out+=chunk;if(out.includes('Module303 preview:')){origin=out.match(/http:\/\/[^\s]+/)[0];clearTimeout(timer);resolve()}});proc.once('exit',code=>{clearTimeout(timer);reject(Error('server exited '+code))})});
 }
 async function stop(){const exited=once(proc,'exit');proc.kill();await exited}
 async function client(){
  const res=await fetch(origin+'/api/session'),s=await res.json(),cookie=res.headers.get('set-cookie').split(';')[0];
  return {s,cookie,async call(path,data,method){const r=await fetch(origin+'/api/'+path,{method:method||(data===undefined?'GET':'POST'),headers:{Cookie:cookie,Origin:origin,...(data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':s.csrf})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()}}};
 }
 const meta=s=>({revision:s.revision,cycle:s.cycle,requestId:randomUUID()});
 const answerFor=s=>{for(let i=0;i<500;i++){const q=(s.version==='303.2'?generateV2:generate)(s.question.skill,i);if(q.prompt===s.question.prompt&&JSON.stringify(q.diagram)===JSON.stringify(s.question.diagram))return q.answer}throw Error('instance not found')};
 await launch();
 try{
  seedLegacy(dbPath);
  const a=await client();assert.equal((await a.call('state')).status,403);
  let state=(await a.call('profile',{profile:'A'})).body;assert.equal(state.remaining,2);assert(!('answer' in state.question));assert(!('feedback' in state.question));
  const original=state.question.id;assert.equal((await a.call('admin/report')).status,403);assert.equal((await a.call('admin/override',{profile:'A',...meta(state)})).status,403);
  assert.equal((await a.call('next',meta(state))).status,409);
  assert.equal((await a.call('reset',{})).status,404);assert.equal((await a.call('state',undefined,'DELETE')).status,404);
  const badOrigin=await fetch(origin+'/api/profile',{method:'POST',headers:{Cookie:a.cookie,Origin:'https://evil.invalid','Content-Type':'application/json','X-CSRF-Token':a.s.csrf},body:'{"profile":"A"}'});assert.equal(badOrigin.status,403);
  const badCsrf=await fetch(origin+'/api/profile',{method:'POST',headers:{Cookie:a.cookie,Origin:origin,'Content-Type':'application/json'},body:'{"profile":"A"}'});assert.equal(badCsrf.status,403);
  for(const path of ['/server/module303/lesson.mjs','/server/supabase.sql','/server.mjs','/.env','/.git/config','/runtime/module303.sqlite'])assert.equal((await fetch(origin+path)).status,404,path);
  for(const path of ['/','/module303.js','/module303-diagram.js','/styles.css','/assets/euler-source-1.png'])assert.equal((await fetch(origin+path)).status,200,path);
  const req={...meta(state),questionId:state.question.id,answer:'wrong'};
  const duplicates=await Promise.all([a.call('answer',req),a.call('answer',req)]);assert(duplicates.every(x=>x.status===200));state=duplicates[0].body;assert.equal(state.revision,1);assert.equal(state.errors,1);assert.equal(state.remaining,2);
  assert.equal((await a.call('answer',{...req,answer:'changed'})).status,409);
  assert.equal((await a.call('answer',{...meta(state),questionId:original,answer:3})).status,409);
  // First wrong attempt already counted; errors 2..5 add 2,3,4,5 tasks.
  for(let err=2;err<=5;err++){const previous=state.remaining;const r=await a.call('answer',{...meta(state),questionId:state.question.id,answer:'wrong'});assert.equal(r.status,200);state=r.body;assert.equal(state.errors,err);assert.equal(state.feedback.added,Math.min(err,5));assert.equal(state.remaining,previous-1+Math.min(err,5))}
  assert.equal(state.feedback.review,true);
  assert.equal((await a.call('answer',{...meta(state),questionId:state.question.id,answer:answerFor(state)})).status,409);
  const debt=state.remaining;state=(await a.call('review',meta(state))).body;assert.equal(state.remaining,debt);assert.equal(state.needsReview,false);
  const restored=(await a.call('state')).body;assert.deepEqual(restored,state);
  const revision=state.revision;const races=await Promise.all([a.call('answer',{...meta(state),questionId:state.question.id,answer:answerFor(state)}),a.call('answer',{...meta(state),questionId:state.question.id,answer:answerFor(state)})]);assert.deepEqual(races.map(x=>x.status).sort(),[200,409]);state=(await a.call('state')).body;assert.equal(state.revision,revision+1);
  const b=await client();const own=(await b.call('profile',{profile:'S'})).body;assert.equal(own.revision,0);assert.equal(own.profile,'S');
  // Explicit pilot limitation: another visitor CAN select A; this is not authentication.
  assert.equal((await b.call('profile',{profile:'A'})).body.revision,state.revision);
  assert.equal((await b.call('admin/report')).status,403);
  assert.equal((await a.call('admin/login',{pin:'incorrect'})).status,403);
  assert.equal((await a.call('admin/login',{pin})).status,200);
  const before=(await a.call('admin/report')).body.report[0];assert.equal(before.history.filter(x=>x.kind==='answer').length,6);
  const overridden=(await a.call('admin/override',{profile:'A',...meta(state)})).body;assert.equal(overridden.status,'teacher_override');assert.equal(overridden.waived,state.remaining);assert.equal(overridden.remaining,0);
  const after=(await a.call('admin/report')).body.report[0];assert.equal(after.history.filter(x=>x.kind==='answer').length,6);assert.equal(after.history.at(-1).payload.waived.length,state.remaining);
  state=(await a.call('next',meta(overridden))).body;assert.equal(state.block,1);assert.notEqual(state.cycle,overridden.cycle);assert.equal(state.errors,0);assert.equal(state.version,'303.2');assert.equal(state.question.skill,'arcPair');
  const transition=(await a.call('admin/report')).body.report[0].history;
  assert(transition.filter(x=>x.kind==='answer'||x.kind==='override').every(x=>x.payload.version==='303.1'));
  assert.equal(transition.at(-1).payload.version,'303.1');assert.equal(transition.at(-1).payload.nextVersion,'303.2');
  // Finish the complete remaining route using supplied generator answers.
  for(let safety=0;safety<100;safety++){
   if(state.status==='active'){const r=await a.call('answer',{...meta(state),questionId:state.question.id,answer:answerFor(state)});assert.equal(r.status,200);state=r.body}
   else if(state.block<7){state=(await a.call('next',meta(state))).body}
   else break;
  }
  assert.equal(state.block,7);assert.equal(state.status,'passed');
  const finalReport=(await a.call('admin/report')).body.report[0];const finalAttempt=finalReport.history.filter(x=>x.kind==='answer').at(-1);assert.equal(finalAttempt.payload.question.skill,'original');assert.deepEqual(finalAttempt.payload.question.diagram.arcs,[]);assert.deepEqual(finalAttempt.payload.question.diagram.marks,[]);
  assert.equal((await a.call('profile',{profile:'V'})).body.revision,0);
  assert.equal((await a.call('admin/logout',{})).status,200);assert.equal((await a.call('admin/report')).status,403);
  for(let i=0;i<3;i++)assert.equal((await a.call('admin/login',{pin:'wrong'})).status,403);assert.equal((await a.call('admin/login',{pin})).status,429);
  await stop();await launch();
  const reloaded=await client();assert.equal((await reloaded.call('profile',{profile:'A'})).body.status,'passed');
  const db=new DatabaseSync(dbPath);assert.throws(()=>db.exec('DELETE FROM events'),/append-only/);assert.throws(()=>db.exec("UPDATE events SET kind='start'"),/append-only/);assert.throws(()=>db.exec('DELETE FROM progress'),/no progress reset/);db.close();
 }finally{if(proc&&proc.exitCode===null)await stop()}
});

test('SVG primitives cover every supplied mode and teaching descriptor',async()=>{
 const {blocks}=await import('../server/module303/lesson.mjs'),{scenes}=await import('../server/module303/scenes.mjs');
 for(const b of blocks){for(const d of scenes[b.id]){const html=diagram(d);assert(!/NaN|undefined/.test(html));assert(html.includes('viewBox="0 0 300 300"'))}for(const skill of b.skills){const q=generate(skill,5),html=diagram(q.diagram,q.mode);assert(!/NaN|undefined/.test(html));if(['point','edge','arc'].includes(q.mode)){assert(html.includes('tabindex="0"'));assert(html.includes('role="button"'))}}}
 assert(arcPath(30,330).includes('0 1 0'));
 const original=await readFile(new URL('../app.js',import.meta.url),'utf8');assert(original.includes('function renderRamp'));
});
