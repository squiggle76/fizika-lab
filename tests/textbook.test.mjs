import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {articles as textbookArticles,reminders} from '../textbook.mjs';
import {renderTextbook,bindTextbook} from '../textbook-view.mjs';
import {escape} from '../module303-diagram.js';
import {DatabaseSync} from 'node:sqlite';

test('all six complete supplied articles and contextual reminders survive rendering',()=>{
 assert.equal(Object.keys(textbookArticles).length,6);
 for(const [key,article] of Object.entries(textbookArticles)){
  const html=renderTextbook(key);assert.match(html,/<svg/);assert(!/undefined|NaN|940|TEACHER_PIN/.test(html));
  for(const section of article.sections){if(['p','h'].includes(section.kind))assert(html.includes(escape(section.text)),key+' missing full text');if(section.kind==='recall')for(const id of section.ids)assert(html.includes(escape(reminders[id][1])))}
  assert(!/<details[^>]*\bopen\b/.test(html));
 }
 assert.equal(renderTextbook('final'),'');
});

test('all eight supplied interactive demos update only their own scene and preserve controls',()=>{
 const demos=new Map();for(const id of Object.keys(textbookArticles))for(const match of renderTextbook(id).matchAll(/data-chem-demo="([^"]+)"/g))demos.set(match[1],null);
 assert.equal(demos.size,8);
 for(const kind of demos.keys()){
  const body={innerHTML:''},handlers={},control={value:'2',textContent:'',addEventListener:(name,fn)=>handlers[name]=fn};
  const range=['chain','volume','mix','air'].includes(kind),demo={dataset:{chemDemo:kind,step:'0'},querySelector:s=>s==='[data-demo-body]'?body:s==='[data-range]'?(range?control:null):s==='[data-next]'?(!range?control:null):null};
  const root={querySelectorAll:()=>[demo]};bindTextbook(root);
  if(range)for(const value of kind==='chain'?[1,6]:kind==='air'?[20,21]:kind==='mix'?[0,30,100]:[1,10]){control.value=String(value);handlers.input();assert.match(body.innerHTML,/<svg/);assert(!/NaN|undefined/.test(body.innerHTML))}
  else for(let step=0;step<6;step++){handlers.click();assert.match(body.innerHTML,/<svg/);assert(!/NaN|undefined/.test(body.innerHTML))}
  assert.equal(demo.querySelector(range?'[data-range]':'[data-next]'),control);
 }
});

test('actual lesson renders full theory first, all articles remain accessible and practice does not flash',async()=>{
 const handlers=new Map();function node(){return {innerHTML:'',textContent:'',hidden:false,disabled:false,classList:{add(){},remove(){}},addEventListener(){},querySelector(){return node()},querySelectorAll(){return []}}}
 const root=node();root.querySelector=s=>{if(s.startsWith('#')&&!root.innerHTML.includes('id="'+s.slice(1)+'"'))return null;if(!handlers.has(s))handlers.set(s,node());return handlers.get(s)};
 const context=vm.createContext({document:{getElementById:id=>id==='module303-root'?root:null},window:{dispatchEvent(){},addEventListener(){}},CustomEvent:class{},location:{hash:'#module/chem-combustion-7'},crypto:{randomUUID},textbookArticles,renderTextbook,bindTextbook,e:escape,__root:root});
 const source=(await readFile(new URL('../module303.js',import.meta.url),'utf8')).replace(/^import .*;\r?\n/gm,'').replace("window.addEventListener('hashchange',open);open();",'');
 vm.runInContext(source+"\nglobalThis.renderFixture=(s,article=null)=>{state=s;theorySelection=article;render();return __root.innerHTML};",context);
 const state={moduleId:'chem-combustion-7',moduleName:'Хімія',profile:'A',subjectId:'chemistry',status:'active',phase:'diagnostic',textbookBlock:'balance',textbookRequired:true,diagnosticOptional:true};
 const unchanged=html=>html.replace('<details><summary>Перевірити міркування</summary><p>CO₂ та H₂O; кисень витрачається.</p></details>','');let html=context.renderFixture(state);assert(unchanged(html).includes(renderTextbook('balance')));assert(!html.includes('m303-answer'));assert.match(html,/Перейти до практики/);assert.match(html,/Перевірити, що я вже знаю/);assert.match(html,/Пропуск викладачем/);assert.match(html,/Почати урок заново/);
 assert.equal((html.match(/data-textbook=/g)||[]).length,6);
 for(const id of Object.keys(textbookArticles)){html=context.renderFixture({...state,textbookRequired:false,needsReview:true},id);assert(unchanged(html).includes(renderTextbook(id)));assert(!html.includes('m303-answer'));assert.match(html,/Повернутися до навчання/)}
});

