import {readFile} from 'node:fs/promises';
export const catalog=JSON.parse(await readFile(new URL('./catalog.json',import.meta.url),'utf8'));
export const runtime=new Map();
for(const entry of catalog.modules.filter(m=>m.runtime)){
 const versions=new Map();
 for(const spec of entry.runtime.versions){const content=await import(new URL('../'+spec.lesson,import.meta.url)),visual=await import(new URL('../'+spec.scenes,import.meta.url));versions.set(spec.version,{...content,scenes:visual.scenes,reference:visual.reference})}
 runtime.set(entry.id,{...entry,versions,current:versions.get(entry.runtime.current)});
}
export function publicCatalog(){return {...catalog,modules:catalog.modules.map(({runtime,...m})=>m)}}
export function progressSummary(state,count,blocks=[]){
 if(state.status==='not_started')return {status:'not_started',percent:0};
 const complete=state.block===count-1&&['passed','teacher_override'].includes(state.status);
 const skills=blocks[state.block]?.skills||[],correct=new Set((state.attempts||[]).filter(a=>a.correct&&a.phase!=='diagnostic').map(a=>a.sourceSkill||a.skill));
 const fraction=skills.length?skills.filter(s=>correct.has(s)).length/skills.length:0;
 const completed=state.phase?(state.completedBlocks?.length||0)+(state.skippedBlocks?.length||0)+(state.waivedBlocks?.length||0)+(state.phase==='diagnostic'?Object.keys(state.diagnostics||{}).length/6:1):state.block+(state.status==='active'?fraction:1);
 const percent=complete?100:Math.min(99,Math.floor(100*completed/(state.phase?count+1:count)));
 return {status:complete?'completed':'in_progress',percent};
}
