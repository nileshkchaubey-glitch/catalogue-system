-- Isolated rehearsal only. No public RPC, live gateway or production cutover.
-- Keep the reconciled staging generation immutable; work on a separate overlay.
begin;
create table catalogue_relational_stage.rate_workspaces (
  owner_id uuid not null, source_revision uuid not null,
  opened_at timestamptz not null default now(),
  primary key(owner_id,source_revision),
  foreign key(owner_id,source_revision) references catalogue_relational_stage.generations
);
-- Mutable product metadata uses the same rate workspace, not another
-- independently activated store. The original stage stays unchanged.
create table catalogue_relational_stage.working_families (
  owner_id uuid not null,source_revision uuid not null,id text not null,
  name text not null,category text not null,cover_photo text not null,
  position integer not null check(position>=0),family_revision uuid not null default gen_random_uuid(),
  primary key(owner_id,source_revision,id),
  unique(owner_id,source_revision,position),
  foreign key(owner_id,source_revision) references catalogue_relational_stage.rate_workspaces,
  foreign key(owner_id,source_revision,category) references catalogue_relational_stage.categories
);
create table catalogue_relational_stage.working_variants (
  owner_id uuid not null,source_revision uuid not null,id text not null,family_id text not null,
  name text not null,unit text not null,ready boolean not null,override_photo text not null,
  position integer not null check(position>=0),
  primary key(owner_id,source_revision,id),
  unique(owner_id,source_revision,family_id,position) deferrable initially immediate,
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.working_families,
  check(unit in ('Piece','Pack','Box','Carton','Roll','Set'))
);
create table catalogue_relational_stage.working_gallery (
  owner_id uuid not null,source_revision uuid not null,family_id text not null,position integer not null check(position>=0),photo text not null,
  primary key(owner_id,source_revision,family_id,position),
  unique(owner_id,source_revision,family_id,photo),
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.working_families
);
create table catalogue_relational_stage.working_memberships (
  owner_id uuid not null,source_revision uuid not null,family_id text not null,position integer not null check(position>=0),collection text not null,
  primary key(owner_id,source_revision,family_id,position),
  unique(owner_id,source_revision,family_id,collection),
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.working_families,
  foreign key(owner_id,source_revision,collection) references catalogue_relational_stage.collections
);
create table catalogue_relational_stage.rate_state (
  owner_id uuid not null, source_revision uuid not null, variant_id text not null,
  purchase_text text not null, rate_text text not null, record_revision uuid not null,
  primary key(owner_id,source_revision,variant_id),
  foreign key(owner_id,source_revision) references catalogue_relational_stage.rate_workspaces,
  foreign key(owner_id,source_revision,variant_id) references catalogue_relational_stage.working_variants,
  check(purchase_text='' or (purchase_text ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and nullif(purchase_text,'')::numeric>0)),
  check(rate_text='' or (rate_text ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and nullif(rate_text,'')::numeric>0))
);
create table catalogue_relational_stage.rate_edits (
  owner_id uuid not null, source_revision uuid not null, variant_id text not null,
  position bigint not null check(position>=0), prior_revision uuid not null, record_revision uuid not null,
  purchase_before text not null, purchase_after text not null,
  rate_before text not null, rate_after text not null, recorded_at timestamptz not null,
  primary key(owner_id,source_revision,variant_id,position),
  unique(owner_id,source_revision,variant_id,record_revision),
  foreign key(owner_id,source_revision,variant_id) references catalogue_relational_stage.rate_state,
  check(prior_revision<>record_revision),
  check(purchase_before<>purchase_after or rate_before<>rate_after)
);
do $$
declare t text;
begin
  foreach t in array array['rate_workspaces','rate_state','rate_edits','working_families','working_variants','working_gallery','working_memberships'] loop
    execute format('alter table catalogue_relational_stage.%I enable row level security',t);
    execute format('revoke all on catalogue_relational_stage.%I from public,anon,authenticated,service_role',t);
  end loop;