test('textbook API preserves pending tasks, supports optional diagnostics and starts each later block with theory',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'chem-textbook-')),dbPath=join(dir,'test.sqlite'),pin=randomUUID();
 const proc=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,VERCEL:'',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',DATA_PATH:dbPath,PORT:'0',PUBLIC_ORIGIN:'',TEACHER_PIN:pin},stdio:['ignore','pipe','pipe']});
 let output='',origin,db;
 try{
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('timeout')),10000);proc.stdout.on('data',x=>{output+=x;if(output.includes('Module303 preview:')){origin=output.match(/http:\/\/[^\s]+/)[0];clearTimeout(timer);resolve()}});proc.once('exit',code=>{clearTimeout(timer);reject(Error('exit '+code))})});
  db=new DatabaseSync(dbPath);
  const response=await fetch(origin+'/api/session'),session=await response.json(),cookie=response.headers.get('set-cookie').split(';')[0];
  const call=async(path,data)=>{const r=await fetch(origin+'/api/'+path+(path.includes('?')?'&':'?')+'module=chem-combustion-7',{method:data===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,...(data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':session.csrf})},body:data===undefined?undefined:JSON.stringify(data)});assert.equal(r.status,200,await r.clone().text());return r.json()};
  const meta=s=>({revision:s.revision,cycle:s.cycle,requestId:randomUUID()});
  let state=await call('profile',{profile:'A'});assert(state.textbookRequired);assert(state.diagnosticOptional);
  const saved=await call('state');assert.deepEqual(saved,state);
  state=await call('textbook/continue',{...meta(state),answer:'diagnostic'});assert.equal(state.question.id,saved.question.id);assert.equal(state.cycle,saved.cycle);assert(!state.textbookRequired);assert.deepEqual(state.question,saved.question);
  const before=db.prepare("SELECT state FROM learning_progress WHERE profile='A'").get().state;
  for(const path of ['/textbook.mjs','/textbook-view.mjs']){const r=await fetch(origin+path);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/javascript/)}
  assert.equal(db.prepare("SELECT state FROM learning_progress WHERE profile='A'").get().state,before);
  for(const path of ['/baseline.mjs','/server/chem7/revision/feedback.mjs','/tests/textbook.test.mjs'])assert.equal((await fetch(origin+path)).status,404);
  state=await call('profile',{profile:'S'});state=await call('textbook/continue',{...meta(state),answer:'practice'});assert.equal(state.phase,'practice');assert.equal(state.block,0);assert(!state.textbookRequired);assert.equal(state.question.skill,'balance');
  await call('admin/login',{pin});state=await call('admin/override',{...meta(state),profile:'S',moduleId:'chem-combustion-7'});state=await call('next',meta(state));assert.equal(state.block,1);assert(state.textbookRequired);
  const item=structuredClone(state.question);state=await call('textbook/continue',{...meta(state),answer:'practice'});assert.deepEqual(state.question,item);assert(!state.textbookRequired);assert.deepEqual(await call('state'),state);
  const history=(await call('admin/report?profile=S&moduleFilter=chem-combustion-7')).report[0].history;
  assert.equal(history.filter(e=>e.kind==='answer').length,0);assert(history.filter(e=>e.payload.action==='textbook_viewed').every(e=>e.payload.acknowledgementOnly));
 }finally{db?.close();if(proc.exitCode===null){const done=once(proc,'exit');proc.kill();await done}}
});
