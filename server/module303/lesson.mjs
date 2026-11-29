// Pure data and deterministic generators; no dependencies. Keep answer keys server-side.
export const version='303.1';
export const profiles=['A','S','V'];
export const blocks=[
 ['triangle','Вписаний трикутник та описане коло',['Трикутник вписаний у коло, якщо всі його вершини лежать на колі.','Коло, що проходить через усі вершини трикутника, називають описаним навколо нього.'],['Трикутник','Описати коло','Виділити вершини'],['vertices','recognize']],
 ['arcs','Хорди та дуги',['Хорда — відрізок, що сполучає дві точки кола.','Дуга — частина кола. Кінці хорди, яка не є діаметром, визначають малу та велику дуги. Разом вони становлять 360°.'],['Дві точки','Побудувати хорду','Виділити малу дугу','Виділити велику дугу'],['chord','major','minor']],
 ['central','Центральний кут',['Вершина центрального кута лежить у центрі кола.','Градусна міра малої дуги дорівнює градусній мірі відповідного центрального кута, меншого за 180°.'],['Точки і центр','Провести радіуси','Виділити кут','Показати відповідну дугу'],['centralIdentify','centralArc','centralAngle']],
 ['intercept','Вписаний кут та його дуга',['Вершина вписаного кута лежить на колі, а його сторони перетинають коло в інших точках.','Дуга, на яку спирається кут, має кінці на сторонах кута і не містить його вершини.'],['Три точки','Побудувати кут','Виділити вершину','Показати потрібну дугу','Перенести вершину на іншу дугу'],['vertex','interceptSmall','interceptLarge']],
 ['theorem','Теорема про вписаний кут',['Вписаний кут дорівнює половині градусної міри дуги, на яку він спирається.','Для знаходження дуги за кутом помнож його градусну міру на два.'],['Показати дугу','Побудувати вписаний кут','Порівняти кут і дугу','Розглянути тупий кут'],['angleSmall','angleLarge','arcFromAngle']],
 ['equal','Рівні хорди та рівні дуги',['Рівним хордам одного кола відповідають рівні малі дуги.','Сторони вписаного рівностороннього трикутника — три рівні хорди, які ділять коло на три рівні дуги.'],['Дві рівні хорди','Виділити відповідні дуги','Рівносторонній трикутник','Три рівні дуги'],['equalArc','equalParts']],
 ['ratio','Поділ дуги у відношенні 2:1',['Дві дуги у відношенні 2:1 складаються разом із трьох рівних умовних частин.','Поділи загальну градусну міру на три. Більша дуга містить дві частини, менша — одну.'],['Початкова дуга','Позначити точку поділу','Три рівні частини','Обчислити частини'],['ratioSmall','ratioBig','ratioWhole']],
 ['final','Самостійне розв’язання задачі №303',['На малій дузі AC кола, описаного навколо рівностороннього трикутника ABC, позначено точку M так, що дуга AM удвічі більша за дугу CM. Знайдіть кути трикутника AMC.'],['Умова','Показати трикутник AMC'],['original']]
].map(([id,title,theory,steps,skills])=>({id,title,theory,steps,skills}));
const rad=a=>a*Math.PI/180;
export const point=a=>[150+105*Math.cos(rad(a)),150-105*Math.sin(rad(a))];
export function arcPath(a,b,r=105){const p=t=>[150+r*Math.cos(rad(t)),150-r*Math.sin(rad(t))];return `M ${p(a).join(' ')} A ${r} ${r} 0 ${b-a>180?1:0} 0 ${p(b).join(' ')}`;}
export function generate(skill,index=0){
 if(!Number.isInteger(index)||index<0)throw Error('invalid index');
 const n=index%30, rot=(index*37)%360, v=40+4*n, t=30+3*n, big=200+4*n;
 let points={A:rot,B:rot+v,C:rot+v+(360-v)/2},edges=[],arcs=[],labels=[],prompt='',answer='',mode='number',marks=[];
 const arc=(a,b,label='')=>({a,b,label}); const set=(p,a,e=[],ar=[],m=[])=>{prompt=p;answer=a;edges=e;arcs=ar;marks=m;};
 switch(skill){
 case 'vertices': points={A:rot,B:rot+120,C:rot+240};set('Скільки вершин цього вписаного трикутника лежить на колі?',3,['AB','BC','CA']);break;
 case 'recognize': mode='choice';{const yes=n%2===0; points={A:rot,B:rot+120,C:yes?rot+240:{angle:rot+240,radius:70}};set('Чи є цей трикутник вписаним?',yes?'yes':'no',['AB','BC','CA']);}break;
 case 'chord': mode='edge';points={A:rot,B:rot+v,O:null};set('Вибери хорду на рисунку.','AB',['AB','OA','OB']);break;
 case 'major':set(`Мала дуга AB дорівнює ${v}°. Знайди велику дугу AB.`,360-v,[],[arc(rot,rot+v,`${v}°`),arc(rot+v,rot+360,'?')]);break;
 case 'minor':set(`Велика дуга AB дорівнює ${360-v}°. Знайди малу дугу AB.`,v,[],[arc(rot+v,rot+360,`${360-v}°`),arc(rot,rot+v,'?')]);break;
 case 'centralIdentify':mode='point';points.O=null;set('Вкажи вершину центрального кута.','O',['OA','OB']);break;
 case 'centralArc':points.O=null;set(`Центральний кут AOB дорівнює ${v}°. Знайди малу дугу AB.`,v,['OA','OB'],[arc(rot,rot+v,'?')],[{vertex:'O',ends:'AB',label:`${v}°`}]);break;
 case 'centralAngle':points.O=null;set(`Мала дуга AB дорівнює ${v}°. Знайди кут AOB.`,v,['OA','OB'],[arc(rot,rot+v,`${v}°`)],[{vertex:'O',ends:'AB',label:'?'}]);break;
 case 'vertex':mode='point';set('Вкажи вершину вписаного кута ACB.','C',['CA','CB']);break;
 case 'interceptSmall':case 'interceptLarge':{mode='arc';const small=skill==='interceptSmall';points.C=small?rot+v+(360-v)/2:rot+v/2;set('Вибери дугу, на яку спирається кут ACB.',small?'small':'large',['CA','CB'],[{...arc(rot,rot+v),id:'small'},{...arc(rot+v,rot+360),id:'large'}]);break;}
 case 'angleSmall':set(`Дуга AB дорівнює ${v}°. Знайди вписаний кут ACB.`,v/2,['CA','CB'],[arc(rot,rot+v,`${v}°`)],[{vertex:'C',ends:'AB',label:'?'}]);break;
 case 'angleLarge':points={A:rot,B:rot+360-big,C:rot+(360-big)/2};set(`Кут ACB спирається на дугу ${big}°. Знайди кут.`,big/2,['CA','CB'],[arc(rot+360-big,rot+360,`${big}°`)],[{vertex:'C',ends:'AB',label:'?'}]);break;
 case 'arcFromAngle':{const a=2*t;points={A:rot,B:rot+a,C:rot+a+(360-a)/2};set(`Вписаний кут ACB дорівнює ${t}°. Знайди його дугу.`,a,['CA','CB'],[arc(rot,rot+a,'?')],[{vertex:'C',ends:'AB',label:`${t}°`}]);break;}
 case 'equalArc':points={A:rot,B:rot+v,C:rot+180,D:rot+180+v};set(`Хорди AB і CD рівні. Мала дуга AB дорівнює ${v}°. Знайди малу дугу CD.`,v,['AB','CD'],[arc(rot,rot+v,`${v}°`),arc(rot+180,rot+180+v,'?')]);break;
 case 'equalParts':{const k=3+n%4;points=Object.fromEntries(Array.from({length:k},(_,j)=>[String.fromCharCode(65+j),rot+360*j/k]));const names=Object.keys(points);set(`Вершини правильного ${k}-кутника ділять коло на ${k} рівних дуг. Знайди одну дугу.`,360/k,names.map((x,j)=>x+names[(j+1)%k]));break;}
 case 'ratioSmall':case 'ratioBig':case 'ratioWhole':{const x=20+n;points={A:rot,M:rot+2*x,C:rot+3*x};const whole=skill==='ratioWhole';set(whole?`Дуга AM удвічі більша за MC. Дуга MC = ${x}°. Знайди всю малу дугу AC.`:`Мала дуга AC дорівнює ${3*x}°. Дуга AM удвічі більша за MC. Знайди дугу ${skill==='ratioSmall'?'MC':'AM'}.`,whole?3*x:skill==='ratioSmall'?x:2*x,[],[arc(rot,rot+2*x),arc(rot+2*x,rot+3*x)]);break;}
 case 'original':case 'integrated':{const original=skill==='original';const k=original?2:[2,3,4,5][n%4];const small=120/(k+1);points={A:210,B:90,C:330,M:330-small};mode='triple';set(`ABC — рівносторонній трикутник, M лежить на малій дузі AC, дуга AM у ${k} рази більша за MC. Знайди кути MAC, ACM та AMC (у цьому порядку).`,[small/2,k*small/2,120],['AB','BC','CA','AM','MC']);break;}
 default:throw Error('Unknown skill '+skill);
 }
 // Coordinates and geometry are authoritative, never guessed from rendered pixels.
 return {id:`${skill}:${index}`,skill,prompt,mode,answer,diagram:{points,edges,arcs,marks,labels},feedback:feedback(skill)};
}
function feedback(skill){if(skill.startsWith('ratio'))return 'Додай частини відношення. Поділи всю дугу на їхню суму.';if(skill.startsWith('intercept')||skill==='vertex')return 'Знайди вершину кута. Потрібна дуга не містить цієї вершини.';if(skill.startsWith('central'))return 'Центральний кут має вершину в центрі; мала дуга має таку саму градусну міру.';if(skill.startsWith('angle')||skill==='arcFromAngle')return 'Вписаний кут дорівнює половині дуги, на яку спирається.';if(skill.startsWith('equal'))return 'Рівним хордам відповідають рівні малі дуги; повне коло — 360°.';if(skill==='major'||skill==='minor')return 'Мала і велика дуги разом становлять 360°.';if(skill==='original'||skill==='integrated')return 'Спочатку знайди дуги, потім визнач дугу кожного кута. Перевір суму кутів.';return 'Переглянь означення та розташування точок на рисунку.';}
export function grade(q,value){const num=(x,y)=>String(x??'').trim()!==''&&Number.isFinite(Number(x))&&Math.abs(Number(x)-y)<1e-7;return q.mode==='triple'?Array.isArray(value)&&value.length===3&&value.every((x,i)=>num(x,q.answer[i])):q.mode==='number'?num(value,q.answer):value===q.answer;}
export function publicQuestion(q){const {answer,feedback,...safe}=q;return safe;}
export function start(block=0,curriculum=blocks){return {block,queue:curriculum[block].skills.map(skill=>({skill,index:0})),errors:0,attempts:[],counts:{},status:'active'};}
// Pure reducer: persistence, authentication, transaction/idempotency belong to server.
export function submit(state,value,requestId,makeQuestion=generate,checkAnswer=grade){if(state.attempts.some(a=>a.requestId===requestId))return state;if(state.status!=='active'||!state.queue.length||!requestId)throw Error('invalid submission');const s=structuredClone(state), item=s.queue.shift(),q=makeQuestion(item.skill,item.index),correct=checkAnswer(q,value);s.attempts.push({requestId,questionId:q.id,skill:q.skill,answer:value,correct});if(!correct){s.errors++;const skill=item.skill==='original'?'integrated':item.skill;const added=Math.min(s.errors,5);for(let i=0;i<added;i++){s.counts[skill]=(s.counts[skill]??0)+1;s.queue.push({skill,index:s.counts[skill]});} // retry original after remedial examples
 if(item.skill==='original')s.queue.push(item);
 s.lastFeedback={added,message:q.feedback,review:s.errors%5===0};}else s.lastFeedback=null;if(!s.queue.length)s.status='passed';return s;}
export function teacherOverride(state,authorized){if(authorized!==true)throw Error('teacher authorization required');if(state.status!=='active')throw Error('not active');return {...state,status:'teacher_override',waived:state.queue.length,queue:[]};}
