\set ON_ERROR_STOP on
begin;

insert into auth.users(id, email) values
 ('51000000-0000-4000-8000-000000000001','record-a@example.test'),
 ('51000000-0000-4000-8000-000000000002','record-b@example.test');
insert into auth.sessions(id, user_id) values
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001'),
 ('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000002');
insert into public.business_profiles(owner_id, business_name) values
 ('51000000-0000-4000-8000-000000000001','Synthetic A'),
 ('51000000-0000-4000-8000-000000000002','Synthetic B');
insert into catalogue_private.workspace_write_key(key_sha256)
 values (sha256(convert_to(repeat('a', 64), 'UTF8')))
 on conflict (singleton) do update set key_sha256 = excluded.key_sha256;

do $$
begin
  if has_function_privilege('anon','public.read_catalogue_records_document()','execute')
    or has_function_privilege('anon','public.page_catalogue_records(text,text,integer,boolean,text)','execute')
    or has_function_privilege('service_role','public.write_catalogue_records(uuid,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','catalogue_private.rollback_record_workspace(uuid,uuid)','execute')
    or has_table_privilege('authenticated','catalogue_private.relational_records','select')
    or has_table_privilege('catalogue_workspace_writer','catalogue_private.relational_rate_audit','update,delete,truncate') then
    raise exception 'Unexpected record privileges';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"session_id":"52000000-0000-4000-8000-000000000001"}', true);

do $$
declare
  workspace constant jsonb := '{"schema":3,"departments":{"Samples":["Containers"]},"departmentOrder":["Samples"],"collections":["Sample"],"families":[{"id":"family-a","name":"Synthetic Product","category":"Containers","photo":"","gallery":[],"collections":["Sample"],"variants":[{"id":"variant-a","variant":"Pack","unit":"Pack","purchase":"04.20","rate":"8.7","ready":false,"history":[{"at":"2026-11-27T00:00:00.000Z","rate":"8.7"}],"overridePhoto":""},{"id":"variant-b","variant":"Box","unit":"Box","purchase":"","rate":"","ready":false,"history":[],"overridePhoto":""}]}],"customers":[{"id":"buyer-a","name":"Synthetic Buyer","phone":"00000000000","collection":"Full catalog","consent":true}],"quoteDrafts":[],"quoteSnapshots":[]}'::jsonb;
  changes jsonb;
  legacy uuid;
  rev uuid;
  variant uuid;
  family uuid;
  readback jsonb;
  share jsonb;
