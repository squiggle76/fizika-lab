import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';

test('lesson restart UI asks PIN, then confirmation, then restarts and opens the first task',async()=>{
 const source=(await readFile(new URL('../module303.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace("window.addEventListener('hashchange',open);open();",'');
 for(const scenario of ['success','cancel-pin','cancel-confirm','wrong-pin']){
  const calls=[],error={textContent:'',addEventListener(){}},root={classList:{add(){},remove(){}},querySelector:()=>error};
  const context=vm.createContext({document:{getElementById:id=>id==='module303-root'?root:null},window:{addEventListener(){}},crypto:{randomUUID},location:{hash:'#module/chem-combustion-7'},prompt:()=>scenario==='cancel-pin'?null:'test-server-pin',confirm:()=>{calls.push('confirm');return scenario!=='cancel-confirm'},__request:async(path,body)=>{calls.push(path);if(path==='admin/login'){assert.equal(body.pin,'test-server-pin');if(scenario==='wrong-pin')throw Error('Невірний PIN.');return {ok:true}}if(path==='admin/restart'){assert.equal(body.profile,'A');assert.equal(body.moduleId,'chem-combustion-7');return {revision:2,cycle:'new-cycle',status:'not_started'}}assert.equal(path,'start');assert.equal(body.cycle,'new-cycle');return {revision:3,status:'active'}},__render:()=>calls.push('render')});
  vm.runInContext(source+"\napi=__request;render=__render;session={};globalThis.run=()=>{state={profile:'A',moduleId:'chem-combustion-7',moduleName:'Хімія',revision:1,cycle:'old-cycle'};return restartLesson(state,state.moduleId,true)};",context);
  await context.run();
  if(scenario==='success')assert.deepEqual(calls,['admin/login','confirm','admin/restart','render','start','render']);
  if(scenario==='cancel-pin')assert.deepEqual(calls,[]);
  if(scenario==='cancel-confirm')assert.deepEqual(calls,['admin/login','confirm']);
  if(scenario==='wrong-pin'){assert.deepEqual(calls,['admin/login']);assert.match(error.textContent,/Невірний PIN/)}
 }
});

test('teacher restart: PIN, archived cycles, isolation, empty queue, stale requests and recovery',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'teacher-restart-')),dbPath=join(dir,'test.sqlite'),pin=randomUUID();
 let proc,origin,db;
 async function launch(){let output='';proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,VERCEL:'',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',DATA_PATH:dbPath,PORT:'0',PUBLIC_ORIGIN:'',TEACHER_PIN:pin},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server timeout')),10000);proc.stdout.on('data',x=>{output+=x;if(output.includes('Module303 preview:')){origin=output.match(/http:\/\/[^\s]+/)[0];clearTimeout(timer);resolve()}});proc.once('exit',code=>{clearTimeout(timer);reject(Error('server exit '+code))})})}
 async function stop(){const done=once(proc,'exit');proc.kill();await done}
 await launch();
 try{
  db=new DatabaseSync(dbPath);
  const response=await fetch(origin+'/api/session'),session=await response.json(),cookie=response.headers.get('set-cookie').split(';')[0];
  const call=async(path,data,module='module303')=>{const r=await fetch(origin+'/api/'+path+(path.includes('?')?'&':'?')+'module='+module,{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,...(data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrf})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()}};
  const ok=async(...args)=>{const r=await call(...args);assert.equal(r.status,200,JSON.stringify(r.body));return r.body};
  const meta=s=>({revision:s.revision,cycle:s.cycle,requestId:randomUUID()});
  const stored=(profile,module)=>{const row=module==='module303'?db.prepare('SELECT * FROM progress WHERE profile=?').get(profile):db.prepare('SELECT * FROM learning_progress WHERE profile=? AND module_id=?').get(profile,module);return {...row,state:JSON.parse(row.state)}};
  const history=(profile,module)=>module==='module303'?db.prepare('SELECT * FROM events WHERE profile=? ORDER BY seq').all(profile):db.prepare('SELECT * FROM learning_events WHERE profile=? AND module_id=? ORDER BY seq').all(profile,module);
  let geometry=await ok('profile',{profile:'A'});
  assert.equal((await call('admin/restart',{...meta(geometry),profile:'A'})).status,403);
  assert.equal((await call('admin/login',{pin:'incorrect'})).status,403);
  assert.equal((await call('admin/report')).status,403);
  await ok('admin/login',{pin});
  geometry=await ok('admin/override',{...meta(geometry),profile:'A'});
  geometry=await ok('next',meta(geometry));assert.equal(geometry.block,1);
  const chem='chem-combustion-7';
  let chemistry=await ok('profile',{profile:'A'},chem);
  chemistry=await ok('answer',{...meta(chemistry),questionId:chemistry.question.id,answer:[]},chem);
  assert(chemistry.needsReview);assert(chemistry.pendingPractice>0);
  await ok('profile',{profile:'S'},chem);
  const otherProfile=stored('S',chem);
  await ok('profile?selectOnly=1',{profile:'A'});
  for(const module of [chem,'module303']){
   const current=await ok('state',undefined,module),before=stored('A',module),events=history('A',module);
   const otherModule=stored('A',module===chem?'module303':chem);
   const request={...meta(current),profile:'A',moduleId:module};
   let reset=await ok('admin/restart',request,module);
   assert.equal(reset.status,'not_started');assert.deepEqual(reset.progress,{status:'not_started',percent:0});
   assert.equal(reset.block,0);assert.equal(reset.errors,0);assert.equal(reset.remaining,0);assert.equal(reset.question,null);
   assert.notEqual(reset.cycle,current.cycle);assert.notEqual(reset.runId,current.runId);
   assert.equal(reset.revision,current.revision+1);
   const saved=stored('A',module).state;assert.deepEqual(saved.queue,[]);assert.deepEqual(saved.attempts,[]);assert.deepEqual(saved.counts,{});
   if(module===chem){assert.deepEqual(saved.pending,{});assert.deepEqual(saved.errorsBySkill,{})}
   assert.deepEqual(await ok('admin/restart',request,module),reset);
   assert.equal((await call('admin/restart',{...request,revision:current.revision+1},module)).status,409);
   assert.deepEqual(await ok('state',undefined,module),reset);
   const afterEvents=history('A',module);assert.deepEqual(afterEvents.slice(0,-1),events);
   const archive=JSON.parse(afterEvents.at(-1).payload);assert.equal(archive.action,'restart');assert.deepEqual(archive.previousState,before.state);assert.equal(archive.nextRunId,reset.runId);
   assert.deepEqual(stored('S',chem),otherProfile);assert.deepEqual(stored('A',module===chem?'module303':chem),otherModule);
   reset=await ok('start',meta(reset),module);assert.equal(reset.block,0);assert.equal(reset.errors,0);assert(reset.question);assert.equal(reset.runId,saved.runId);
   assert.equal((await call('answer',{...meta(current),questionId:current.question?.id,answer:[]},module)).status,409);
   assert.deepEqual(await ok('state',undefined,module),reset);
   // Ordinary writes still cannot move backwards; no delete/update of history is allowed.
   assert.throws(()=>db.prepare(module===chem?"UPDATE learning_progress SET revision=revision+1,state=json_set(state,'$.block',-1) WHERE module_id=? AND profile='A'":"UPDATE progress SET revision=revision+1,state=json_set(state,'$.block',-1) WHERE profile=?").run(module===chem?module:'A'),/progress must move forward/);
  }
  const report=await ok('admin/report?moduleFilter='+chem+'&profile=A');assert.equal(report.report.length,1);assert.equal(report.cycles.length,2);
  const current=await ok('state',undefined,chem);
  const filtered=await ok('admin/report?moduleFilter='+chem+'&profile=A&cycle='+current.runId);assert(filtered.report[0].history.every(e=>e.payload.runId===current.runId));assert(filtered.report[0].history.some(e=>e.kind==='start'));
  await stop();await launch();assert.deepEqual(await ok('state',undefined,chem),current);
  await ok('admin/logout',{});assert.equal((await call('admin/restart',{...meta(current),profile:'A',moduleId:chem},chem)).status,403);
  assert.equal((await call('reset',{},chem)).status,404);
  assert.throws(()=>db.exec('DELETE FROM events'),/append-only/);assert.throws(()=>db.exec('DELETE FROM learning_events'),/append-only/);
  const source=await readFile(new URL('../module303.js',import.meta.url),'utf8');assert.match(source,/Почати урок заново/);assert.match(source,/Код викладача/);assert.match(source,/Викладач: пропустити блок/);assert(!source.includes(pin));
 }finally{db?.close();if(proc?.exitCode===null)await stop()}
});
