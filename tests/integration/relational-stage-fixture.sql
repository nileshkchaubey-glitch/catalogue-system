-- Standalone synthetic PostgreSQL fixture. Never point at a hosted database.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table public.business_profiles(owner_id uuid unique not null);
create table public.catalogue_workspaces(owner_id uuid primary key,revision uuid not null,document jsonb not null);
insert into public.business_profiles values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.catalogue_workspaces values
('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
'{"schema":3,"departments":{"Zulu":["Trays","Boxes"],"Alpha":["Cups"]},"departmentOrder":["Zulu","Alpha"],"collections":["Wholesale","Catering"],"families":[{"id":"family-a","name":"Synthetic tray","category":"Trays","photo":"/api/photos/aaa","gallery":["/api/photos/bbb","/api/photos/ccc"],"collections":["Catering","Wholesale"],"variants":[{"id":"variant-a","variant":"Large","unit":"Pack","purchase":"03.00","rate":"6.50","ready":true,"overridePhoto":"","history":[{"at":"2026-01-01","rate":"5.50"},{"at":"2026-01-02","rate":""},{"at":"2026-01-03","rate":"6.50"}]},{"id":"variant-b","variant":"Small","unit":"Piece","purchase":"","rate":"","ready":false,"overridePhoto":"","history":[]}]}],"customers":[],"quoteSnapshots":[]}'::jsonb),
('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002',
'{"schema":3,"departments":{"Other":["Trays"]},"collections":[],"families":[{"id":"family-a","name":"Synthetic second owner","category":"Trays","photo":"","gallery":[],"collections":[],"variants":[{"id":"variant-a","variant":"","unit":"Piece","purchase":"","rate":"","ready":false,"overridePhoto":"","history":[]}]}],"customers":[]}'::jsonb);
\ir ../../supabase/design/relational-stage.sql
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 ar uuid:='10000000-0000-4000-8000-000000000001'; br uuid:='10000000-0000-4000-8000-000000000002';
 before_doc jsonb; source jsonb; result jsonb;
begin
 select document into before_doc from public.catalogue_workspaces where owner_id=a;
 result:=catalogue_relational_stage.stage_projection(a,ar);
 if result is distinct from '{"verified":true,"activated":false,"reused":false}'::jsonb then raise exception 'unexpected stage receipt';end if;
 result:=catalogue_relational_stage.stage_projection(a,ar);
 if result->'reused' is distinct from 'true'::jsonb then raise exception 'retry not idempotent';end if;
 perform catalogue_relational_stage.stage_projection(b,br);
 select document into source from public.catalogue_workspaces where owner_id=a;
 if source is distinct from before_doc then raise exception 'source changed';end if;
 if (select purchase_text from catalogue_relational_stage.variants where owner_id=a and id='variant-a') <> '03.00' then raise exception 'legacy price changed';end if;
 if (select purchase_amount from catalogue_relational_stage.variants where owner_id=a and id='variant-a') <> 3.00 then raise exception 'numeric price mismatch';end if;
 if (select rate_amount from catalogue_relational_stage.variants where owner_id=a and id='variant-b') is not null then raise exception 'missing rate changed';end if;
 if (select count(*) from catalogue_relational_stage.variants where id='variant-a')<>2 then raise exception 'owner-scoped ID collision';end if;
 if catalogue_relational_stage.read_projection(b,br)?'departmentOrder' then raise exception 'fabricated order';end if;
 begin
   perform catalogue_relational_stage.stage_projection(a,br);
   raise exception 'stale revision accepted';
 exception when serialization_failure then null;end;
 begin
   insert into catalogue_relational_stage.gallery values(b,ar,'family-a',0,'orphan');
   raise exception 'cross-generation FK accepted';
 exception when foreign_key_violation then null;end;
 -- Direct client grants remain closed; RLS is enabled for all nine tables.
 if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname='catalogue_relational_stage' and c.relkind='r' and not c.relrowsecurity) then raise exception 'RLS missing';end if;
 if has_schema_privilege('authenticated','catalogue_relational_stage','USAGE')
   or has_table_privilege('authenticated','catalogue_relational_stage.variants','SELECT,INSERT,UPDATE,DELETE')
   or has_function_privilege('authenticated','catalogue_relational_stage.stage_projection(uuid,uuid)','EXECUTE')
   or has_function_privilege('anon','catalogue_relational_stage.read_projection(uuid,uuid)','EXECUTE')
   or has_function_privilege('service_role','catalogue_relational_stage.stage_projection(uuid,uuid)','EXECUTE')
 then raise exception 'client access granted';end if;
 -- Unknown source fields must abort the entire new stage and leave no generation.
 update public.catalogue_workspaces set revision='10000000-0000-4000-8000-000000000003',
   document=jsonb_set(document,'{families,0,unknownField}','"preserve me"'::jsonb) where owner_id=a;
 begin
   perform catalogue_relational_stage.stage_projection(a,'10000000-0000-4000-8000-000000000003');
   raise exception 'lossy stage accepted';
 exception when check_violation then null;end;
 if exists(select 1 from catalogue_relational_stage.generations where owner_id=a and source_revision='10000000-0000-4000-8000-000000000003') then raise exception 'partial stage remained';end if;
 if catalogue_relational_stage.read_projection(a,ar)->'families' is distinct from before_doc->'families' then raise exception 'previous stage changed';end if;
 raise notice 'PASS: exact reconciliation, price semantics, retry, stale revision, owner constraints, closed grants, and atomic rollback';
end;
$$;