begin
  perform set_config('request.headers','{}',true);
  begin
    perform public.write_catalogue_records(null, workspace, '[]');
    raise exception 'Record gateway accepted a missing write key';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.headers',jsonb_build_object('x-catalogue-workspace-write-key',repeat('a',64))::text,true);
  legacy := public.save_catalogue_workspace(null, workspace);
  assert legacy is not null;
  assert public.read_catalogue_records_document() -> 'active' = 'false';
  assert public.write_catalogue_records(gen_random_uuid(), null, '[]') is null;
  rev := public.write_catalogue_records(legacy, null, '[]');
  assert rev is not null;
  assert public.read_catalogue_records_document() -> 'document' = workspace;
  assert public.save_catalogue_workspace(legacy, workspace) is null;
  assert not exists (select 1 from public.catalogue_workspaces);
  readback := public.page_catalogue_records('variant',null,1,false);
  assert readback ->> 'nextCursor' = 'variant-a';
  assert public.page_catalogue_records('variant','variant-a',1,false) #>> '{items,0,id}' = 'variant-b';
  variant := (readback #>> '{items,0,revision}')::uuid;
  family := (public.page_catalogue_records('family',null,1,false) #>> '{items,0,revision}')::uuid;
  changes := jsonb_build_array(jsonb_build_object('kind','variant','id','variant-a','parent','family-a','position',0,
    'expected', variant, 'value', jsonb_set(workspace #> '{families,0,variants,0}', '{rate}', '"9.50"') ||
      '{"history":[{"at":"2026-11-27T00:00:00.000Z","rate":"8.7"},{"at":"2026-11-28T00:00:00.000Z","rate":"9.50"}]}'::jsonb));
  begin
    perform public.write_catalogue_records(rev,null, changes ||
      '[{"kind":"variant","id":"variant-b","position":1,"parent":"missing","value":{"id":"variant-b","history":[]}}]'::jsonb);
    raise exception 'Invalid batch unexpectedly succeeded';
  exception when check_violation then null;
  end;
  assert public.read_catalogue_records_document() -> 'document' = workspace;
  begin
    perform public.write_catalogue_records(rev,null,jsonb_set(changes,'{0,value,history}',workspace #> '{families,0,variants,0,history}'));
    raise exception 'A rate changed without a matching history entry';
  exception when check_violation then null;
  end;
  rev := public.write_catalogue_records(rev,null, changes);
  assert rev is not null;
  assert public.read_catalogue_records_document() #>> '{document,families,0,variants,0,rate}' = '9.50';
  assert public.read_catalogue_records_document() #>> '{document,families,0,variants,0,purchase}' = '04.20';
  assert (public.page_catalogue_records('family',null,1,false) #>> '{items,0,revision}')::uuid <> family;
  begin
    perform public.write_catalogue_records(rev,null,changes);
    raise exception 'Stale record revision was allowed';
  exception when serialization_failure then null;
  end;
  rev := public.write_catalogue_records(rev,null,'[{"kind":"variant","id":"variant-b","remove":true}]');
  readback := public.page_catalogue_records('variant',null,1,true);
  assert readback #>> '{items,0,id}' = 'variant-b';
  rev := public.write_catalogue_records(rev,null,jsonb_build_array(readback #> '{items,0}' ||
    jsonb_build_object('kind','variant','expected',readback #>> '{items,0,revision}')));
  assert rev is not null;
  assert public.page_catalogue_records('variant','variant-a',1,false) #>> '{items,0,id}' = 'variant-b';
  share := public.manage_catalogue_buyer_shares('prepare', jsonb_build_object('revision',rev,'days',1,
    'digest',encode(sha256(convert_to(repeat('b',64),'UTF8')),'hex'),
    'payload','{"title":"Synthetic sample","items":[{"name":"Synthetic item"}]}'::jsonb));
  assert share ->> 'id' is not null;
  assert public.manage_catalogue_buyer_shares('list','{}') #> '{0,openedAt}' = 'null';
  assert public.manage_catalogue_buyer_shares('sent',share) ->> 'sentAt' is not null;
  -- A current consented recipient may open a new link; ordinary name edits
  -- preserve it, but withdrawn consent and changed numbers revoke permanently.
  declare
    buyer jsonb := workspace #> '{customers,0}';
    original_phone text := buyer ->> 'phone';
    share_args jsonb;
  begin
    share_args := jsonb_build_object('revision',rev,'days',1,'customerId','buyer-a','sourceKind','customer',
      'recipientDigest',encode(sha256(convert_to(original_phone,'UTF8')),'hex'),
      'digest',encode(sha256(convert_to(repeat('d',64),'UTF8')),'hex'),
      'payload','{"title":"Consent lifecycle fixture","items":[{"name":"Synthetic item"}]}'::jsonb);
    share := public.manage_catalogue_buyer_shares('prepare',share_args);
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id')) ->> 'id' = share ->> 'id';
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','digest',repeat('0',64))) is null;
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','sourceKind','quotation')) is null;
    assert share ->> 'id' is not null;
    assert public.open_catalogue_buyer_share(repeat('d',64)) is not null;
    rev := public.write_catalogue_records(rev,null,jsonb_build_array(
      jsonb_build_object('kind','customer','id','buyer-a','position',0,
        'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}',
        'value',buyer || '{"name":"Updated name"}'::jsonb)));
    assert rev is not null;
    assert public.open_catalogue_buyer_share(repeat('d',64)) is not null;
    rev := public.write_catalogue_records(rev,null,jsonb_build_array(
      jsonb_build_object('kind','customer','id','buyer-a','position',0,
        'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}',
        'value',buyer || '{"consent":false}'::jsonb)));
    assert rev is not null;
    assert public.open_catalogue_buyer_share(repeat('d',64)) is null;
    rev := public.write_catalogue_records(rev,null,jsonb_build_array(
      jsonb_build_object('kind','customer','id','buyer-a','position',0,
        'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}','value',buyer)));
    assert rev is not null;
    assert public.open_catalogue_buyer_share(repeat('d',64)) is null;
    share_args := share_args || jsonb_build_object('revision',rev,
      'digest',encode(sha256(convert_to(repeat('e',64),'UTF8')),'hex'));
    share := public.manage_catalogue_buyer_shares('prepare',share_args);
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id')) ->> 'id' = share ->> 'id';
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','digest',repeat('0',64))) is null;
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','sourceKind','quotation')) is null;
    assert share ->> 'id' is not null;
    assert public.open_catalogue_buyer_share(repeat('e',64)) is not null;
    begin
      perform public.write_catalogue_records(rev,null,jsonb_build_array(
        jsonb_build_object('kind','customer','id','buyer-a','position',0,
          'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}',
          'value',buyer || '{"phone":"11111111111"}'::jsonb)));
      raise exception 'Phone change retained old consent';
    exception when check_violation then null;
    end;
    rev := public.write_catalogue_records(rev,null,jsonb_build_array(
      jsonb_build_object('kind','customer','id','buyer-a','position',0,
        'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}',
        'value',buyer || '{"phone":"11111111111","consent":false}'::jsonb)));
    assert rev is not null;
    assert public.open_catalogue_buyer_share(repeat('e',64)) is null;
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','revision',rev)) is null;
    rev := public.write_catalogue_records(rev,null,jsonb_build_array(
      jsonb_build_object('kind','customer','id','buyer-a','position',0,
        'expected',public.page_catalogue_records('customer',null,1,false) #>> '{items,0,revision}','value',buyer || '{"consent":false}'::jsonb)));
    assert rev is not null;
    assert public.read_catalogue_records_document() #> '{document,customers,0,consent}' = 'false'::jsonb;
    assert public.open_catalogue_buyer_share(repeat('e',64)) is null;
    assert public.manage_catalogue_buyer_shares('handoff',share_args - 'payload' || jsonb_build_object('id',share ->> 'id','revision',rev)) is null;
    assert public.open_catalogue_buyer_share(repeat('b',64)) is not null;
    readback := public.manage_catalogue_buyer_shares('list','{"customerId":"buyer-a"}');
    assert jsonb_array_length(readback) = 2;
    assert readback #>> '{0,customerId}' = 'buyer-a';
    assert readback #>> '{0,sourceKind}' = 'customer';
    assert readback #>> '{0,itemCount}' = '1';
    assert readback #> '{0,token_digest}' is null;
    assert readback #> '{0,recipientDigest}' is null;
    assert readback #> '{0,payload}' is null;
    assert public.manage_catalogue_buyer_shares('list','{"customerId":"unknown"}') = '[]';
  end;

end;
$$;

select set_config('request.jwt.claims', '{"sub":"51000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false,"session_id":"52000000-0000-4000-8000-000000000002"}', true);
do $$
begin
  assert public.read_catalogue_records_document() -> 'document' = 'null';
  assert public.page_catalogue_records('variant',null,100,false) -> 'items' = '[]';
  assert public.manage_catalogue_buyer_shares('list','{"customerId":"buyer-a"}') = '[]';
end;
$$;

set local role anon;
do $$
begin
  assert public.open_catalogue_buyer_share(repeat('b',64)) ->> 'title' = 'Synthetic sample';
  assert public.open_catalogue_buyer_share(repeat('c',64)) is null;
end;
$$;

reset role;
do $$
declare
  owner constant uuid := '51000000-0000-4000-8000-000000000001';
  revision uuid;
  active_document jsonb;
  recovered uuid;
begin
  assert (select count(*) from catalogue_private.relational_rate_audit where owner_id = owner) = 1;
  assert (select before_rate = '8.7' and after_rate = '9.50' from catalogue_private.relational_rate_audit where owner_id = owner);
  select head.revision into revision from catalogue_private.relational_heads head where owner_id = owner;
  active_document := catalogue_private.reconstruct_workspace(owner);
  assert catalogue_private.rollback_record_workspace(owner,gen_random_uuid()) is null;
  recovered := catalogue_private.rollback_record_workspace(owner,revision);
  assert recovered is not null;
  assert exists(select 1 from public.catalogue_workspaces w where w.owner_id = owner and w.revision = recovered and w.document = active_document);
  assert not exists(select 1 from catalogue_private.relational_heads where owner_id = owner and active);
  assert public.open_catalogue_buyer_share(repeat('b',64)) is null;
end;
$$;
rollback;
