export function moduleForHash(catalog,hash){const id=hash==='#module303'?'module303':hash.startsWith('#module/')?decodeURIComponent(hash.slice(8)):hash.startsWith('#material/')?hash.slice(10):null;return catalog.modules.find(m=>m.id===id)}
export function moduleTrail(catalog,m){const subject=catalog.subjects.find(s=>s.id===m.subjectId),grade=catalog.grades.find(g=>g.id===m.gradeId);return [{label:'Предмети',href:'#catalog'},{label:subject.title,href:'#catalog/'+m.subjectId},{label:grade.title,href:'#catalog/'+m.subjectId+'/'+m.gradeId},{label:m.section,href:'#catalog/'+m.subjectId+'/'+m.gradeId+'/'+m.sectionId},{label:m.topic,href:'#catalog/'+m.subjectId+'/'+m.gradeId+'/'+m.sectionId+'/'+m.topicId},{label:m.title}]}
export function catalogView(catalog,hash){
 const [subjectId,gradeId,sectionId,topicId]=(hash||'#catalog').split('/').slice(1);
 const crumbs=[{label:'Предмети',href:'#catalog'}];let modules=catalog.modules;
 if(!subjectId)return {title:'Оберіть предмет',crumbs,folders:catalog.subjects.map(s=>({title:s.title,href:'#catalog/'+s.id,disabled:!modules.some(m=>m.subjectId===s.id)}))};
 const subject=catalog.subjects.find(s=>s.id===subjectId);if(!subject)throw Error('Предмет не знайдено');modules=modules.filter(m=>m.subjectId===subjectId);crumbs.push({label:subject.title,href:'#catalog/'+subjectId});
 if(!gradeId)return {title:subject.title,crumbs,folders:catalog.grades.filter(g=>modules.some(m=>m.gradeId===g.id)).map(g=>({title:g.title,href:'#catalog/'+subjectId+'/'+g.id}))};
 const grade=catalog.grades.find(g=>g.id===gradeId);if(!grade)throw Error('Клас не знайдено');modules=modules.filter(m=>m.gradeId===gradeId);crumbs.push({label:grade.title,href:'#catalog/'+subjectId+'/'+gradeId});
 if(!sectionId)return {title:grade.title,crumbs,folders:[...new Map(modules.map(m=>[m.sectionId,{title:m.section,href:'#catalog/'+subjectId+'/'+gradeId+'/'+m.sectionId}])).values()]};
 modules=modules.filter(m=>m.sectionId===sectionId);if(!modules.length)throw Error('Розділ не знайдено');const section=modules[0].section;crumbs.push({label:section,href:'#catalog/'+subjectId+'/'+gradeId+'/'+sectionId});
 if(!topicId)return {title:section,crumbs,folders:[...new Map(modules.map(m=>[m.topicId,{title:m.topic,href:'#catalog/'+subjectId+'/'+gradeId+'/'+sectionId+'/'+m.topicId}])).values()]};
 modules=modules.filter(m=>m.topicId===topicId);if(!modules.length)throw Error('Тему не знайдено');crumbs.push({label:modules[0].topic});return {title:modules[0].topic,crumbs,modules};
}
