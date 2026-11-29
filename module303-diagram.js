// Shared SVG primitive for the supplied scene/question descriptors; no grading here.
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const polar=(angle,r=105)=>[150+r*Math.cos(angle*Math.PI/180),150-r*Math.sin(angle*Math.PI/180)];
export function arcPath(a,b,r=105){return `M ${polar(a,r).join(' ')} A ${r} ${r} 0 ${b-a>180?1:0} 0 ${polar(b,r).join(' ')}`}
export function diagram(d,mode='',selected=''){
 if(d.panels)return `<div class="m303-panels" role="group" aria-label="Рисунки для порівняння">${d.panels.map(p=>`<label class="m303-panel"><input type="checkbox" name="panel" value="${escape(p.id)}"> Рисунок ${escape(p.id)}${diagram(p)}</label>`).join('')}</div>`;
 const coords=Object.fromEntries(Object.entries(d.points).map(([name,v])=>[name,v===null?[150,150]:typeof v==='object'?polar(v.angle,v.radius):polar(v)]));
 const hit=(kind,id,label)=>mode===kind?` role="button" tabindex="0" data-answer="${escape(id)}" aria-label="${escape(label)}" aria-pressed="${id===selected}"`:'';
 let svg=`<svg viewBox="0 0 300 300" class="m303-diagram" role="group" aria-label="Геометричне креслення">${d.circle===false?'':`<circle cx="150" cy="150" r="${Number(d.radius??105)}" fill="none" stroke="#a6b8c4" stroke-width="1.5"/>`}`;
 for(const edge of d.edges||[]){const [a,b]=[coords[edge[0]],coords[edge[1]]];if(!a||!b)continue;
  svg+=`<g${hit('edge',edge,'Хорда або відрізок '+edge)}><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${selected===edge?'#b34d13':'#24465b'}" stroke-width="3"/>${mode==='edge'?`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="18"/>`:''}</g>`;
  if(d.equal?.includes(edge)){const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);svg+=`<path d="M ${x-5*dy/len} ${y+5*dx/len} L ${x+5*dy/len} ${y-5*dx/len}" stroke="#24465b" stroke-width="2"/>`}
 }
 for(const arc of d.arcs||[]){const mid=polar((arc.a+arc.b)/2,123);svg+=`<g${hit('arc',arc.id,'Дуга '+(arc.id==='small'?'1':arc.id==='large'?'2':arc.id||''))}><path d="${arcPath(arc.a,arc.b)}" fill="none" stroke="${selected===arc.id?'#b34d13':'#087c78'}" stroke-width="4"/>${mode==='arc'?`<path d="${arcPath(arc.a,arc.b)}" fill="none" stroke="transparent" stroke-width="18"/>`:''}${arc.label?`<text x="${mid[0]}" y="${mid[1]}" text-anchor="middle">${escape(arc.label)}</text>`:''}</g>`}
 for(const m of d.marks||[]){const v=coords[m.vertex],a=coords[m.ends[0]],b=coords[m.ends[1]];if(!v||!a||!b)continue;
  const t=Math.atan2(a[1]-v[1],a[0]-v[0]);let delta=Math.atan2(b[1]-v[1],b[0]-v[0])-t;while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
  const r=22,p=[v[0]+r*Math.cos(t),v[1]+r*Math.sin(t)],q=[v[0]+r*Math.cos(t+delta),v[1]+r*Math.sin(t+delta)],mid=t+delta/2;
  svg+=`<path d="M ${p.join(' ')} A ${r} ${r} 0 0 ${delta>0?1:0} ${q.join(' ')}" fill="none" stroke="#a35816" stroke-width="1.5"/><text x="${v[0]+39*Math.cos(mid)}" y="${v[1]+39*Math.sin(mid)}" text-anchor="middle">${escape(m.label)}</text>`;
 }
 for(const [name,p] of Object.entries(coords)){const dx=p[0]-150,dy=p[1]-150,len=Math.hypot(dx,dy)||1;svg+=`<g${hit('point',name,'Точка '+name)}>${mode==='point'?`<circle cx="${p[0]}" cy="${p[1]}" r="15" fill="transparent"/>`:''}<circle cx="${p[0]}" cy="${p[1]}" r="${d.highlight?.includes(name)?6:4}" fill="${selected===name?'#b34d13':'#24465b'}"/><text x="${p[0]+(len===1?12:15*dx/len)}" y="${p[1]+(len===1?-10:15*dy/len)+4}" text-anchor="middle">${escape(name)}</text></g>`}
 return svg+'</svg>';
}

export function answerFields(q){
 const labels=q.mode==='numeric_fields'?q.fields:q.mode==='triple'?['Кут MAC, °','Кут ACM, °','Кут AMC, °']:[];
 if(labels.length)return labels.map((label,i)=>`<label>${escape(label)} <input name="v${i}" type="text" inputmode="decimal" autocomplete="off" required></label>`).join('');
 if(q.mode==='number')return '<label>Відповідь <input name="value" type="text" inputmode="decimal" autocomplete="off" required></label>';
 if(q.mode==='choice')return '<div class="m303-row"><button type="button" class="secondary" data-choice="yes">Так</button><button type="button" class="secondary" data-choice="no">Ні</button></div>';
 if(q.mode==='multi_select')return '<p class="m303-muted">Можна обрати кілька рисунків.</p>';
 return '<p class="m303-muted">Обери елемент на кресленні мишею або клавішами Tab та Enter.</p>';
}
export function readAnswer(q,form,selected){
 const norm=x=>String(x??'').trim().replace(',','.');
 if(q.mode==='multi_select')return form.getAll('panel').map(String);
 if(q.mode==='numeric_fields'||q.mode==='triple')return Array.from({length:q.mode==='triple'?3:q.fields.length},(_,i)=>norm(form.get('v'+i)));
 return q.mode==='number'?norm(form.get('value')):selected;
}
