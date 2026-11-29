-- Run in the owner's existing Supabase project fizika-lab, for the module303 pilot.
-- No public client has table access. Only the server's secret service role is used.
begin;
create table if not exists public.lab303_progress (
 profile text primary key check (profile in ('A','S','V')),
 revision integer not null check (revision >= 0),
 state jsonb not null check ((state->>'block')::integer between 0 and 7)
);
create table if not exists public.lab303_events (
 seq bigint generated always as identity primary key,
 profile text not null references public.lab303_progress(profile),
 request_id text not null,
 kind text not null check (kind in ('start','answer','advance','override','review')),
 at timestamptz not null default now(), payload jsonb not null,
 unique(profile,request_id)
);
create table if not exists public.lab303_sessions (
 id text primary key, csrf text not null, profile text check (profile in ('A','S','V')),
 admin_until bigint not null default 0, expires bigint not null
);
create table if not exists public.lab303_limits (key text primary key, hits integer not null, until_ms bigint not null);
create or replace function public.lab303_no_change() returns trigger language plpgsql as $$
begin raise exception 'append-only history / no reset'; end; $$;
create or replace function public.lab303_forward() returns trigger language plpgsql as $$
begin
 if new.revision <> old.revision+1 or (new.state->>'block')::integer < (old.state->>'block')::integer then
   raise exception 'progress must move forward';
 end if; return new;
end; $$;
drop trigger if exists lab303_events_immutable on public.lab303_events;
create trigger lab303_events_immutable before update or delete on public.lab303_events for each row execute function public.lab303_no_change();
drop trigger if exists lab303_events_no_truncate on public.lab303_events;
create trigger lab303_events_no_truncate before truncate on public.lab303_events for each statement execute function public.lab303_no_change();
drop trigger if exists lab303_progress_no_delete on public.lab303_progress;
create trigger lab303_progress_no_delete before delete on public.lab303_progress for each row execute function public.lab303_no_change();
drop trigger if exists lab303_progress_no_truncate on public.lab303_progress;
create trigger lab303_progress_no_truncate before truncate on public.lab303_progress for each statement execute function public.lab303_no_change();
drop trigger if exists lab303_progress_forward on public.lab303_progress;
create trigger lab303_progress_forward before update on public.lab303_progress for each row execute function public.lab303_forward();
alter table public.lab303_progress enable row level security;
alter table public.lab303_events enable row level security;
alter table public.lab303_sessions enable row level security;
alter table public.lab303_limits enable row level security;
revoke all on public.lab303_progress,public.lab303_events,public.lab303_sessions,public.lab303_limits from public,anon,authenticated,service_role;
revoke all on sequence public.lab303_events_seq_seq from public,anon,authenticated,service_role;
grant select,insert,update on public.lab303_progress,public.lab303_sessions,public.lab303_limits to service_role;
grant select,insert on public.lab303_events to service_role;
grant usage,select on sequence public.lab303_events_seq_seq to service_role;

create or replace function public.lab303_init(p_profile text,p_state jsonb,p_version text)
returns jsonb language plpgsql set search_path = public as $$
declare v_row public.lab303_progress%rowtype;
begin
 insert into public.lab303_progress values(p_profile,0,p_state) on conflict do nothing;
 if found then
   insert into public.lab303_events(profile,request_id,kind,payload)
   values(p_profile,p_state->>'cycle','start',jsonb_build_object('version',p_version,'cycle',p_state->>'cycle'));
 end if;
 select * into strict v_row from public.lab303_progress where profile=p_profile;
 return jsonb_build_object('revision',v_row.revision,'state',v_row.state);
end; $$;
create or replace function public.lab303_commit(p_profile text,p_request_id text,p_revision integer,p_cycle text,p_kind text,p_state jsonb,p_event jsonb,p_signature text)
returns jsonb language plpgsql set search_path = public as $$
declare v_row public.lab303_progress%rowtype; v_old jsonb;
begin
 select * into v_row from public.lab303_progress where profile=p_profile for update;
 if not found then raise exception using errcode='P0303',message='missing profile'; end if;
 select payload into v_old from public.lab303_events where profile=p_profile and request_id=p_request_id;
 if found then
   if v_old->>'signature' <> p_signature then raise exception using errcode='P0303',message='request reused'; end if;
   return jsonb_build_object('revision',v_row.revision,'state',v_row.state);
 end if;
 if v_row.revision <> p_revision or v_row.state->>'cycle' <> p_cycle then
   raise exception using errcode='P0303',message='stale progress';
 end if;
 update public.lab303_progress set revision=revision+1,state=p_state where profile=p_profile returning * into v_row;
 insert into public.lab303_events(profile,request_id,kind,payload) values(p_profile,p_request_id,p_kind,p_event);
 return jsonb_build_object('revision',v_row.revision,'state',v_row.state);
end; $$;
create or replace function public.lab303_limit(p_key text,p_max integer,p_window integer)
returns void language plpgsql set search_path = public as $$
declare v_now bigint := floor(extract(epoch from clock_timestamp())*1000); v_hits integer;
begin
 insert into public.lab303_limits values(p_key,1,v_now+p_window)
 on conflict(key) do update set
 hits=case when lab303_limits.until_ms<=v_now then 1 else lab303_limits.hits+1 end,
 until_ms=case when lab303_limits.until_ms<=v_now then v_now+p_window else lab303_limits.until_ms end
 returning hits into v_hits;
 if v_hits>p_max then raise exception using errcode='P0429',message='rate limited'; end if;
end; $$;
revoke all on function public.lab303_init(text,jsonb,text),public.lab303_commit(text,text,integer,text,text,jsonb,jsonb,text),public.lab303_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.lab303_init(text,jsonb,text),public.lab303_commit(text,text,integer,text,text,jsonb,jsonb,text),public.lab303_limit(text,integer,integer) to service_role;
commit;
