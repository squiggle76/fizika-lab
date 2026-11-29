import {readFile} from 'node:fs/promises';
import {explain} from './revision/feedback.mjs';
export const articles=JSON.parse(await readFile(new URL('./revision/articles.json',import.meta.url),'utf8'));
export const referenceEntries=JSON.parse(await readFile(new URL('./revision/reference.json',import.meta.url),'utf8'));
export function attachExplanation(next,savedQuestion,submittedValues,instanceId,content,sourceSkill){
 const correct=next.attempts.at(-1).correct;
 let consecutive=0;
 for(const attempt of [...next.attempts].reverse()){
  if((attempt.sourceSkill||attempt.skill)!==sourceSkill)continue;
  if(attempt.correct)break;
  consecutive++;
 }
 const errorNumber=Math.max(1,consecutive);
 const explanation=explain(savedQuestion,Array.isArray(submittedValues)?submittedValues:[],errorNumber);
 const articleKey=content.blocks.find(b=>b.skills.includes(savedQuestion.skill))?.id;
 const example=explanation.originalProtected?content.generate('integrated',Math.max(0,errorNumber-1)):null;
 next.lastFeedback={...next.lastFeedback,explanation:{...explanation,fields:example?.fields||savedQuestion.fields,...(example?{examplePrompt:example.prompt}:{})},answeredQuestion:content.publicQuestion(savedQuestion),submittedValues,explanationFor:instanceId,explanationOpened:false,errorNumber,...(explanation.mode==='review'?{article:articles[articleKey]||articles.transfer}:{})};
 // A view acknowledgement is never a correct answer or a mastery decision.
 next.needsReview=!correct;next.lastFeedback.review=!correct;
}
