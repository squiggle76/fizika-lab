-- Additive module storage. Existing lab303 progress/events are left untouched.
begin;
create table if not exists public.learning_progress (
 module_id text not null, profile text not null check(profile in ('A','S','V')),
 revision integer not null check(revision>=0), state jsonb not null,
 primary key(module_id,profile)
);
create table if not exists public.learning_events (
 seq bigint generated always as identity primary key,
 module_id text not null, profile text not null, request_id text not null,
 kind text not null, at timestamptz not null default now(), payload jsonb not null,
 unique(module_id,profile,request_id),
 foreign key(module_id,profile) references public.learning_progress(module_id,profile)
);
alter table public.learning_progress enable row level security;
alter table public.learning_events enable row level security;
revoke all on public.learning_progress,public.learning_events from public,anon,authenticated,service_role;
revoke all on sequence public.learning_events_seq_seq from public,anon,authenticated,service_role;
grant select,insert,update on public.learning_progress to service_role;
grant select,insert on public.learning_events to service_role;
grant usage,select on sequence public.learning_events_seq_seq to service_role;
create trigger learning_history_immutable before update or delete on public.learning_events for each row execute function public.lab303_no_change();
create trigger learning_history_no_truncate before truncate on public.learning_events for each statement execute function public.lab303_no_change();
create trigger learning_progress_no_delete before delete on public.learning_progress for each row execute function public.lab303_no_change();
create trigger learning_progress_no_truncate before truncate on public.learning_progress for each statement execute function public.lab303_no_change();
create trigger learning_progress_forward before update on public.learning_progress for each row execute function public.lab303_forward();
create or replace function public.learning_init(p_module text,p_profile text,p_state jsonb,p_version text)
returns jsonb language plpgsql set search_path=public as $$
declare r public.learning_progress%rowtype;
begin
 insert into public.learning_progress values(p_module,p_profile,0,p_state) on conflict do nothing;
 if found then insert into public.learning_events(module_id,profile,request_id,kind,payload) values(p_module,p_profile,p_state->>'cycle','start',jsonb_build_object('version',p_version,'moduleId',p_module,'cycle',p_state->>'cycle')); end if;
 select * into strict r from public.learning_progress where module_id=p_module and profile=p_profile;
 return jsonb_build_object('revision',r.revision,'state',r.state);
end; $$;
create or replace function public.learning_commit(p_module text,p_profile text,p_request_id text,p_revision integer,p_cycle text,p_kind text,p_state jsonb,p_event jsonb,p_signature text)
returns jsonb language plpgsql set search_path=public as $$
declare r public.learning_progress%rowtype; previous jsonb;
begin
 select * into r from public.learning_progress where module_id=p_module and profile=p_profile for update;
 if not found then raise exception using errcode='P0303',message='missing module progress'; end if;
 select payload into previous from public.learning_events where module_id=p_module and profile=p_profile and request_id=p_request_id;
 if found then
  if previous->>'signature'<>p_signature then raise exception using errcode='P0303',message='request reused'; end if;
  return jsonb_build_object('revision',r.revision,'state',r.state);
 end if;
 if r.revision<>p_revision or r.state->>'cycle'<>p_cycle then raise exception using errcode='P0303',message='stale module progress'; end if;
 update public.learning_progress set revision=revision+1,state=p_state where module_id=p_module and profile=p_profile returning * into r;
 insert into public.learning_events(module_id,profile,request_id,kind,payload) values(p_module,p_profile,p_request_id,p_kind,p_event);
 return jsonb_build_object('revision',r.revision,'state',r.state);
end; $$;
revoke all on function public.learning_init(text,text,jsonb,text),public.learning_commit(text,text,text,integer,text,text,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.learning_init(text,text,jsonb,text),public.learning_commit(text,text,text,integer,text,text,jsonb,jsonb,text) to service_role;
commit;
