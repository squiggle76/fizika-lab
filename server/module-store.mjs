// Leave module303's existing storage and RPCs intact; namespace all new modules.
export function moduleStore(base){
 const db=base.db;
 if(db)db.exec(`CREATE TABLE IF NOT EXISTS learning_progress(module_id TEXT NOT NULL,profile TEXT NOT NULL CHECK(profile IN ('A','S','V')),revision INTEGER NOT NULL,state TEXT NOT NULL,PRIMARY KEY(module_id,profile));
 CREATE TABLE IF NOT EXISTS learning_events(seq INTEGER PRIMARY KEY,module_id TEXT NOT NULL,profile TEXT NOT NULL,request_id TEXT NOT NULL,kind TEXT NOT NULL,at TEXT NOT NULL,payload TEXT NOT NULL,UNIQUE(module_id,profile,request_id));
 CREATE TRIGGER IF NOT EXISTS learning_events_no_update BEFORE UPDATE ON learning_events BEGIN SELECT RAISE(ABORT,'append-only history'); END;
 CREATE TRIGGER IF NOT EXISTS learning_events_no_delete BEFORE DELETE ON learning_events BEGIN SELECT RAISE(ABORT,'append-only history'); END;
 CREATE TRIGGER IF NOT EXISTS learning_progress_no_delete BEFORE DELETE ON learning_progress BEGIN SELECT RAISE(ABORT,'no progress reset'); END;
 CREATE TRIGGER IF NOT EXISTS learning_forward BEFORE UPDATE ON learning_progress WHEN NEW.revision!=OLD.revision+1 OR json_extract(NEW.state,'$.block')<json_extract(OLD.state,'$.block') BEGIN SELECT RAISE(ABORT,'progress must move forward'); END;`);
 const old=id=>id==='module303';
 const cloud=async(...args)=>{try{return await base.rest(...args)}catch(e){if(/\(404\)/.test(e.message))throw Object.assign(new Error('Потрібна SQL-міграція learning_modules. Геометрію збережено.'),{status:503});throw e}};
 const event=(m,p,id,kind,data)=>db.prepare('INSERT INTO learning_events(module_id,profile,request_id,kind,at,payload) VALUES(?,?,?,?,?,?)').run(m,p,id,kind,new Date().toISOString(),JSON.stringify(data));
 const conflict=()=>{throw Object.assign(new Error('Стан змінився. Оновіть модуль.'),{status:409})};
 if(db)for(const [table,events,key,name] of [['progress','events','profile','progress_forward'],['learning_progress','learning_events','module_id','learning_forward']]){
  db.exec(`DROP TRIGGER IF EXISTS ${name}; CREATE TRIGGER ${name} BEFORE UPDATE ON ${table}
   WHEN NEW.revision!=OLD.revision+1 OR (json_extract(NEW.state,'$.block')<json_extract(OLD.state,'$.block') AND NOT EXISTS(
    SELECT 1 FROM ${events} e WHERE e.profile=OLD.profile ${key==='module_id'?'AND e.module_id=OLD.module_id':''}
    AND e.kind='override' AND json_extract(e.payload,'$.action')='restart'
    AND json_extract(e.payload,'$.previousRevision')=OLD.revision
    AND json_extract(e.payload,'$.previousState')=json(OLD.state)
    AND json_extract(e.payload,'$.nextState')=json(NEW.state)
   )) BEGIN SELECT RAISE(ABORT,'progress must move forward'); END;`);
 }
 const read=async(p,m='module303')=>{if(old(m))return base.read(p);if(!db)return (await cloud(`learning_progress?module_id=eq.${m}&profile=eq.${p}&select=revision,state`))[0]||null;const r=db.prepare('SELECT revision,state FROM learning_progress WHERE module_id=? AND profile=?').get(m,p);return r?{revision:r.revision,state:JSON.parse(r.state)}:null};
 const localRead=(p,m)=>{const r=db.prepare('SELECT revision,state FROM learning_progress WHERE module_id=? AND profile=?').get(m,p);return r?{revision:r.revision,state:JSON.parse(r.state)}:null};
 return {
  session:base.session.bind(base),newSession:base.newSession.bind(base),updateSession:base.updateSession.bind(base),limit:base.limit.bind(base),close:base.close.bind(base),read,
  async restart(p,b,s,signature,teacher,m='module303'){
   if(!db){try{return await base.rest('rpc/learning_restart','POST',{p_module:m,p_profile:p,p_request_id:b.requestId,p_revision:b.revision,p_cycle:b.cycle,p_state:s,p_signature:signature,p_teacher_session:teacher})}catch(e){if(/\(404\)/.test(e.message))throw Object.assign(new Error('Для нового циклу потрібна міграція teacher_restart. Історію не змінено.'),{status:503});throw e}}
   return base.tx(()=>{
    const auth=db.prepare('SELECT admin_until,expires FROM sessions WHERE id=?').get(teacher);
    if(!auth||auth.admin_until<=Date.now()||auth.expires<=Date.now())throw Object.assign(new Error('Потрібен вхід викладача.'),{status:403});
    const table=old(m)?'progress':'learning_progress',events=old(m)?'events':'learning_events',where=old(m)?'profile=?':'profile=? AND module_id=?',args=old(m)?[p]:[p,m];
    const row=db.prepare(`SELECT revision,state FROM ${table} WHERE ${where}`).get(...args);
    const prior=db.prepare(`SELECT payload FROM ${events} WHERE ${where} AND request_id=?`).get(...args,b.requestId);
    if(prior){if(JSON.parse(prior.payload).signature!==signature)conflict();return {revision:row.revision,state:JSON.parse(row.state)}}
    const before=row&&JSON.parse(row.state);
    if(!row||row.revision!==b.revision||before.cycle!==b.cycle)conflict();
    const payload={action:'restart',signature,teacherSession:teacher,moduleId:m,cycle:before.cycle,runId:before.runId||'legacy',nextRunId:s.runId,previousRevision:row.revision,previousState:before,nextState:s,waived:[]};
    if(old(m))base.event(p,b.requestId,'override',payload);else event(m,p,b.requestId,'override',payload);
    db.prepare(`UPDATE ${table} SET revision=?,state=? WHERE ${where}`).run(row.revision+1,JSON.stringify(s),...args);
    return {revision:row.revision+1,state:s};
   });
  },
  async init(p,s,v,m='module303'){if(old(m))return base.init(p,s,v);if(!db)return cloud('rpc/learning_init','POST',{p_module:m,p_profile:p,p_state:s,p_version:v});return base.tx(()=>{if(!localRead(p,m)){db.prepare('INSERT INTO learning_progress VALUES(?,?,?,?)').run(m,p,0,JSON.stringify(s));event(m,p,s.cycle,'start',{version:v,moduleId:m,cycle:s.cycle})}return localRead(p,m)})},
  async previous(p,id,m='module303'){if(old(m))return base.previous(p,id);if(!db)return (await cloud(`learning_events?module_id=eq.${m}&profile=eq.${p}&request_id=eq.${encodeURIComponent(id)}&select=payload`))[0]?.payload||null;const r=db.prepare('SELECT payload FROM learning_events WHERE module_id=? AND profile=? AND request_id=?').get(m,p,id);return r?JSON.parse(r.payload):null},
  async commit(p,b,kind,s,e,sig,m='module303'){if(old(m))return base.commit(p,b,kind,s,e,sig);if(!db)return cloud('rpc/learning_commit','POST',{p_module:m,p_profile:p,p_request_id:b.requestId,p_revision:b.revision,p_cycle:b.cycle,p_kind:kind,p_state:s,p_event:e,p_signature:sig});return base.tx(()=>{const previous=db.prepare('SELECT payload FROM learning_events WHERE module_id=? AND profile=? AND request_id=?').get(m,p,b.requestId),r=localRead(p,m);if(previous){if(JSON.parse(previous.payload).signature!==sig)conflict();return r}if(!r||r.revision!==b.revision||r.state.cycle!==b.cycle)conflict();db.prepare('UPDATE learning_progress SET revision=?,state=? WHERE module_id=? AND profile=?').run(r.revision+1,JSON.stringify(s),m,p);event(m,p,b.requestId,kind,e);return {revision:r.revision+1,state:s}})},
  async history(p,m='module303'){if(old(m))return base.history(p);if(db)return db.prepare('SELECT seq,kind,at,payload FROM learning_events WHERE module_id=? AND profile=? ORDER BY seq').all(m,p).map(e=>({...e,payload:JSON.parse(e.payload)}));const rows=[];for(let offset=0;;offset+=500){const page=await cloud(`learning_events?module_id=eq.${m}&profile=eq.${p}&select=seq,kind,at,payload&order=seq.asc&limit=500&offset=${offset}`);rows.push(...page);if(page.length<500)return rows}},
  async lastActivity(p,m='module303'){if(db)return db.prepare(old(m)?'SELECT at FROM events WHERE profile=? ORDER BY seq DESC LIMIT 1':'SELECT at FROM learning_events WHERE profile=? AND module_id=? ORDER BY seq DESC LIMIT 1').get(...(old(m)?[p]:[p,m]))?.at||null;const rows=await cloud(`${old(m)?'lab303':'learning'}_events?profile=eq.${p}${old(m)?'':'&module_id=eq.'+m}&select=at&order=seq.desc&limit=1`);return rows[0]?.at||null}
 };
}
