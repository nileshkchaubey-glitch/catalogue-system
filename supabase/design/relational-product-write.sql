-- Private rehearsal only. Trusted operator, no exposed RPC or hosted migration.
begin;
create function catalogue_relational_stage.working_family(p_owner uuid,p_source uuid,p_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  perform catalogue_relational_stage.lock_rate_source(p_owner,p_source);
  select jsonb_build_object('id',f.id,'revision',f.family_revision,'name',f.name,'category',f.category,'photo',f.cover_photo,
    'gallery',coalesce((select jsonb_agg(g.photo order by g.position) from catalogue_relational_stage.working_gallery g
      where (g.owner_id,g.source_revision,g.family_id)=(f.owner_id,f.source_revision,f.id)),'[]'::jsonb),
    'collections',coalesce((select jsonb_agg(m.collection order by m.position) from catalogue_relational_stage.working_memberships m
      where (m.owner_id,m.source_revision,m.family_id)=(f.owner_id,f.source_revision,f.id)),'[]'::jsonb),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'variant',v.name,'unit',v.unit,'ready',v.ready,
      'overridePhoto',v.override_photo,'rateRevision',s.record_revision,'purchase',s.purchase_text,'rate',s.rate_text) order by v.position)
      from catalogue_relational_stage.working_variants v join catalogue_relational_stage.rate_state s
      on (s.owner_id,s.source_revision,s.variant_id)=(v.owner_id,v.source_revision,v.id)
      where (v.owner_id,v.source_revision,v.family_id)=(f.owner_id,f.source_revision,f.id)),'[]'::jsonb))
  into result from catalogue_relational_stage.working_families f where (f.owner_id,f.source_revision,f.id)=(p_owner,p_source,p_id);
  if result is null then raise exception 'Product not found' using errcode='P0002'; end if;
  return result;
end;
$$;
revoke all on function catalogue_relational_stage.working_family(uuid,uuid,text) from public,anon,authenticated,service_role;

-- An existing legacy media reference is permitted only unchanged in its
-- original slot. New references must have canonical content-addressed syntax.
-- Actual byte ownership/availability must be checked by a future gateway.
create function catalogue_relational_stage.checked_product_photo(p_photo text,p_before text)
returns boolean language sql immutable security invoker set search_path='' as $$
  select p_photo is not null and (p_photo='' or p_photo is not distinct from p_before or p_photo ~ '^/api/photos/[a-f0-9]{64}$');
$$;
revoke all on function catalogue_relational_stage.checked_product_photo(text,text) from public,anon,authenticated,service_role;

