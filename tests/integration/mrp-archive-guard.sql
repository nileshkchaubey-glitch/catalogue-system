\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('53000000-0000-4000-8000-000000000001','mrp-a@example.test');
insert into auth.sessions(id,user_id) values ('54000000-0000-4000-8000-000000000001','53000000-0000-4000-8000-000000000001');
insert into public.business_profiles(owner_id,business_name) values ('53000000-0000-4000-8000-000000000001','Synthetic MRP');
insert into catalogue_private.workspace_write_key(key_sha256) values (sha256(convert_to(repeat('a',64),'UTF8')))
 on conflict(singleton) do update set key_sha256=excluded.key_sha256;
do $$
begin
  assert not has_table_privilege('anon','catalogue_private.relational_mrp_audit','select,insert,update,delete,truncate');
  assert not has_table_privilege('authenticated','catalogue_private.relational_mrp_audit','select,insert,update,delete,truncate');
  assert not has_table_privilege('service_role','catalogue_private.relational_mrp_audit','select,insert,update,delete,truncate');
  assert has_table_privilege('catalogue_workspace_writer','catalogue_private.relational_mrp_audit','insert');
  assert not has_table_privilege('catalogue_workspace_writer','catalogue_private.relational_mrp_audit','select,update,delete,truncate');
  assert (select relrowsecurity from pg_class where oid='catalogue_private.relational_mrp_audit'::regclass);
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"53000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"session_id":"54000000-0000-4000-8000-000000000001"}',true);
select set_config('request.headers',jsonb_build_object('x-catalogue-workspace-write-key',repeat('a',64))::text,true);
do $$
declare
  workspace constant jsonb := '{"schema":3,"departments":{"Samples":["Cleaner"]},"collections":[],"families":[{"id":"f","name":"Synthetic cleaner","category":"Cleaner","photo":"","gallery":[],"collections":[],"variants":[{"id":"v","brand":"Synthetic A","variant":"5 L","unit":"Piece","purchase":"50.00","rate":"100.00","ready":true,"history":[],"overridePhoto":""},{"id":"w","variant":"Other","unit":"Piece","purchase":"","rate":"","ready":false,"history":[],"overridePhoto":""}]}],"customers":[]}';
  rev uuid;
  before_value jsonb;
  first_value jsonb;
  clear_value jsonb;
  changes jsonb;
  archive_row jsonb;
begin
  rev := public.write_catalogue_records(null,workspace,'[]');
  assert rev is not null;
  before_value := workspace #> '{families,0,variants,0}';
  first_value := before_value || '{"mrp":"120.00","mrpHistory":[{"at":"2026-12-01T00:00:00.000Z","mrp":"120.00"}]}'::jsonb;
  changes := jsonb_build_array(jsonb_build_object('kind','variant','id','v','parent','f','position',0,'value',first_value));
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value,mrpHistory,0,at}','"2026-02-30T00:00:00.000Z"'));
    raise exception 'Invalid MRP calendar date accepted';
  exception when check_violation then null; end;
  rev := public.write_catalogue_records(rev,null,changes);
  assert rev is not null;
  assert public.read_catalogue_records_document() #> '{document,families,0,variants,0}' = first_value;
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value}',before_value));
    raise exception 'MRP removal accepted';
  exception when check_violation then null; end;
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value,mrpHistory,0,at}','"2026-12-01T00:01:00.000Z"'));
    raise exception 'MRP history rewrite accepted';
  exception when check_violation then null; end;
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value,mrp}','"0"'));
    raise exception 'Invalid MRP accepted';
  exception when check_violation then null; end;
  clear_value := first_value || '{"mrp":"","mrpHistory":[{"at":"2026-12-01T00:00:00.000Z","mrp":"120.00"},{"at":"2026-12-01T00:10:00.000Z","mrp":""}]}'::jsonb;
  rev := public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value}',clear_value));
  assert rev is not null;
  rev := public.write_catalogue_records(rev,null,'[{"kind":"variant","id":"v","remove":true}]');
  archive_row := public.page_catalogue_records('variant',null,100,true) #> '{items,0}';
  assert archive_row ->> 'id' = 'v';
  changes := jsonb_build_array(archive_row || jsonb_build_object('kind','variant','expected',archive_row ->> 'revision'));
  begin
    perform public.write_catalogue_records(rev,null,changes);
    raise exception 'Ready branded archive restored without review';
  exception when check_violation then null; end;
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(jsonb_set(changes,'{0,value,ready}','false'),'{0,value,mrpHistory,0,at}','"2026-12-01T00:02:00.000Z"'));
    raise exception 'Archive MRP rewrite accepted';
  exception when check_violation then null; end;
  rev := public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value,ready}','false'));
  assert rev is not null;
  assert public.page_catalogue_records('variant',null,100,false) #> '{items,0,value}' = clear_value || '{"ready":false}'::jsonb;
  -- Reject a valid first event if any later change in the same batch fails.
  changes := jsonb_set(changes,'{0,value}',clear_value || '{"ready":false,"mrp":"130.00","mrpHistory":[{"at":"2026-12-01T00:00:00.000Z","mrp":"120.00"},{"at":"2026-12-01T00:10:00.000Z","mrp":""},{"at":"2026-12-01T00:20:00.000Z","mrp":"130.00"}]}'::jsonb);
  changes := jsonb_build_array((changes -> 0) - 'expected');
  begin
    perform public.write_catalogue_records(rev,null,changes || '[{"kind":"variant","id":"w","parent":"missing","position":1,"value":{"id":"w","history":[]}}]'::jsonb);
    raise exception 'Invalid atomic batch accepted';
  exception when check_violation then null; end;
  assert public.read_catalogue_records_document() #>> '{revision}' = rev::text;
  assert public.page_catalogue_records('variant',null,100,false) #> '{items,0,value}' = clear_value || '{"ready":false}'::jsonb;
end;
$$;
reset role;
do $$
declare
  owner constant uuid := '53000000-0000-4000-8000-000000000001';
  rev uuid;
  before_document jsonb;
begin
  assert (select count(*) from catalogue_private.relational_mrp_audit where owner_id=owner) = 2;
  assert (select count(*) from catalogue_private.relational_rate_audit where owner_id=owner) = 0;
  assert exists(select 1 from catalogue_private.relational_mrp_audit where owner_id=owner and before_mrp is null and after_mrp='120.00');
  assert exists(select 1 from catalogue_private.relational_mrp_audit where owner_id=owner and before_mrp='120.00' and after_mrp='');
  select revision into rev from catalogue_private.relational_heads where owner_id=owner;
  before_document := catalogue_private.reconstruct_workspace(owner);
  begin
    perform catalogue_private.rollback_record_workspace(owner,rev);
    raise exception 'Unsafe advanced legacy rollback allowed';
  exception when check_violation then null; end;
  assert exists(select 1 from catalogue_private.relational_heads where owner_id=owner and active and revision=rev);
  assert not exists(select 1 from catalogue_private.relational_recovery where owner_id=owner);
  assert not exists(select 1 from public.catalogue_workspaces where owner_id=owner);
  assert catalogue_private.reconstruct_workspace(owner)=before_document;
end;
$$;
rollback;
