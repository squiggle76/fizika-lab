// Additive content revision; integrate with actual server reducer, not a replacement for it.
import * as old from './lesson.mjs';
export const version='303.2';
export const profiles=old.profiles;
export const point=old.point, arcPath=old.arcPath;
const skills=[['recognizeSet'],['arcPair'],['centralPair'],['interceptSmall','interceptLarge'],['anglePair','sameArcAlgebra','mixedTriangle'],['equalArc','polygonTransfer'],['ratioPair','ratioTriangle'],['original']];
export const blocks=old.blocks.map((b,i)=>({...structuredClone(b),skills:skills[i]}));
blocks[0].theory=['Вписаний трикутник має всі вершини на колі. Це коло є описаним навколо трикутника.'];
blocks[1].theory=['Хорда сполучає дві точки кола. Якщо хорда не є діаметром, її кінці визначають малу й велику дуги. Сума їхніх градусних мір — 360°.'];
blocks[3].theory.push('Якщо вершина переміщується по одній дузі між фіксованими кінцями хорди, відповідна дуга не змінюється. При переході на іншу дугу змінюється і дуга, на яку спирається кут.');
blocks[3].steps.push('Порівняти два положення вершини');
blocks[4].theory.push('Вписані кути, що спираються на одну й ту саму дугу, рівні.');
blocks[5].theory.push('У правильного вписаного многокутника рівні сторони, тому дуги між сусідніми вершинами рівні.');
const arc=(a,b,label='',id)=>({a,b,label,...(id?{id}:{})});
const mark=(vertex,ends,label)=>({vertex,ends,label});
const fig=(points,edges=[],arcs=[],marks=[],extra={})=>({points,edges,arcs,marks,labels:[],...extra});
export function generate(skill,index=0){
 if(!Number.isSafeInteger(index)||index<0)throw Error('invalid index');
 const n=index%30,r=(index*37)%360,v=42+4*n; let prompt,answer,mode='number',diagram,fields,feedback;
 const q=(p,a,d,f)=>{prompt=p;answer=a;diagram=d;feedback=f;};
 const pair=(p,a,d,f,fs)=>{mode='numeric_fields';fields=fs;q(p,a,d,f);};
 switch(skill){
 case 'recognizeSet':{
 mode='multi_select';const panels=Array.from({length:8},(_,i)=>{const yes=((i*3+n)%8)<3+(n%3);const t=r+i*41;const points={A:t,B:t+105+(i%3)*10,C:yes?t+235:{angle:t+235,radius:i%2?77:124}};return {id:String(i+1),...fig(points,['AB','BC','CA']),yes};});
 q('Познач усі рисунки, на яких трикутник вписаний у коло.',panels.filter(p=>p.yes).map(p=>p.id),{panels:panels.map(({yes,...p})=>p)},'Перевір положення всіх трьох вершин, а не лише сторін.');break;}
 case 'arcPair':pair(`Хорда AB відтинає дугу ${v}°. Знайди градусну міру другої дуги та різницю між більшою і меншою дугами.`,[360-v,360-2*v],fig({A:r,B:r+v},['AB'],[arc(r,r+v,`${v}°`),arc(r+v,r+360,'?')]),'Дві дуги разом становлять 360°. Порівняй їхні градусні міри.',['Друга дуга, °','Різниця, °']);break;
 case 'centralPair':pair(`O — центр кола. ∠AOB = ${v}°. Знайди обидві дуги між A і B.`,[v,360-v],fig({A:r,B:r+v,O:null},['OA','OB'],[],[mark('O','AB',`${v}°`)]),'Мала дуга має міру центрального кута; решта кола доповнює її до 360°.',['Мала дуга, °','Велика дуга, °']);break;
 case 'anglePair':{const m=r+v/2,c=r+v+(360-v)/2;pair(`Мала дуга AB дорівнює ${v}°. Знайди ∠ACB та ∠AMB.`,[v/2,(360-v)/2],fig({A:r,B:r+v,C:c,M:m},['CA','CB','MA','MB'],[arc(r,r+v,`${v}°`)]),'Кути спираються на різні дуги. Спочатку визнач кожну дугу, потім поділи її міру навпіл.',['∠ACB, °','∠AMB, °']);break;}
 case 'sameArcAlgebra':{const x=8+n,a=3*x+5,b=2*x+5+x,measure=2*a;pair(`∠ACB = (3x + 5)°, ∠ADB = (2x + ${5+x})°. Знайди x та градусну міру дуги AB, яка не містить C і D.`,[x,measure],fig({A:r,B:r+measure,C:r+measure+(360-measure)/3,D:r+measure+2*(360-measure)/3},['CA','CB','DA','DB'],[],[mark('C','AB','3x + 5'),mark('D','AB',`2x + ${5+x}`)]),'Кути спираються на ту саму дугу, отже, рівні. Склади рівняння.',['x','Дуга AB, °']);break;}
 case 'mixedTriangle':{const a=42+n,b=56+(n%12),c=180-a-b;pair(`ABC — вписаний трикутник. ∠A = ${a}°, дуга AB, що не містить C, дорівнює ${2*c}°. Знайди ∠B, ∠C і дугу BC, що не містить A.`,[b,c,2*a],fig({A:r,B:r+2*c,C:r+2*c+2*a},['AB','BC','CA'],[arc(r,r+2*c,`${2*c}°`)],[mark('A','BC',`${a}°`)]),'Знайди кут за дугою, скористайся сумою кутів трикутника, а потім знайди відповідну дугу.',['∠B, °','∠C, °','Дуга BC, °']);break;}
 case 'polygonTransfer':{const k=[4,5,6,8,9,10][n%6],pts=Object.fromEntries(Array.from({length:k},(_,j)=>[String.fromCharCode(65+j),r+j*360/k])),names=Object.keys(pts);pair(`Правильний ${k}-кутник вписано в коло. Знайди малу дугу AB та ∠ACB.`,[360/k,180/k],fig(pts,[...names.map((p,j)=>p+names[(j+1)%k]),'AC','BC'].filter((x,i,a)=>a.indexOf(x)===i)),'Рівні сторони відтинають рівні дуги. Вписаний кут дорівнює половині відповідної дуги.',['Дуга AB, °','∠ACB, °']);break;}
 case 'ratioPair':{const x=16+n,k=[2,3,4][n%3],total=x*(k+1);pair(`Дуга AC, що проходить через M, дорівнює ${total}°. Дуги AM і MC відносяться як ${k}:1. Знайди обидві дуги.`,[k*x,x],fig({A:r,M:r+k*x,C:r+total},[],[arc(r,r+total,`${total}°`)]),'Поділи загальну міру на суму частин відношення.',['Дуга AM, °','Дуга MC, °']);break;}
 case 'ratioTriangle':{const k=[2,4,5,8][n%4],x=180/(k+1);pair(`AB — діаметр. Дуги AC і CB одного півкола відносяться як ${k}:1. Знайди всі кути ABC.`,[x/2,k*x/2,90],fig({A:r,C:r+k*x,B:r+180},['AB','AC','BC'],[],[],{equal:[]}), 'Півколо становить 180°. Знайди обидві дуги, потім кути, які на них спираються.',['∠A, °','∠B, °','∠C, °']);break;}
 case 'original':return {...old.generate(skill,0),id:`${skill}:${index}`,prompt:'На малій дузі AC кола, описаного навколо рівностороннього трикутника ABC, позначено точку M так, що дуга AM удвічі більша за дугу CM. Знайди кути MAC, ACM та AMC (у цьому порядку).'};
 case 'integrated':{const k=[2,3,4,5][n%4],x=120/(k+1);return {...old.generate(skill,index),diagram:fig({A:r,B:r+240,C:r+120,M:r+k*x},['AB','BC','CA','AM','MC']),answer:[x/2,k*x/2,120]};}
 case 'equalArc':{const t=40+2*n;pair(`AB = CD. Мала дуга AB дорівнює ${t}°. Знайди малу дугу CD та ∠CAD.`,[t,t/2],fig({A:r,B:r+t,C:r+180,D:r+180+t},['AB','CD','AC','AD'],[arc(r,r+t,`${t}°`)],[],{equal:['AB','CD']}),'Рівним хордам відповідають рівні малі дуги. Кут CAD спирається на дугу CD.',['Дуга CD, °','∠CAD, °']);break;}
 default:return old.generate(skill,index);
 }
 return {id:`${skill}:${index}`,skill,prompt,mode,answer,diagram,feedback,...(fields?{fields}:{})};
}
export function grade(q,value){if(q.mode==='multi_select')return Array.isArray(value)&&value.length===q.answer.length&&new Set(value).size===value.length&&q.answer.every(a=>value.includes(a));if(q.mode==='numeric_fields')return Array.isArray(value)&&value.length===q.answer.length&&value.every((x,i)=>old.grade({mode:'number',answer:q.answer[i]},x));return old.grade(q,value);}
export const publicQuestion=old.publicQuestion;
