export const version='chem7.1';
export const moduleId='chem-combustion-7';
export const gases={CH4:[1,4],C2H2:[2,2],C2H6:[2,6],C3H8:[3,8],C4H10:[4,10]};
export function combustion(g){const [c,h]=gases[g];const o=c+h/4;const k=Number.isInteger(o)?1:2;return [k,k*o,k*c,k*h/2];}
export const blocks=[
{id:'balance',title:'Рівняння горіння',why:'Щоб знайти витрати кисню для кожного компонента суміші.',theory:'За повного горіння вуглеводнів утворюються CO₂ і H₂O. Зрівнюй C, потім H, потім O; індекси формул не змінюй.',steps:['Записати формули','Зрівняти C','Зрівняти H','Зрівняти O','Перевірити атоми'],skills:['balance']},
{id:'volume',title:'Об’ємні співвідношення',why:'Щоб обчислити витрати кисню без зайвого переходу до молів.',theory:'За однакових температури й тиску об’єми газів пропорційні коефіцієнтам рівняння. V₂=V₁·k₂/k₁. Для води це стосується лише пари.',steps:['Рівняння','Показати відношення об’ємів','Масштабувати об’єми'],skills:['direct','reverse']},
{id:'mixture',title:'Суміш газів',why:'Щоб визначити об’єм кожного пального окремо.',theory:'V компонента = V суміші × φ. Відсотки спочатку переведи у частку одиниці. Сума часток дорівнює 1.',steps:['Показати суміш','Виділити частки','Обчислити об’єми'],skills:['split']},
{id:'oxygen',title:'Витрати кисню для суміші',why:'Щоб урахувати різні витрати кисню на однакові об’єми різних газів.',theory:'Для кожного компонента склади окреме рівняння горіння. Знайди об’єми кисню окремо і додай їх.',steps:['Розділити суміш','Показати рівняння','Знайти витрати окремо','Додати'],skills:['sum']},
{id:'air',title:'Кисень і повітря',why:'У фінальній задачі потрібно знайти об’єм повітря, а не чистого кисню.',theory:'V(O₂)=φ(O₂)·V(повітря). Тому V(повітря)=V(O₂)/φ(O₂). Використовуй частку, задану в умові; 20% — шкільне наближення, 21% — наближений склад сухого повітря.',steps:['Показати склад повітря','Виділити кисень','Перейти до оберненої задачі'],skills:['air']},
{id:'transfer',title:'Об’єднай навички',why:'Перевір, чи можеш застосувати всі дії без готового алгоритму.',theory:'Склади план самостійно. Перевір одиниці та обґрунтуй об’ємні співвідношення.',steps:[],skills:['integrated']},
{id:'final',title:'Задача №7',why:'Самостійне застосування знань.',theory:'',steps:[],skills:['original']}];
export const diagnostics=['balance','direct','reverse','split','sum','air'];
export function generate(skill,index=0){if(!Number.isSafeInteger(index)||index<0)throw Error('index');const n=index%30;const v=12+4*n;const g=['C2H6','C2H2','C4H10'][n%3];const k=combustion(g);let prompt,answer,fields,diagram,feedback;const mk=(p,a,f,d,e)=>{prompt=p;answer=a;fields=f;diagram=d;feedback=e;};
switch(skill){
case 'balance':mk(`Зрівняй рівняння повного горіння ${g}. Запиши найменші цілі коефіцієнти.`,k,[g,'O₂','CO₂','H₂O'],{type:'equation',gas:g},blocks[0].theory);break;
case 'direct':mk(`Повністю згоріло ${v} л ${g}. Знайди об’єми кисню та CO₂.`,[v*k[1]/k[0],v*k[2]/k[0]],['O₂, л','CO₂, л'],{type:'volume',gas:g,given:{gas:v}},blocks[1].theory);break;
case 'reverse':mk(`Під час горіння ${g} утворилося ${k[2]*(n+3)} л CO₂. Знайди об’єми пального й кисню.`,[k[0]*(n+3),k[1]*(n+3)],['Пальне, л','O₂, л'],{type:'volume',gas:g,given:{CO2:k[2]*(n+3)}},blocks[1].theory);break;
case 'split':{const t=40+10*n,p=[25,30,40,60,75][n%5];mk(`Суміш об’ємом ${t} л містить ${p}% етану, решта — етин. Знайди об’єми компонентів.`,[t*p/100,t*(100-p)/100],['C₂H₆, л','C₂H₂, л'],{type:'mixture',gases:['C2H6','C2H2'],total:t,percent:p},blocks[2].theory);break;}
case 'sum':case 'integrated':{const t=40+20*n,p=[20,30,40,60,80][n%5],a=t*p/100,b=t-a,o=a*2.5+b*3.5,air=skill==='integrated';mk(`Суміш ${t} л містить ${p}% етину, решта — етан. Обчисли ${air?'об’єм повітря (20% O₂)':'об’єми кисню для кожного газу та загалом'} для повного горіння.`,air?[o/0.2]:[a*2.5,b*3.5,o],air?['Повітря, л']:['O₂ для етину, л','O₂ для етану, л','Усього O₂, л'],{type:'mixture',gases:['C2H2','C2H6'],total:t,percent:p,...(air?{airPercent:20}:{})},air?blocks[4].theory:blocks[3].theory);break;}
case 'air':{const p=n%2?21:20,t=100+20*n,o=t*p/100;mk(`Для реакції потрібно ${o} л кисню. Знайди об’єм повітря, якщо частка O₂ становить ${p}%.`,[t],['Повітря, л'],{type:'air',oxygen:o,percent:p},blocks[4].theory);break;}
case 'original':mk('Обчисліть об’єм повітря, що витратиться на повне спалювання 40 л суміші, у якій об’ємна частка метану (CH₄) 10%, а решта — це пропан (C₃H₈). Для цієї задачі прийміть об’ємну частку кисню в повітрі 20%.',[940],['Повітря, л'],{type:'none'},'Перевір план розв’язання на іншому прикладі.');break;
default:throw Error('skill');}
return {id:`${skill}:${index}`,version,skill,prompt,answer,fields,mode:'numeric_fields',diagram,feedback,assumption:'Об’єми газів виміряно за однакових температури й тиску.'};}
export function grade(q,values){return Array.isArray(values)&&values.length===q.answer.length&&values.every((v,i)=>{if(!['string','number'].includes(typeof v)||!String(v).trim())return false;const x=Number(String(v).replace(',','.'));return Number.isFinite(x)&&Math.abs(x-q.answer[i])<1e-7;});}
export function publicQuestion(q){const {answer,feedback,...safe}=q;return safe;}
export function debtForError(count){return Math.min(5,Math.max(1,count));}
export const remediationSkill=skill=>skill==='original'?'integrated':skill;
