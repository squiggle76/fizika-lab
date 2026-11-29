import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as content from '../server/chem7/lesson.mjs';
import {reference} from '../server/chem7/scenes.mjs';
import {startDiagnostic,answerDiagnosticModule,nextDiagnosticModule} from '../server/chem7/progression.mjs';
import {attachExplanation,articles,referenceEntries} from '../server/chem7/revision.mjs';
import {explain} from '../server/chem7/revision/feedback.mjs';
import {chemistryArticle,chemistryDiagram,chemistryExplanation,chemicalText,referenceMap} from '../chem-diagram.js';

function submit(state,answer){
 const item=state.queue[0],next=answerDiagnosticModule(state,answer,'request',content);
 attachExplanation(next,item.question,answer,item.instanceId,content,item.sourceSkill||item.skill);
 return next;
}

test('revision uses saved tasks, preserves debt/IDs and counts consecutive errors independently of debt',()=>{
 let state=startDiagnostic(content);
 // Fail balancing only; retain a pre-update queue with its original snapshots.
 for(const skill of content.diagnostics)state=submit(state,skill==='balance'?[]:content.generate(skill,0).answer);
 state=nextDiagnosticModule(state,content);
 for(let n=1;n<=5;n++){
  const saved=structuredClone(state),item=saved.queue[0];
  const expected=answerDiagnosticModule(saved,[],'request',content);
  state=submit(state,[]);
  assert.deepEqual(state.queue.slice(0,saved.queue.length-1),saved.queue.slice(1));
  assert.deepEqual(state.attempts,expected.attempts);
  assert.deepEqual(state.errorsBySkill,expected.errorsBySkill);
  assert.equal(state.queue.length,expected.queue.length);
  assert.equal(state.contentVersion,'chem7.1');
  const feedback=state.lastFeedback;
  assert.equal(feedback.errorNumber,n+1); // Includes the failed diagnostic.
  assert.deepEqual(feedback.explanation.steps,explain(item.question,[],n+1).steps);
  assert.equal(feedback.explanationFor,item.instanceId);
  assert.equal(feedback.explanationOpened,false);
  assert(state.needsReview);
  assert(!/undefined|NaN/.test(chemistryExplanation(feedback)));
  if(n>=4)assert(feedback.article?.paragraphs.length>=3);
 }
 // A correct answer resets explanation escalation, but keeps accumulated debt policy.
 state=submit(state,state.queue[0].question.answer);
 assert.equal(state.needsReview,false);
 state=submit(state,[]);
 assert.equal(state.lastFeedback.errorNumber,1);
 assert.equal(state.lastFeedback.explanation.mode,'worked');
 assert.equal(state.lastFeedback.added,1);
});

test('prepared articles, formulas and every feedback mode render complete chemistry without malformed values',()=>{
 for(const article of Object.values(articles)){
  const html=chemistryArticle(article);
  assert.equal((html.match(/<p>/g)||[]).length>=article.paragraphs.length,true);
  assert(!/undefined|NaN/.test(html));
 }
 for(const skill of [...content.diagnostics,'integrated'])for(let mode=1;mode<=5;mode++){
  const q=content.generate(skill,0),x=explain(q,[1,3,2,3],mode);
  const html=chemistryExplanation({explanation:{...x,fields:q.fields},answeredQuestion:content.publicQuestion(q),submittedValues:[1,3,2,3],article:articles.transfer});
  assert(!/undefined|NaN/.test(html));
  if(mode===4)assert.match(html,/Власний проміжний запис/);
  if(skill==='balance'||skill==='direct'||skill==='reverse'){
   assert.match(html,/C₂H₆/);assert.match(html,/O₂/);assert.match(html,/CO₂/);assert.match(html,/H₂O/);assert.match(html,/→/);assert.match(html,/\+/);
  }
 }
 const ledger=explain(content.generate('balance',0),[1,3,2,3],1).visual;
 assert.deepEqual(ledger.left,[2,6,6]);assert.deepEqual(ledger.right,[2,6,7]);
 const equation=chemistryDiagram({type:'equation',gas:'C2H6',coeff:[2,7,4,6]});
 assert.match(equation,/2 <span[^>]*>C₂H₆<\/span> \+ 7 <span[^>]*>O₂<\/span> → 4 CO₂ \+ 6 H₂O/);
 assert.equal(chemicalText('2C2H6 + 7O₂ → 4CO₂ + 6H₂O'),'2C₂H₆ + 7O₂ → 4CO₂ + 6H₂O');
 assert.equal((chemistryDiagram(content.publicQuestion(content.generate('direct',0)).diagram).match(/□/g)||[]).length,4);
 assert.equal((referenceMap({...reference,entries:referenceEntries}).match(/<details/g)||[]).length,referenceEntries.length+1);
});

test('original final feedback contains only the supplied analogous example in every mode',()=>{
 for(let mode=1;mode<=5;mode++){
  const q=content.generate('original',0),s={attempts:Array.from({length:mode},()=>({skill:'original',correct:false})),lastFeedback:{correct:false,added:mode}};
  attachExplanation(s,q,[941],'original-instance',content,'original');
  assert(s.lastFeedback.explanation.originalProtected);
  assert(!JSON.stringify(s.lastFeedback.explanation).includes('940'));
  assert(!chemistryExplanation(s.lastFeedback).includes('940'));
  assert.match(chemistryExplanation(s.lastFeedback),/Інший приклад/);
 }
});