end;
$$;
create function catalogue_relational_stage.guard_rate_edit_history()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  raise exception 'Rate edit history is append-only' using errcode='23514';
end;
$$;
revoke all on function catalogue_relational_stage.guard_rate_edit_history() from public,anon,authenticated,service_role;
create trigger rate_edits_immutable before update or delete or truncate
on catalogue_relational_stage.rate_edits for each statement
execute function catalogue_relational_stage.guard_rate_edit_history();

-- Recheck the still-authoritative source for every operation. Share locks
-- permit independent variant edits but block concurrent legacy workspace writes.
create function catalogue_relational_stage.lock_rate_source(p_owner uuid,p_source uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.catalogue_workspaces w
    where w.owner_id=p_owner and w.revision=p_source for share;
  if not found then raise exception 'Source revision mismatch' using errcode='40001'; end if;
end;
$$;
revoke all on function catalogue_relational_stage.lock_rate_source(uuid,uuid) from public,anon,authenticated,service_role;

create function catalogue_relational_stage.open_rate_workspace(p_owner uuid,p_source uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform catalogue_relational_stage.lock_rate_source(p_owner,p_source);
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
  if not exists(select 1 from catalogue_relational_stage.generations g where g.owner_id=p_owner and g.source_revision=p_source)
  then raise exception 'Verified stage required' using errcode='23514'; end if;
  insert into catalogue_relational_stage.rate_workspaces(owner_id,source_revision)
  values(p_owner,p_source) on conflict do nothing;
  if not found then return false; end if;
  insert into catalogue_relational_stage.working_families(owner_id,source_revision,id,name,category,cover_photo,position)
  select owner_id,source_revision,id,name,category,cover_photo,position from catalogue_relational_stage.families where owner_id=p_owner and source_revision=p_source;
  insert into catalogue_relational_stage.working_variants(owner_id,source_revision,id,family_id,name,unit,ready,override_photo,position)
  select owner_id,source_revision,id,family_id,name,unit,ready,override_photo,position from catalogue_relational_stage.variants where owner_id=p_owner and source_revision=p_source;
  insert into catalogue_relational_stage.working_gallery
  select owner_id,source_revision,family_id,position,photo from catalogue_relational_stage.gallery where owner_id=p_owner and source_revision=p_source;
  insert into catalogue_relational_stage.working_memberships
  select owner_id,source_revision,family_id,position,collection from catalogue_relational_stage.memberships where owner_id=p_owner and source_revision=p_source;
  insert into catalogue_relational_stage.rate_state(owner_id,source_revision,variant_id,purchase_text,rate_text,record_revision)
  select owner_id,source_revision,id,purchase_text,rate_text,record_revision from catalogue_relational_stage.variants
  where owner_id=p_owner and source_revision=p_source;
  return true;
end;
$$;
revoke all on function catalogue_relational_stage.open_rate_workspace(uuid,uuid) from public,anon,authenticated,service_role;

-- A null means preserve; an empty, malformed, zero or negative price is not
-- accepted. Equivalent decimals preserve the legacy string and revision.
create function catalogue_relational_stage.checked_rate(p_value text,p_before text)
returns text language plpgsql immutable security invoker set search_path='' as $$
begin
  if p_value is null then return p_before; end if;
  if p_value !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' then
    raise exception 'Invalid price' using errcode='22023';
  end if;
  if p_value::numeric<=0 then raise exception 'Invalid price' using errcode='22023'; end if;
  if nullif(p_before,'')::numeric=p_value::numeric then return p_before; end if;
  return p_value::numeric(10,2)::text;
end;
$$;
revoke all on function catalogue_relational_stage.checked_rate(text,text) from public,anon,authenticated,service_role;

-- Transactional record-level write. The trusted rehearsal operator supplies
-- the owner; do not expose to clients without an owner/session-bound gateway.
create function catalogue_relational_stage.update_variant_rate(
  p_owner uuid,p_source uuid,p_variant text,p_expected uuid,p_purchase text,p_rate text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior catalogue_relational_stage.rate_state%rowtype;
  next_purchase text; next_rate text; next_revision uuid; next_position bigint;
begin
  perform catalogue_relational_stage.lock_rate_source(p_owner,p_source);
  select s.* into prior from catalogue_relational_stage.rate_state s
    where s.owner_id=p_owner and s.source_revision=p_source and s.variant_id=p_variant for update;
  if not found then raise exception 'Variant not found in rate workspace' using errcode='P0002'; end if;
  if p_expected is null or p_expected<>prior.record_revision then
    raise exception 'Record revision mismatch' using errcode='40001';
  end if;
  next_purchase:=catalogue_relational_stage.checked_rate(p_purchase,prior.purchase_text);
  next_rate:=catalogue_relational_stage.checked_rate(p_rate,prior.rate_text);
  if next_purchase=prior.purchase_text and next_rate=prior.rate_text then
    return jsonb_build_object('changed',false,'id',p_variant,'revision',prior.record_revision,
      'purchase',prior.purchase_text,'rate',prior.rate_text);
  end if;
  next_revision:=gen_random_uuid();
  select coalesce(max(e.position)+1,0) into next_position from catalogue_relational_stage.rate_edits e
    where e.owner_id=p_owner and e.source_revision=p_source and e.variant_id=p_variant;
  update catalogue_relational_stage.rate_state set purchase_text=next_purchase,rate_text=next_rate,record_revision=next_revision
    where owner_id=p_owner and source_revision=p_source and variant_id=p_variant and record_revision=p_expected;
  if not found then raise exception 'Record revision mismatch' using errcode='40001'; end if;
  insert into catalogue_relational_stage.rate_edits(owner_id,source_revision,variant_id,position,prior_revision,record_revision,
    purchase_before,purchase_after,rate_before,rate_after,recorded_at)
  values(p_owner,p_source,p_variant,next_position,p_expected,next_revision,prior.purchase_text,next_purchase,
    prior.rate_text,next_rate,clock_timestamp());
  return jsonb_build_object('changed',true,'id',p_variant,'revision',next_revision,'purchase',next_purchase,'rate',next_rate);
end;
$$;
revoke all on function catalogue_relational_stage.update_variant_rate(uuid,uuid,text,uuid,text,text) from public,anon,authenticated,service_role;

-- Bounded keyset page. Cursor is the last returned variant ID. Search is a
-- literal case-insensitive substring, not an arbitrary SQL pattern.
create function catalogue_relational_stage.rate_page(p_owner uuid,p_source uuid,p_after text,p_limit integer,p_query text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if p_limit is null or p_limit<1 or p_limit>100 or length(coalesce(p_query,''))>100
    or length(coalesce(p_after,''))>64 then raise exception 'Invalid page parameters' using errcode='22023'; end if;
  perform catalogue_relational_stage.lock_rate_source(p_owner,p_source);
  if not exists(select 1 from catalogue_relational_stage.rate_workspaces w where w.owner_id=p_owner and w.source_revision=p_source)
    then raise exception 'Rate workspace not open' using errcode='P0002'; end if;
  with page as (
    select s.variant_id id,s.record_revision revision,s.purchase_text purchase,s.rate_text rate,
      f.name product,v.name variant,v.unit,f.category
    from catalogue_relational_stage.rate_state s
    join catalogue_relational_stage.working_variants v on (v.owner_id,v.source_revision,v.id)=(s.owner_id,s.source_revision,s.variant_id)
    join catalogue_relational_stage.working_families f on (f.owner_id,f.source_revision,f.id)=(v.owner_id,v.source_revision,v.family_id)
    where s.owner_id=p_owner and s.source_revision=p_source
      and (p_after is null or s.variant_id>p_after)
      and strpos(lower(concat_ws(' ',f.name,v.name,v.unit,f.category)),lower(coalesce(p_query,'')))>0
    order by s.variant_id limit (p_limit+1)
  ), shown as (select * from page order by id limit p_limit)
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(shown) order by id) from shown),'[]'::jsonb),
    'nextCursor',case when (select count(*) from page)>p_limit then (select max(id) from shown) else null end) into result;
  return result;
end;
$$;
revoke all on function catalogue_relational_stage.rate_page(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
commit;