-- Full family metadata command; existing prices are deliberately excluded.
-- Initial new-variant prices are optional and go through the existing audited
-- rate transaction. No deletion or verification/publication through this API.
create function catalogue_relational_stage.save_working_family(
  p_owner uuid,p_source uuid,p_expected uuid,p_product jsonb
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  fid text; prior catalogue_relational_stage.working_families%rowtype;
  old_variant catalogue_relational_stage.working_variants%rowtype;
  v jsonb; i bigint; gallery_photo text; prior_photo text; next_position integer; rate_rev uuid;
  is_new boolean; variant_exists boolean; family_changed boolean; next_ready boolean;
  prior_json jsonb; proposed_metadata jsonb; actual_metadata jsonb;
begin
  perform catalogue_relational_stage.lock_rate_source(p_owner,p_source);
  if (jsonb_typeof(p_product)='object' and p_product ?& array['id','name','category','photo','gallery','collections','variants']
    and p_product-array['id','name','category','photo','gallery','collections','variants']='{}'::jsonb
    and jsonb_typeof(p_product->'id')='string' and jsonb_typeof(p_product->'name')='string'
    and jsonb_typeof(p_product->'category')='string' and jsonb_typeof(p_product->'photo')='string'
    and jsonb_typeof(p_product->'gallery')='array' and jsonb_typeof(p_product->'collections')='array'
    and jsonb_typeof(p_product->'variants')='array') is not true then
    raise exception 'Invalid product command' using errcode='22023';
  end if;
  fid:=p_product->>'id';
  if fid !~ '^[A-Za-z0-9-]{1,64}$' or length(p_product->>'name') not between 1 and 100
    or btrim(p_product->>'name')<>p_product->>'name'
    or jsonb_array_length(p_product->'variants') not between 1 and 200
    or jsonb_array_length(p_product->'gallery')>100 or jsonb_array_length(p_product->'collections')>200
  then raise exception 'Invalid product fields' using errcode='22023'; end if;
  -- Serialize metadata commands per owner, not rate edits. Avoid creation
  -- races over names and positions, and do not grant raw access to callers.
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
  if not exists(select 1 from catalogue_relational_stage.rate_workspaces where owner_id=p_owner and source_revision=p_source)
    then raise exception 'Working generation not open' using errcode='P0002';end if;
  select f.* into prior from catalogue_relational_stage.working_families f
    where (f.owner_id,f.source_revision,f.id)=(p_owner,p_source,fid) for update;
  is_new:=not found;
  if (is_new and p_expected is not null) or (not is_new and p_expected is distinct from prior.family_revision)
    then raise exception 'Family revision mismatch' using errcode='40001';end if;
  if not catalogue_relational_stage.checked_product_photo(p_product->>'photo',prior.cover_photo)
    then raise exception 'Invalid cover reference' using errcode='22023';end if;
  if not exists(select 1 from catalogue_relational_stage.categories c where (c.owner_id,c.source_revision,c.name)=(p_owner,p_source,p_product->>'category'))
    then raise exception 'Unknown category' using errcode='22023';end if;
  if exists(select 1 from catalogue_relational_stage.working_families f where f.owner_id=p_owner and f.source_revision=p_source
    and f.id<>fid and f.category=p_product->>'category' and lower(btrim(f.name))=lower(p_product->>'name')
    and (is_new or prior.name is distinct from p_product->>'name' or prior.category is distinct from p_product->>'category'))
    then raise exception 'Duplicate product name in category' using errcode='23505';end if;
  if exists(select 1 from jsonb_array_elements(p_product->'gallery') x where jsonb_typeof(x)<>'string' or x#>>'{}'='')
    or (select count(*) from jsonb_array_elements(p_product->'gallery'))<>(select count(distinct x) from jsonb_array_elements(p_product->'gallery') x)
    or exists(select 1 from jsonb_array_elements(p_product->'collections') x where jsonb_typeof(x)<>'string')
    or (select count(*) from jsonb_array_elements(p_product->'collections'))<>(select count(distinct x) from jsonb_array_elements(p_product->'collections') x)
    then raise exception 'Invalid gallery or collections' using errcode='22023';end if;
  for gallery_photo in select jsonb_array_elements_text(p_product->'gallery') loop
    select g.photo into prior_photo from catalogue_relational_stage.working_gallery g
      where (g.owner_id,g.source_revision,g.family_id,g.photo)=(p_owner,p_source,fid,gallery_photo);
    if not catalogue_relational_stage.checked_product_photo(gallery_photo,prior_photo)
      then raise exception 'Invalid gallery reference' using errcode='22023';end if;
  end loop;
  if exists(select 1 from jsonb_array_elements_text(p_product->'collections') x(name)
    where not exists(select 1 from catalogue_relational_stage.collections c where (c.owner_id,c.source_revision,c.name)=(p_owner,p_source,x.name)))
    then raise exception 'Unknown collection' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements(p_product->'variants') x
    where (jsonb_typeof(x)='object' and x ?& array['id','variant','unit','overridePhoto']
      and x-array['id','variant','unit','overridePhoto','purchase','rate']='{}'::jsonb
      and jsonb_typeof(x->'id')='string' and x->>'id' ~ '^[A-Za-z0-9-]{1,64}$'
      and jsonb_typeof(x->'variant')='string' and length(x->>'variant')<=100 and btrim(x->>'variant')=x->>'variant'
      and (jsonb_array_length(p_product->'variants')=1 or length(x->>'variant')>0)
      and jsonb_typeof(x->'unit')='string' and x->>'unit' in ('Piece','Pack','Box','Carton','Roll','Set')
      and jsonb_typeof(x->'overridePhoto')='string'
      and (not x?'purchase' or jsonb_typeof(x->'purchase') in ('string','null'))
      and (not x?'rate' or jsonb_typeof(x->'rate') in ('string','null'))) is not true)
    or (select count(*) from jsonb_array_elements(p_product->'variants'))<>(select count(distinct x->>'id') from jsonb_array_elements(p_product->'variants') x)
    or (select count(*) from jsonb_array_elements(p_product->'variants'))<>(select count(distinct lower(x->>'variant')) from jsonb_array_elements(p_product->'variants') x)
    then raise exception 'Invalid or duplicate variants' using errcode='22023';end if;
  if exists(select 1 from catalogue_relational_stage.working_variants old
    where (old.owner_id,old.source_revision,old.family_id)=(p_owner,p_source,fid)
      and not exists(select 1 from jsonb_array_elements(p_product->'variants') x where x->>'id'=old.id))
    then raise exception 'Variant removal requires separate archive workflow' using errcode='22023';end if;
  if not is_new then prior_json:=catalogue_relational_stage.working_family(p_owner,p_source,fid);end if;
  if is_new then
    select coalesce(max(position)+1,0) into next_position from catalogue_relational_stage.working_families where owner_id=p_owner and source_revision=p_source;
    insert into catalogue_relational_stage.working_families(owner_id,source_revision,id,name,category,cover_photo,position)
    values(p_owner,p_source,fid,p_product->>'name',p_product->>'category',p_product->>'photo',next_position);
  end if;
  family_changed:=is_new or prior.name is distinct from p_product->>'name' or prior.category is distinct from p_product->>'category'
    or prior.cover_photo is distinct from p_product->>'photo' or prior_json->'gallery' is distinct from p_product->'gallery';
  -- Move existing positions above the submitted range first to allow reorder
  -- without transient unique violations. All writes are one transaction.
  update catalogue_relational_stage.working_variants set position=position+1000000
    where (owner_id,source_revision,family_id)=(p_owner,p_source,fid);
  for v,i in select value,ordinality from jsonb_array_elements(p_product->'variants') with ordinality loop
    select w.* into old_variant from catalogue_relational_stage.working_variants w
      where (w.owner_id,w.source_revision,w.id)=(p_owner,p_source,v->>'id') for update;
    variant_exists:=found;
    if variant_exists and old_variant.family_id<>fid then raise exception 'Variant ID belongs to another product' using errcode='23505';end if;
    if not catalogue_relational_stage.checked_product_photo(v->>'overridePhoto',old_variant.override_photo)
      then raise exception 'Invalid variant photo reference' using errcode='22023';end if;
    if variant_exists then
      if v?'purchase' or v?'rate' then raise exception 'Existing rates require the separate rate revision command' using errcode='22023';end if;
      next_ready:=old_variant.ready and not family_changed and old_variant.name=v->>'variant'
        and old_variant.unit=v->>'unit' and old_variant.override_photo=v->>'overridePhoto';
      update catalogue_relational_stage.working_variants set name=v->>'variant',unit=v->>'unit',override_photo=v->>'overridePhoto',
        ready=next_ready,position=(i-1)::integer where (owner_id,source_revision,id)=(p_owner,p_source,v->>'id');
    else
      insert into catalogue_relational_stage.working_variants(owner_id,source_revision,id,family_id,name,unit,ready,override_photo,position)
      values(p_owner,p_source,v->>'id',fid,v->>'variant',v->>'unit',false,v->>'overridePhoto',(i-1)::integer);
      rate_rev:=gen_random_uuid();
      insert into catalogue_relational_stage.rate_state values(p_owner,p_source,v->>'id','','',rate_rev);
      perform catalogue_relational_stage.update_variant_rate(p_owner,p_source,v->>'id',rate_rev,v->>'purchase',v->>'rate');
    end if;
  end loop;
  delete from catalogue_relational_stage.working_gallery where (owner_id,source_revision,family_id)=(p_owner,p_source,fid);
  insert into catalogue_relational_stage.working_gallery
    select p_owner,p_source,fid,(ordinality-1)::integer,value from jsonb_array_elements_text(p_product->'gallery') with ordinality;
  delete from catalogue_relational_stage.working_memberships where (owner_id,source_revision,family_id)=(p_owner,p_source,fid);
  insert into catalogue_relational_stage.working_memberships
    select p_owner,p_source,fid,(ordinality-1)::integer,value from jsonb_array_elements_text(p_product->'collections') with ordinality;
  update catalogue_relational_stage.working_families set name=p_product->>'name',category=p_product->>'category',cover_photo=p_product->>'photo'
    where (owner_id,source_revision,id)=(p_owner,p_source,fid);
  actual_metadata:=catalogue_relational_stage.working_family(p_owner,p_source,fid);
  -- Compare excluding prices/revisions: concurrent rate updates are unrelated.
  proposed_metadata:=(actual_metadata-array['revision','variants'])||jsonb_build_object('variants',
    (select jsonb_agg(x-array['purchase','rate','rateRevision'] order by ordinality) from jsonb_array_elements(actual_metadata->'variants') with ordinality t(x,ordinality)));
  if not is_new and proposed_metadata is distinct from
    ((prior_json-array['revision','variants'])||jsonb_build_object('variants',
      (select jsonb_agg(x-array['purchase','rate','rateRevision'] order by ordinality) from jsonb_array_elements(prior_json->'variants') with ordinality t(x,ordinality))))
  then
    update catalogue_relational_stage.working_families set family_revision=gen_random_uuid() where (owner_id,source_revision,id)=(p_owner,p_source,fid);
  end if;
  return catalogue_relational_stage.working_family(p_owner,p_source,fid);
end;
$$;
revoke all on function catalogue_relational_stage.save_working_family(uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
commit;
