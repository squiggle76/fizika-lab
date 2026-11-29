import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import * as v1 from '../server/module303/lesson.mjs';
import * as v2 from '../server/module303/lesson-v2.mjs';
import {scenes} from '../server/module303/scenes-v2.mjs';
import {diagram,answerFields,readAnswer} from '../module303-diagram.js';

test('303.2 HTTP: new formats, debt, resume, idempotency, decimal comma and final',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'module303-v2-')),path=join(dir,'test.sqlite');let origin,output='';
 const proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,VERCEL:'',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',DATA_PATH:path,PORT:'0',PUBLIC_ORIGIN:''},stdio:['ignore','pipe','pipe']});
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server startup timed out')),10000);proc.stdout.on('data',x=>{output+=x;if(output.includes('Module303 preview:')){origin=output.match(/http:\/\/[^\s]+/)[0];clearTimeout(timer);resolve()}});proc.once('exit',code=>{clearTimeout(timer);reject(Error('server exited '+code))})});
  const sessionResponse=await fetch(origin+'/api/session'),session=await sessionResponse.json(),cookie=sessionResponse.headers.get('set-cookie').split(';')[0];
  const request=async(route,body)=>{const r=await fetch(origin+'/api/'+route,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrf})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()}};
  const meta=s=>({revision:s.revision,cycle:s.cycle,requestId:randomUUID()});
  let state=(await request('profile',{profile:'A'})).body;
  assert.equal(state.version,'303.2');assert.equal(state.remaining,1);assert.equal(state.question.mode,'multi_select');assert.equal(state.question.diagram.panels.length,8);
  assert(!('answer' in state.question));assert(!('feedback' in state.question));assert(state.question.diagram.panels.every(p=>!('yes' in p)));
  const originalId=state.question.id;
  const wrong={...meta(state),questionId:originalId,answer:[]};
  const failed=await request('answer',wrong);assert.equal(failed.status,200);state=failed.body;
  assert.equal(state.feedback.correct,false);assert.equal(state.feedback.added,1);assert.equal(state.errors,1);assert.equal(state.remaining,1);assert.notEqual(state.question.id,originalId);
  assert.deepEqual((await request('state')).body,state);
  assert.equal((await request('answer',wrong)).body.revision,state.revision);
  assert.equal((await request('next',meta(state))).status,409);assert.equal((await request('reset',{})).status,404);
  let r=await request('answer',{...meta(state),questionId:state.question.id,answer:[...v2.generate('recognizeSet',1).answer].reverse()});assert.equal(r.status,200);state=r.body;assert.equal(state.status,'passed');
  state=(await request('next',meta(state))).body;assert.equal(state.question.mode,'numeric_fields');assert.equal(state.question.fields.length,2);
  const values=v2.generate('arcPair',0).answer.map((x,i)=>String(x+(i===0?1:0)));
  r=await request('answer',{...meta(state),questionId:state.question.id,answer:values});assert.equal(r.status,200);state=r.body;assert.equal(state.feedback.correct,false);assert.equal(state.feedback.added,1);
  r=await request('answer',{...meta(state),questionId:state.question.id,answer:v2.generate('arcPair',1).answer});assert.equal(r.status,200);state=r.body;assert.equal(state.status,'passed');
  // Continue only synthetic A. All subsequent primary tasks use supplied answers.
  for(let safety=0;safety<50;safety++){
   if(state.status==='active'){
    const q=v2.generate(state.question.skill,0);
    if(state.final){assert.deepEqual(q.answer,[20,40,120]);assert.deepEqual(state.question.diagram.arcs,[]);assert.deepEqual(state.question.diagram.marks,[]);assert(!('answer' in state.question))}
    r=await request('answer',{...meta(state),questionId:state.question.id,answer:q.answer});assert.equal(r.status,200);state=r.body;assert.equal(state.feedback.correct,true);
   }else if(state.block<7)state=(await request('next',meta(state))).body;else break;
  }
  assert.equal(state.block,7);assert.equal(state.status,'passed');
  // Isolated S fixture contains a genuine generated decimal question, not altered content.
  const db=new DatabaseSync(path),fixture=v1.start(5,v2.blocks);fixture.contentVersion='303.2';fixture.cycle=randomUUID();fixture.queue=[{skill:'polygonTransfer',index:3,instanceId:randomUUID(),question:v2.generate('polygonTransfer',3)}];db.prepare('INSERT INTO progress VALUES(?,?,?)').run('S',0,JSON.stringify(fixture));
  state=(await request('profile',{profile:'S'})).body;assert.equal(state.question.fields.length,2);
  r=await request('answer',{...meta(state),questionId:state.question.id,answer:['45','22,5']});assert.equal(r.status,200);assert.equal(r.body.status,'passed');assert.equal(r.body.feedback.correct,true);
  const history=db.prepare("SELECT payload FROM events WHERE profile='A' AND kind='answer'").all().map(x=>JSON.parse(x.payload));assert(history.every(x=>x.version==='303.2'));assert.equal(history.filter(x=>!x.attempt.correct).length,2);
  const decimal=JSON.parse(db.prepare("SELECT payload FROM events WHERE profile='S' AND kind='answer'").get().payload);assert.deepEqual(decimal.submittedAnswer,['45','22,5']);assert.deepEqual(decimal.attempt.answer,['45','22.5']);db.close();
 }finally{if(proc.exitCode===null){const exited=once(proc,'exit');proc.kill();await exited}}
});

test('303.2 renderer formats and v1 content remain isolated',()=>{
 assert.equal(v1.blocks[3].steps.length,5);assert.equal(v2.blocks[3].steps.length,6);assert.equal(v2.blocks.reduce((n,b)=>n+b.skills.length,0),13);
 for(const b of v2.blocks){assert.equal(b.steps.length,scenes[b.id].length);for(const skill of b.skills){const q=v2.publicQuestion(v2.generate(skill,3)),html=diagram(q.diagram,q.mode);assert(!/NaN|undefined/.test(html));const fields=answerFields(q);if(q.mode==='numeric_fields'){assert.equal((fields.match(/<input /g)||[]).length,q.fields.length)}if(q.mode==='multi_select'){assert.equal((html.match(/type="checkbox"/g)||[]).length,8);assert.equal((html.match(/<svg /g)||[]).length,8)}}}
 const data=new FormData();data.append('panel','2');data.append('panel','7');assert.deepEqual(readAnswer({mode:'multi_select'},data,''),['2','7']);
 const numeric=new FormData();numeric.set('v0',' 22,5 ');numeric.set('v1','45');assert.deepEqual(readAnswer({mode:'numeric_fields',fields:['a','b']},numeric,''),['22.5','45']);
 assert.match(diagram({points:{A:{angle:0,radius:70}},radius:90}),/r="90"/);
});
