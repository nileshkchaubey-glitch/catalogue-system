\set ON_ERROR_STOP on
\ir relational-stage-fixture.sql
\ir ../../supabase/design/relational-rate-write.sql
-- The stage fixture changes A's source revision to test rollback. Restore its
-- original revision and remove only the synthetic field for this rehearsal.
update public.catalogue_workspaces set revision='10000000-0000-4000-8000-000000000001',
  document=document#-'{families,0,unknownField}' where owner_id='00000000-0000-4000-8000-000000000001';
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002';
 ar uuid:='10000000-0000-4000-8000-000000000001'; br uuid:='10000000-0000-4000-8000-000000000002';
 av uuid; bv uuid; second_rev uuid; new_rev uuid; result jsonb; source jsonb; staged jsonb;
begin
 select document into source from public.catalogue_workspaces where owner_id=a;
 staged:=catalogue_relational_stage.read_projection(a,ar);
 if not catalogue_relational_stage.open_rate_workspace(a,ar) then raise exception 'open failed';end if;
 if catalogue_relational_stage.open_rate_workspace(a,ar) then raise exception 'open not idempotent';end if;
 perform catalogue_relational_stage.open_rate_workspace(b,br);
 select record_revision into av from catalogue_relational_stage.rate_state where owner_id=a and variant_id='variant-a';
 select record_revision into second_rev from catalogue_relational_stage.rate_state where owner_id=a and variant_id='variant-b';
 select record_revision into bv from catalogue_relational_stage.rate_state where owner_id=b and variant_id='variant-a';
 result:=catalogue_relational_stage.update_variant_rate(a,ar,'variant-a',av,'3.0','6.50');
 if result->'changed'<>'false'::jsonb or result->>'purchase'<>'03.00' or (result->>'revision')::uuid<>av
 then raise exception 'no-op changed state';end if;
 result:=catalogue_relational_stage.update_variant_rate(a,ar,'variant-a',av,null,'7.25');
 new_rev:=(result->>'revision')::uuid;
 if result->'changed'<>'true'::jsonb or result->>'purchase'<>'03.00' or result->>'rate'<>'7.25' or new_rev=av
 then raise exception 'unexpected update';end if;
 if (select rate_after from catalogue_relational_stage.rate_edits where owner_id=a and variant_id='variant-a')<>'7.25'
 then raise exception 'audit missing';end if;
 begin
   perform catalogue_relational_stage.update_variant_rate(a,ar,'variant-a',av,null,'8');
   raise exception 'stale write accepted';
 exception when serialization_failure then null;end;
 begin
   perform catalogue_relational_stage.update_variant_rate(a,ar,'variant-a',new_rev,'4.00','1.234');
   raise exception 'invalid write accepted';
 exception when invalid_parameter_value then null;end;
 if (select purchase_text from catalogue_relational_stage.rate_state where owner_id=a and variant_id='variant-a')<>'03.00'
 then raise exception 'partial update';end if;
 perform catalogue_relational_stage.update_variant_rate(a,ar,'variant-b',second_rev,'4.00',null);
 if (select rate_text from catalogue_relational_stage.rate_state where owner_id=a and variant_id='variant-b')<>''
 then raise exception 'blank rate lost';end if;
 begin
   perform catalogue_relational_stage.update_variant_rate(b,br,'variant-a',new_rev,null,'99');
   raise exception 'cross-owner revision accepted';
 exception when serialization_failure then null;end;
 if (select record_revision from catalogue_relational_stage.rate_state where owner_id=b and variant_id='variant-a')<>bv
 then raise exception 'other owner changed';end if;
 result:=catalogue_relational_stage.rate_page(a,ar,null,1,'');
 if jsonb_array_length(result->'items')<>1 or result->>'nextCursor'<>'variant-a' then raise exception 'page one';end if;
 result:=catalogue_relational_stage.rate_page(a,ar,'variant-a',1,'');
 if result->'items'->0->>'id'<>'variant-b' or result->'nextCursor'<>'null'::jsonb then raise exception 'page two';end if;
 result:=catalogue_relational_stage.rate_page(a,ar,null,100,'large');
 if jsonb_array_length(result->'items')<>1 or result->'items'->0->>'id'<>'variant-a' then raise exception 'search';end if;
 begin
   delete from catalogue_relational_stage.rate_edits where owner_id=a;
   raise exception 'history deletion accepted';
 exception when check_violation then null;end;
 if (select count(*) from catalogue_relational_stage.rate_edits where owner_id=a)<>2 then raise exception 'audit count';end if;
 if catalogue_relational_stage.read_projection(a,ar) is distinct from staged
   or (select document from public.catalogue_workspaces where owner_id=a) is distinct from source
 then raise exception 'baseline changed';end if;
 if has_function_privilege('authenticated','catalogue_relational_stage.update_variant_rate(uuid,uuid,text,uuid,text,text)','EXECUTE')
   or has_table_privilege('service_role','catalogue_relational_stage.rate_state','SELECT,INSERT,UPDATE,DELETE')
 then raise exception 'client access';end if;
 update public.catalogue_workspaces set revision='10000000-0000-4000-8000-000000000009' where owner_id=a;
 begin
   perform catalogue_relational_stage.update_variant_rate(a,ar,'variant-a',new_rev,null,'9');
   raise exception 'stale source accepted';
 exception when serialization_failure then null;end;
 raise notice 'PASS: independent rate revisions, exact decimals, no-op, stale write/source, atomic audit, bounded pages, owner isolation, immutable baseline';
end;
$$;
