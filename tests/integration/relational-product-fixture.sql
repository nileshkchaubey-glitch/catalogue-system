\set ON_ERROR_STOP on
\ir relational-rate-fixture.sql
\ir ../../supabase/design/relational-product-write.sql
update public.catalogue_workspaces set revision='10000000-0000-4000-8000-000000000001'
where owner_id='00000000-0000-4000-8000-000000000001';
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 ar uuid:='10000000-0000-4000-8000-000000000001'; br uuid:='10000000-0000-4000-8000-000000000002';
 original jsonb; source jsonb; stage jsonb; other_before jsonb; cmd jsonb; result jsonb; rev uuid; prior_rev uuid;
begin
 select document into source from public.catalogue_workspaces where owner_id=a;
 stage:=catalogue_relational_stage.read_projection(a,ar);
 other_before:=catalogue_relational_stage.working_family(b,br,'family-a');
 original:=catalogue_relational_stage.working_family(a,ar,'family-a');
 prior_rev:=(original->>'revision')::uuid;
 cmd:=jsonb_build_object('id','family-new','name','Synthetic new tray','category','Trays',
   'photo','','gallery','[]'::jsonb,'collections','["Wholesale"]'::jsonb,
   'variants','[{"id":"new-v1","variant":"Small","unit":"Pack","overridePhoto":"","purchase":"4.20","rate":"7.50"},{"id":"new-v2","variant":"Large","unit":"Box","overridePhoto":""}]'::jsonb);
 result:=catalogue_relational_stage.save_working_family(a,ar,null,cmd);
 rev:=(result->>'revision')::uuid;
 if result->'variants'->0->>'rate'<>'7.50' or result->'variants'->1->>'rate'<>''
   or result->'variants'->0->'ready'<>'false'::jsonb then raise exception 'create mismatch';end if;
 if (select count(*) from catalogue_relational_stage.rate_edits where owner_id=a and variant_id='new-v1')<>1 then raise exception 'initial price audit missing';end if;
 result:=catalogue_relational_stage.rate_page(a,ar,null,100,'Synthetic new tray');
 if jsonb_array_length(result->'items')<>2 then raise exception 'new products not visible to rate grid';end if;
 cmd:=jsonb_set(cmd,'{variants}',(select jsonb_agg(x-array['purchase','rate'] order by ordinality) from jsonb_array_elements(cmd->'variants') with ordinality t(x,ordinality)));
 result:=catalogue_relational_stage.save_working_family(a,ar,rev,cmd);
 if (result->>'revision')::uuid<>rev then raise exception 'no-op revision changed';end if;
 cmd:=jsonb_set(cmd,'{name}','"Synthetic renamed tray"');
 result:=catalogue_relational_stage.save_working_family(a,ar,rev,cmd);
 if (result->>'revision')::uuid=rev or result->'variants'->0->>'rate'<>'7.50' then raise exception 'edit lost price';end if;
 begin
   perform catalogue_relational_stage.save_working_family(a,ar,rev,cmd);
   raise exception 'stale family revision accepted';
 exception when serialization_failure then null;end;
 rev:=(result->>'revision')::uuid;
 begin
   perform catalogue_relational_stage.save_working_family(a,ar,rev,jsonb_set(cmd,'{variants}',jsonb_build_array(cmd->'variants'->0)));
   raise exception 'variant removal accepted';
 exception when invalid_parameter_value then null;end;
 begin
   perform catalogue_relational_stage.save_working_family(a,ar,rev,jsonb_set(cmd,'{variants,0,rate}','"999"'));
   raise exception 'existing rate overwrite accepted';
 exception when invalid_parameter_value then null;end;
 begin
   perform catalogue_relational_stage.save_working_family(a,ar,null,jsonb_set(jsonb_set(cmd,'{id}','"duplicate"'),'{variants,0,id}','"dup-v1"'));
   raise exception 'duplicate name accepted';
 exception when unique_violation then null;end;
 -- First insert is valid; second rate fails. Neither family nor audit may remain.
 begin
   perform catalogue_relational_stage.save_working_family(a,ar,null,jsonb_build_object('id','rollback-family','name','Rollback tray','category','Trays','photo','','gallery','[]'::jsonb,'collections','[]'::jsonb,
    'variants','[{"id":"rollback-v1","variant":"A","unit":"Pack","overridePhoto":"","rate":"9"},{"id":"rollback-v2","variant":"B","unit":"Pack","overridePhoto":"","rate":"1.234"}]'::jsonb));
   raise exception 'invalid creation accepted';
 exception when invalid_parameter_value then null;end;
 if exists(select 1 from catalogue_relational_stage.working_families where owner_id=a and id='rollback-family')
   or exists(select 1 from catalogue_relational_stage.rate_edits where owner_id=a and variant_id='rollback-v1') then raise exception 'partial create remained';end if;
 -- Legacy metadata edit must preserve latest rate and source snapshot.
 cmd:=(original-array['revision','variants'])||jsonb_build_object('variants',
   (select jsonb_agg(x-array['rateRevision','purchase','rate','ready'] order by ordinality) from jsonb_array_elements(original->'variants') with ordinality t(x,ordinality)));
 cmd:=jsonb_set(cmd,'{name}','"Renamed legacy tray"');
 result:=catalogue_relational_stage.save_working_family(a,ar,prior_rev,cmd);
 if result->'variants'->0->>'rate'<>'7.25' or result->'variants'->0->>'purchase'<>'03.00'
   or result->'variants'->0->'ready'<>'false'::jsonb or result->'gallery' is distinct from original->'gallery' then raise exception 'legacy edit mismatch';end if;
 if catalogue_relational_stage.working_family(b,br,'family-a') is distinct from other_before
   or catalogue_relational_stage.read_projection(a,ar) is distinct from stage
   or (select document from public.catalogue_workspaces where owner_id=a) is distinct from source then raise exception 'baseline or other owner changed';end if;
 if has_function_privilege('authenticated','catalogue_relational_stage.save_working_family(uuid,uuid,uuid,jsonb)','EXECUTE')
   or has_table_privilege('service_role','catalogue_relational_stage.working_families','SELECT,INSERT,UPDATE,DELETE') then raise exception 'client access';end if;
 raise notice 'PASS: product create/edit, shared rate state, price audit, no-op, stale revision, no deletion, atomic rollback, owner isolation, immutable source';
end;
$$;
