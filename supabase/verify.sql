-- Read-only verification after 202611290001_module303.sql. Every value must be true.
select
 not has_table_privilege('anon','public.lab303_progress','SELECT') as anon_progress_closed,
 not has_table_privilege('authenticated','public.lab303_events','SELECT') as pupil_history_closed,
 not has_table_privilege('service_role','public.lab303_events','UPDATE') as history_update_closed,
 not has_table_privilege('service_role','public.lab303_events','DELETE') as history_delete_closed,
 not has_table_privilege('service_role','public.lab303_events','TRUNCATE') as history_truncate_closed,
 not has_table_privilege('service_role','public.lab303_progress','DELETE') as progress_delete_closed,
 not has_table_privilege('service_role','public.lab303_progress','TRUNCATE') as progress_truncate_closed,
 has_table_privilege('service_role','public.lab303_events','INSERT') as server_can_append,
 not has_function_privilege('anon','public.lab303_commit(text,text,integer,text,text,jsonb,jsonb,text)','EXECUTE') as anonymous_commit_closed,
 has_function_privilege('service_role','public.lab303_commit(text,text,integer,text,text,jsonb,jsonb,text)','EXECUTE') as server_commit_allowed;

select c.relname, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('lab303_progress','lab303_events','lab303_sessions','lab303_limits');
