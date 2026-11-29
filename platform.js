import {escape as e} from './module303-diagram.js';
import {catalogView,moduleForHash,moduleTrail} from './platform-model.js';
const root=document.getElementById('catalog-root'),crumb=document.getElementById('platform-breadcrumb');
let catalog,session;
const statusText=p=>p.status==='completed'?'Завершено':p.status==='in_progress'?`У процесі — ${p.percent}%`:p.status==='unavailable'?'Сховище ще не налаштовано':'Не розпочато';
const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}};
function localProgress(m){
 if(m.legacy.kind==='diagnostic'){const data=read('fizika-lab-v2'),saved=data.diagnostics?.[m.legacy.id],draft=data.diagDraft?.[m.legacy.id]||{};return {status:saved?'completed':Object.keys(draft).length?'in_progress':'not_started',percent:saved?100:Math.floor(100*Object.keys(draft).length/m.materials[0].count)}}
 if(m.id==='euler'){const records=read('fizikalab-euler-course-20261121-v1').records||{},n=Object.keys(records).length,total=m.materials[0].count;return {status:n>=total?'completed':n?'in_progress':'not_started',percent:Math.min(100,Math.floor(100*n/total))}}
 const final=read('fizikalab-v4-local'),deep=read('fizika-lab-v3-assessment'),practice=m.materials.find(x=>x.type==='Практичні завдання'),challenge=m.materials.find(x=>x.type==='Самостійний контроль'),micro=m.materials.find(x=>x.type==='Мікрозавдання');
 const tasks=[...practice.indexes.map(i=>({entry:final.practice?.[i],recovery:final.recovery?.['practice:'+i]})),...challenge.indexes.map(i=>({entry:deep.challenge?.[i],recovery:final.recovery?.['challenge:'+i]})),...Array.from({length:micro.count},(_,i)=>({entry:deep.micro?.[m.legacy.id+':'+i],recovery:final.recovery?.['micro:'+m.legacy.id+':'+i]}))];
 const done=tasks.filter(x=>x.entry&&(x.entry.ok||x.recovery?.[0]&&x.recovery?.[1])).length,older=read('fizika-lab-v2').practice||{},started=tasks.some(x=>x.entry)||practice.indexes.some(i=>older[i]);return {status:done===tasks.length?'completed':started?'in_progress':'not_started',percent:tasks.length?Math.floor(100*done/tasks.length):0};
}
const progress=m=>m.storage==='local'?localProgress(m):catalog.progress.find(p=>p.moduleId===m.id)||{status:'not_started',percent:0};
async function load(){const sr=await fetch('/api/session');session=await sr.json();const r=await fetch('/api/catalog');if(!r.ok)throw Error('Не вдалося завантажити каталог');catalog=await r.json();window.learningCatalogData=catalog}
const trail=m=>moduleTrail(catalog,m);
function breadcrumb(items){crumb.innerHTML=items.map(x=>x.href?`<a href="${e(x.href)}">${e(x.label)}</a>`:`<span aria-current="page">${e(x.label)}</span>`).join('<span aria-hidden="true"> › </span>')}
function cards(items){return `<div class="catalog-grid">${items.map(x=>x.disabled?`<article class="panel catalog-card catalog-disabled"><h2>${e(x.title)}</h2><p>Матеріали готуються</p></article>`:`<a class="panel catalog-card" href="${e(x.href)}"><h2>${e(x.title)}</h2>${x.note?`<p>${e(x.note)}</p>`:''}</a>`).join('')}</div>`}
function moduleCards(items){return `<div class="catalog-grid">${items.map(m=>{const p=progress(m);return `<article class="panel catalog-card"><h2>${e(m.title)}</h2><p>${e(m.type)}</p><p><strong>${e(statusText(p))}</strong></p>${m.storage==='local'?'<p class="catalog-limitation">Лише локальний прогрес цього браузера. Старий модуль не розділяє результати A/S/V і не має серверного збереження.</p>':''}${p.available===false?`<p class="catalog-limitation">${e(p.message)}</p>`:''}<details><summary>Матеріали модуля</summary><ul>${m.materials.map(x=>`<li>${e(x.type)}${x.count===undefined?'':': '+x.count}</li>`).join('')}</ul></details><a class="primary catalog-open" href="${e(m.route)}">${p.status==='in_progress'?'Продовжити':'Відкрити модуль'}</a></article>`}).join('')}</div>`}
function remember(m){if(session?.profile)try{localStorage.setItem('learning-last-module:'+session.profile,JSON.stringify({moduleId:m.id,at:new Date().toISOString()}))}catch{}}
function chooseResume(){const remembered=read('learning-last-module:'+session.profile),candidates=catalog.modules.filter(m=>progress(m).status==='in_progress').map(m=>({m,at:catalog.progress.find(p=>p.moduleId===m.id)?.lastActivity||(m.id===remembered.moduleId?remembered.at:'')})).sort((a,b)=>(b.at||'').localeCompare(a.at||''));return candidates[0]?.m}
function profileControls(){return `<div class="catalog-profiles" aria-label="Профіль">Профіль: ${['A','S','V'].map(p=>`<button class="secondary" data-profile="${p}" aria-pressed="${session.profile===p}">${p}</button>`).join('')}<span class="m303-muted">Вибір літери не є перевіркою особи.</span></div>`}
let navigation=0;
async function render(){
 const generation=++navigation;await load();if(generation!==navigation)return;const hash=location.hash||'#catalog';root.hidden=!hash.startsWith('#catalog')&&hash!=='#continue';
 const selectedModule=moduleForHash(catalog,hash);
 if(selectedModule){breadcrumb(trail(selectedModule));remember(selectedModule);if(selectedModule.storage==='local')window.openLegacyMaterial(selectedModule);return}
 if(hash==='#teacher303'){breadcrumb([{label:'Предмети',href:'#catalog'},{label:'Кабінет викладача'}]);return}
 if(hash==='#legacy'){breadcrumb([{label:'Предмети',href:'#catalog'},{label:'Попередній інтерфейс · локальні матеріали'}]);return}
 if(hash==='#continue'){const m=chooseResume();if(m){location.hash=m.route;return}root.innerHTML='<section class="panel"><h1>Немає незавершених модулів</h1><a href="#catalog">Обрати предмет</a></section>';breadcrumb([{label:'Предмети',href:'#catalog'}]);return}
 const view=catalogView(catalog,hash);breadcrumb(view.crumbs);root.innerHTML=`${profileControls()}<h1>${e(view.title)}</h1>${view.modules?moduleCards(view.modules):cards(view.folders)}`;
 root.querySelectorAll('[data-profile]').forEach(b=>b.onclick=async()=>{const r=await fetch('/api/profile?selectOnly=1',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrf},body:JSON.stringify({profile:b.dataset.profile})});if(!r.ok)throw Error('Не вдалося обрати профіль');await render()});
}
function refresh(){render().catch(err=>{root.hidden=false;root.innerHTML=`<section class="panel"><p class="m303-error">${e(err.message)}</p><a href="#catalog">На головну</a></section>`})}
window.addEventListener('hashchange',refresh);window.addEventListener('module-rendered',()=>{const m=catalog?.modules.find(x=>x.id===(location.hash==='#module303'?'module303':location.hash.slice(8)));if(m)breadcrumb(trail(m))});refresh();
