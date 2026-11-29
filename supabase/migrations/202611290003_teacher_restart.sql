-- Run manually in the existing Supabase project. No rows are deleted or reset here.
-- Only the explicit teacher RPC can authorize a backward move with an immutable snapshot.
begin;
create or replace function public.lab303_forward() returns trigger
language plpgsql set search_path=public as $$
declare allowed_restart boolean := false;
begin
 if new.revision <> old.revision+1 then raise exception 'progress must move forward'; end if;
 if (new.state->>'block')::integer < (old.state->>'block')::integer then
  if tg_table_name='lab303_progress' then
   select exists(select 1 from public.lab303_events e
    where e.profile=old.profile and e.kind='override' and e.payload->>'action'='restart'
    and (e.payload->>'previousRevision')::integer=old.revision
    and e.payload->'previousState'=old.state and e.payload->'nextState'=new.state
   ) into allowed_restart;
  elsif tg_table_name='learning_progress' then
   select exists(select 1 from public.learning_events e
    where e.profile=old.profile and e.module_id=old.module_id
    and e.kind='override' and e.payload->>'action'='restart'
    and (e.payload->>'previousRevision')::integer=old.revision
    and e.payload->'previousState'=old.state and e.payload->'nextState'=new.state
   ) into allowed_restart;
  end if;
  if not allowed_restart then raise exception 'progress must move forward'; end if;
 end if;
 return new;
end; $$;

create or replace function public.learning_restart(
 p_module text,p_profile text,p_request_id text,p_revision integer,p_cycle text,
 p_state jsonb,p_signature text,p_teacher_session text
) returns jsonb language plpgsql set search_path=public as $$
declare
 current_revision integer; current_state jsonb; previous jsonb; restart_event jsonb;
 now_ms bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
 -- Server checks PIN, CSRF and origin; DB additionally checks the teacher session.
 if not exists(select 1 from public.lab303_sessions where id=p_teacher_session
  and admin_until>now_ms and expires>now_ms) then
  raise exception using errcode='P0303',message='teacher session required';
 end if;
 if p_profile is null or p_profile not in ('A','S','V') or p_module is null or p_module !~ '^[a-zA-Z0-9_-]{1,80}$'
  or p_request_id is null or p_request_id !~ '^[a-zA-Z0-9-]{16,80}$'
  or p_signature is null then raise exception 'invalid restart request'; end if;
 if p_module='module303' then
  select revision,state into current_revision,current_state from public.lab303_progress
   where profile=p_profile for update;
  select payload into previous from public.lab303_events where profile=p_profile and request_id=p_request_id;
 else
  select revision,state into current_revision,current_state from public.learning_progress
   where module_id=p_module and profile=p_profile for update;
  select payload into previous from public.learning_events where module_id=p_module and profile=p_profile and request_id=p_request_id;
 end if;
 if previous is not null then
  if previous->>'signature' is distinct from p_signature then
   raise exception using errcode='P0303',message='request reused';
  end if;
  return jsonb_build_object('revision',current_revision,'state',current_state);
 end if;
 if current_revision is null or current_revision is distinct from p_revision
  or current_state->>'cycle' is distinct from p_cycle then
  raise exception using errcode='P0303',message='stale progress';
 end if;
 if p_state->>'status' is distinct from 'not_started' or p_state->'block' is distinct from '0'::jsonb
  or p_state->'errors' is distinct from '0'::jsonb or p_state->'queue' is distinct from '[]'::jsonb
  or p_state->'attempts' is distinct from '[]'::jsonb or p_state->'counts' is distinct from '{}'::jsonb
  or coalesce(p_state->>'cycle','')='' or p_state->>'cycle'=p_cycle
  or p_state->>'runId' is distinct from p_state->>'cycle'
 then raise exception 'invalid initial state'; end if;
 restart_event := jsonb_build_object('action','restart','signature',p_signature,
  'teacherSession',p_teacher_session,'moduleId',p_module,'cycle',p_cycle,
  'runId',coalesce(current_state->>'runId','legacy'),'nextRunId',p_state->>'runId',
  'previousRevision',current_revision,'previousState',current_state,'nextState',p_state,'waived','[]'::jsonb);
 -- Event and new current state are committed atomically; the trigger checks this exact snapshot.
 if p_module='module303' then
  insert into public.lab303_events(profile,request_id,kind,payload) values(p_profile,p_request_id,'override',restart_event);
  update public.lab303_progress set revision=revision+1,state=p_state where profile=p_profile;
 else
  insert into public.learning_events(module_id,profile,request_id,kind,payload)
   values(p_module,p_profile,p_request_id,'override',restart_event);
  update public.learning_progress set revision=revision+1,state=p_state where module_id=p_module and profile=p_profile;
 end if;
 return jsonb_build_object('revision',current_revision+1,'state',p_state);
end; $$;
revoke all on function public.learning_restart(text,text,text,integer,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.learning_restart(text,text,text,integer,text,jsonb,text,text) to service_role;
notify pgrst,'reload schema';
commit;
