import {combustion,gases,generate} from '../lesson.mjs';
const fmt=x=>String(Math.round(x*1e6)/1e6).replace('.',',');
const parse=x=>x==null||String(x).trim()===''?NaN:Number(String(x).replace(',','.'));
const eq=(g,k)=>`${k[0]}${g} + ${k[1]}O₂ → ${k[2]}CO₂ + ${k[3]}H₂O`;
const same=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-7;
export function explain(q,values=[],attempt=1){
 if(q.skill==='original')return {title:'Розбери інший приклад',...explain(generate('integrated',Math.max(0,attempt-1)),[],attempt),originalProtected:true};
 const a=q.answer, v=values.map(parse), d=q.diagram, s=q.skill; let diagnosis='',steps=[],visual={},alt=[];
 if(s==='balance'){
 const [c,h]=gases[d.gas], k=combustion(d.gas); const valid=v.length===4&&v.every(x=>Number.isFinite(x)&&x>=0);const L=valid?[v[0]*c,v[0]*h,2*v[1]]:[], R=valid?[v[2],2*v[3],2*v[2]+v[3]]:[];
 const bad=valid?['C','H','O'].filter((_,i)=>!same(L[i],R[i])):[];
 diagnosis=!valid?'Потрібні чотири числові коефіцієнти.':bad.length?`Не збігається кількість атомів: ${bad.join(', ')}. Ліворуч ${L.join(' / ')}, праворуч ${R.join(' / ')} (C / H / O).`:v.every((x,i)=>same(x,k[i]))?'Атоми зрівняно, коефіцієнти найменші.':'Перевір, чи всі коефіцієнти є найменшими додатними цілими числами.';
 steps=[`Формули речовин не змінюємо: ${d.gas} + O₂ → CO₂ + H₂O.`,`Одна молекула пального містить ${c} атомів C і ${h} атомів H. Спочатку зрівнюємо C, потім H.`,`На одну молекулу пального потрібно ${fmt(c+h/4)} молекул O₂ у стехіометричному співвідношенні. ${k[0]===2?'Множимо всі коефіцієнти на 2, щоб отримати цілі числа.':'Дробів немає.'}`,eq(d.gas,k)];visual={type:'atomLedger',gas:d.gas,left:L,right:R,correct:k};alt=[`Перевір готовий запис: C = ${c*k[0]}, H = ${h*k[0]}, O = ${2*k[1]} з кожного боку.`,`Уяви ${k[0]} карток пального, ${k[1]} карток O₂; перегрупуй атоми в ${k[2]} карток CO₂ та ${k[3]} карток H₂O.`];
 }else if(s==='direct'||s==='reverse'){
 const k=combustion(d.gas), direct=s==='direct', given=direct?d.given.gas:d.given.CO2, from=direct?k[0]:k[2], targets=direct?[k[1],k[2]]:[k[0],k[1]];
 diagnosis=v.some((x,i)=>same(x,given*from/targets[i])&&!same(x,a[i]))?'Один із результатів відповідає оберненому відношенню коефіцієнтів. Перевір напрям пропорції.':'Зістав кожну відповідь із коефіцієнтами відповідних речовин.';
 steps=[eq(d.gas,k),`Відомий об’єм ${fmt(given)} л відповідає ${from} частинам. Одна частина: ${fmt(given)}/${from} = ${fmt(given/from)} л.`,...targets.map((t,i)=>`${q.fields[i]}: ${fmt(given/from)} × ${t} = ${fmt(a[i])} л.`)];visual={type:'volumeRatio',labels:[direct?d.gas:'CO₂',...q.fields],ratio:[from,...targets],values:[given,...a]};alt=[`Через мольні співвідношення: n(відомої) = V/Vₘ, n(шуканої) = n(відомої)·k(шуканої)/k(відомої), V(шуканої) = n(шуканої)·Vₘ. Спільний Vₘ скорочується.`,`Перевір обернено: ${fmt(a[0])}/${targets[0]} × ${from} = ${fmt(given)} л.`];
 }else if(s==='split'){
 const {total:t,percent:p}=d;diagnosis='Перевір перетворення відсотків у частку та суму двох об’ємів.';steps=[`Загальний об’єм ${t} л — це 100%.`,`${p}% = ${fmt(p/100)}; решта ${100-p}% = ${fmt(1-p/100)}.`,`${t} × ${fmt(p/100)} = ${fmt(a[0])} л; ${t} − ${fmt(a[0])} = ${fmt(a[1])} л.`];visual={...d,values:a};alt=[`Один відсоток становить ${fmt(t/100)} л. Помнож на ${p} та ${100-p}.`,`Контроль: ${fmt(a[0])} + ${fmt(a[1])} = ${t} л.`];
 }else if(s==='air'){
 const {oxygen:o,percent:p}=d;diagnosis=same(v[0],o*p/100)?'Введене число відповідає множенню на частку. Тут відомий кисень, а шукаємо всю суміш.':'Перевір, чи шукаєш повітря, а не кисень.';steps=[`У 100 л повітря є ${p} л O₂.`,`Для ${fmt(o)} л O₂ потрібно ${fmt(o)}/${p} порцій по 100 л.`,`V(повітря) = ${fmt(o)}/${fmt(p/100)} = ${fmt(a[0])} л.`];visual={...d,total:a[0]};alt=[`Рівняння: ${fmt(p/100)} × V = ${fmt(o)}. Знайди V.`,`Перевірка: ${fmt(a[0])} × ${fmt(p/100)} = ${fmt(o)} л O₂.`];
 }else if(s==='sum'||s==='integrated'){
 const {total:t,percent:p,gases:gs}=d;const f=[t*p/100,t*(100-p)/100],k=gs.map(combustion),o=f.map((x,i)=>x*k[i][1]/k[i][0]),sum=o[0]+o[1];diagnosis='Перевір об’єми компонентів, витрати кисню для кожного та їхню суму. За одним кінцевим числом неможливо точно встановити причину помилки.';steps=[`Компоненти: ${t} × ${fmt(p/100)} = ${fmt(f[0])} л; решта ${fmt(f[1])} л.`,...gs.map((g,i)=>`${eq(g,k[i])}; ${fmt(f[i])} × ${k[i][1]}/${k[i][0]} = ${fmt(o[i])} л O₂.`),`Усього ${fmt(o[0])} + ${fmt(o[1])} = ${fmt(sum)} л O₂.`,...(s==='integrated'?[`Повітря: ${fmt(sum)}/${fmt(d.airPercent/100)} = ${fmt(a[0])} л.`]:[])];visual={type:'oxygenSum',labels:gs,fuel:f,oxygen:o,...(s==='integrated'?{air:a[0],percent:d.airPercent}:{})};alt=[`Перевір кожну гілку окремо. Для ${fmt(f[0])} л першого газу потрібно ${fmt(o[0])} л O₂, для ${fmt(f[1])} л другого — ${fmt(o[1])} л.`,`Межі потреби кисню: від ${fmt(t*Math.min(...k.map(x=>x[1]/x[0])))} до ${fmt(t*Math.max(...k.map(x=>x[1]/x[0])))} л.`];
 }else throw Error('unknown skill');
 const mode=attempt<=1?'worked':attempt===2?'visual':attempt===3?'prerequisite':attempt===4?'guided':'review';
 return {title:'Розбір завдання',diagnosis,mode,steps,visual,alternative:alt[(Math.max(2,attempt)-2)%alt.length],control:attempt>=3?'Поясни, яку величину знаходиш і чому обираєш саме цю дію. Потім розв’яжи новий приклад.':null,answer:a};
}
