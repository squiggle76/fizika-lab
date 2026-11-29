// Integration policy around the supplied generators/grade; no chemistry content here.
import {randomUUID} from 'node:crypto';
export function allocate(s,c,source){
 let skill=source,index=(s.counts[skill]??-1)+1;
 // Only three distinct supplied balancing equations: continue with supplied volume tasks.
 if(source==='balance'&&index>=3){skill=index%2?'direct':'reverse';s.counts.balance=index;index=(s.counts[skill]??-1)+1}
 s.counts[skill]=index;
 return {skill,index,sourceSkill:source,instanceId:randomUUID(),question:c.generate(skill,index)};
}
export function startDiagnostic(c){const s={moduleId:c.moduleId,contentVersion:c.version,phase:'diagnostic',block:0,cycle:randomUUID(),queue:[],diagnostics:{},pending:{},errorsBySkill:{},streak:0,errors:0,attempts:[],counts:{},status:'active',completedBlocks:[],skippedBlocks:[]};s.queue=c.diagnostics.map(skill=>allocate(s,c,skill));return s}
export function answerDiagnosticModule(st,value,id,c){
 const s=structuredClone(st),item=s.queue.shift(),q=item.question,correct=c.grade(q,value),source=item.sourceSkill||item.skill;
 s.attempts.push({requestId:id,questionId:q.id,skill:item.skill,sourceSkill:source,answer:value,correct,phase:s.phase});
 s.lastFeedback={correct,added:0,message:correct?'Відповідь зафіксовано.':q.feedback,review:false};
 if(s.phase==='diagnostic')s.diagnostics[source]={correct,requestId:id};
 if(!correct){
  s.errors++;s.errorsBySkill[source]=(s.errorsBySkill[source]||0)+1;s.streak++;
  let consecutive=0;for(const attempt of [...s.attempts].reverse()){if((attempt.sourceSkill||attempt.skill)!==source)continue;if(attempt.correct)break;consecutive++}
  const added=c.debtForError(consecutive);s.lastFeedback={correct:false,added,message:q.feedback,review:s.streak>=3};s.needsReview=s.streak>=3;
  if(s.phase==='diagnostic')s.pending[source]=(s.pending[source]||0)+added;
  else {for(let i=0;i<added;i++)s.queue.push(allocate(s,c,c.remediationSkill(source)));if(source==='original')s.queue.push({...item,instanceId:randomUUID()})}
 }else s.streak=0;
 if(!s.queue.length){s.status='passed';if(s.phase==='practice')s.completedBlocks.push(s.block)}
 return s;
}
export function nextDiagnosticModule(st,c){
 const s=structuredClone(st);let block=s.phase==='diagnostic'?0:s.block+1;
 if(st.phase==='practice'&&st.status==='teacher_override'){s.waivedBlocks||=[];s.waivedBlocks.push(st.block)}
 while(block<c.blocks.length&&c.blocks[block].skills.every(skill=>s.diagnostics[skill]?.correct)){s.skippedBlocks.push(block);block++}
 if(block>=c.blocks.length)throw Error('No next block');
 s.phase='practice';s.block=block;s.cycle=randomUUID();s.queue=[];s.status='active';s.needsReview=false;s.streak=0;s.lastFeedback=null;s.waived=0;
 for(const skill of c.blocks[block].skills){if(s.diagnostics[skill]?.correct)continue;s.queue.push(allocate(s,c,skill));for(let i=0;i<(s.pending[skill]||0);i++)s.queue.push(allocate(s,c,skill));delete s.pending[skill]}
 return s;
}
