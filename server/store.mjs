import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
const conflict=message=>{throw Object.assign(new Error(message),{status:409})};
const failure=(status,message)=>{throw Object.assign(new Error(message),{status})};
export async function createStore(path){
 if(process.env.SUPABASE_URL&&(process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY))return new SupabaseStore();
 if(process.env.VERCEL||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY)throw new Error('Configure SUPABASE_URL and SUPABASE_SECRET_KEY. Ephemeral SQLite is forbidden on Vercel.');
 await mkdir(dirname(path),{recursive:true});return new LocalStore(path);
}
class LocalStore{
 constructor(path){this.db=new DatabaseSync(path);this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS progress(profile TEXT PRIMARY KEY CHECK(profile IN ('A','S','V')),revision INTEGER NOT NULL,state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,profile TEXT NOT NULL,request_id TEXT NOT NULL,kind TEXT NOT NULL,at TEXT NOT NULL,payload TEXT NOT NULL,UNIQUE(profile,request_id));
 CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'append-only history'); END;
 CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'append-only history'); END;
 CREATE TRIGGER IF NOT EXISTS progress_no_delete BEFORE DELETE ON progress BEGIN SELECT RAISE(ABORT,'no progress reset'); END;
 CREATE TRIGGER IF NOT EXISTS progress_forward BEFORE UPDATE ON progress WHEN NEW.revision != OLD.revision+1 OR json_extract(NEW.state,'$.block') < json_extract(OLD.state,'$.block') BEGIN SELECT RAISE(ABORT,'progress must move forward'); END;
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,csrf TEXT NOT NULL,profile TEXT,admin_until INTEGER NOT NULL DEFAULT 0,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,hits INTEGER NOT NULL,until INTEGER NOT NULL);`)}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result}catch(e){this.db.exec('ROLLBACK');throw e}}
 read(profile){const row=this.db.prepare('SELECT * FROM progress WHERE profile=?').get(profile);return row?{revision:row.revision,state:JSON.parse(row.state)}:null}
 event(profile,id,kind,payload){this.db.prepare('INSERT INTO events(profile,request_id,kind,at,payload) VALUES(?,?,?,?,?)').run(profile,id,kind,new Date().toISOString(),JSON.stringify(payload))}
 async init(profile,state,version){return this.tx(()=>{if(!this.read(profile)){this.db.prepare('INSERT INTO progress VALUES(?,?,?)').run(profile,0,JSON.stringify(state));this.event(profile,state.cycle,'start',{version,cycle:state.cycle})}return this.read(profile)})}
 async previous(profile,id){const row=this.db.prepare('SELECT payload FROM events WHERE profile=? AND request_id=?').get(profile,id);return row?JSON.parse(row.payload):null}
 async commit(profile,b,kind,state,event,signature){return this.tx(()=>{const old=this.db.prepare('SELECT payload FROM events WHERE profile=? AND request_id=?').get(profile,b.requestId);if(old){if(JSON.parse(old.payload).signature!==signature)conflict('Ідентифікатор уже використано іншим запитом.');return this.read(profile)}const p=this.read(profile);if(!p||p.revision!==b.revision||p.state.cycle!==b.cycle)conflict('Стан змінився. Оновіть урок.');this.db.prepare('UPDATE progress SET revision=?,state=? WHERE profile=?').run(p.revision+1,JSON.stringify(state),profile);this.event(profile,b.requestId,kind,event);return {revision:p.revision+1,state}})}
 async session(id){return this.db.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').get(id,Date.now())}
 async newSession(s){this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').run(s.id,s.csrf,s.profile,s.admin_until,s.expires)}
 async updateSession(id,values){for(const key of Object.keys(values))if(!['profile','admin_until'].includes(key))throw Error('invalid session field');this.db.prepare(`UPDATE sessions SET ${Object.keys(values).map(k=>k+'=?').join(',')} WHERE id=?`).run(...Object.values(values),id)}
 async limit(key,max,window){this.tx(()=>{const now=Date.now(),row=this.db.prepare('SELECT * FROM limits WHERE key=?').get(key);if(!row||row.until<=now){this.db.prepare('INSERT OR REPLACE INTO limits VALUES(?,?,?)').run(key,1,now+window);return}if(row.hits>=max)failure(429,'Забагато спроб. Спробуйте пізніше.');this.db.prepare('UPDATE limits SET hits=hits+1 WHERE key=?').run(key)})}
 async history(profile){return this.db.prepare('SELECT seq,kind,at,payload FROM events WHERE profile=? ORDER BY seq').all(profile).map(e=>({...e,payload:JSON.parse(e.payload)}))}
 close(){this.db.close()}
}
class SupabaseStore{
 async rest(path,method='GET',body){const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;const response=await fetch(process.env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/'+path,{method,headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!response.ok){const err=await response.json().catch(()=>({}));if(err.code==='P0303')conflict('Стан змінився. Оновіть урок.');if(err.code==='P0429')failure(429,'Забагато спроб. Спробуйте пізніше.');throw Error('Persistent database request failed ('+response.status+')')}return response.status===204?null:response.json()}
 rpc(name,data){return this.rest('rpc/lab303_'+name,'POST',data)}
 async read(profile){return (await this.rest('lab303_progress?profile=eq.'+profile+'&select=revision,state'))[0]||null}
 init(profile,state,version){return this.rpc('init',{p_profile:profile,p_state:state,p_version:version})}
 async previous(profile,id){return (await this.rest('lab303_events?profile=eq.'+profile+'&request_id=eq.'+encodeURIComponent(id)+'&select=payload'))[0]?.payload||null}
 commit(profile,b,kind,state,event,signature){return this.rpc('commit',{p_profile:profile,p_request_id:b.requestId,p_revision:b.revision,p_cycle:b.cycle,p_kind:kind,p_state:state,p_event:event,p_signature:signature})}
 async session(id){return (await this.rest('lab303_sessions?id=eq.'+id+'&expires=gt.'+Date.now()))[0]}
 newSession(s){return this.rest('lab303_sessions','POST',s)}
 updateSession(id,values){return this.rest('lab303_sessions?id=eq.'+id,'PATCH',values)}
 async limit(key,max,window){await this.rpc('limit',{p_key:key,p_max:max,p_window:window})}
 async history(profile){const rows=[];for(let offset=0;;offset+=500){const page=await this.rest('lab303_events?profile=eq.'+profile+'&select=seq,kind,at,payload&order=seq.asc&limit=500&offset='+offset);rows.push(...page);if(page.length<500)return rows}}
 close(){}
}
