-- Staged design only. NOT an automatically applied migration.
-- Run only in an isolated synthetic database; no production invocation.
-- The current workspace is still the authoritative source. No trigger,
-- public RPC, exposed table, client grant, or cutover is introduced.
begin;
create schema catalogue_relational_stage;
revoke all on schema catalogue_relational_stage from public, anon, authenticated, service_role;
create table catalogue_relational_stage.generations (
  owner_id uuid not null references public.business_profiles(owner_id) on delete restrict,
  source_revision uuid not null,
  explicit_department_order boolean not null,
  staged_at timestamptz not null default now(),
  primary key (owner_id,source_revision)
);
create table catalogue_relational_stage.departments (
  owner_id uuid not null, source_revision uuid not null,
  name text not null, position integer not null check(position>=0),
  primary key(owner_id,source_revision,name),
  unique(owner_id,source_revision,position),
  foreign key(owner_id,source_revision) references catalogue_relational_stage.generations
);
create table catalogue_relational_stage.categories (
  owner_id uuid not null, source_revision uuid not null,
  name text not null, department text not null, position integer not null check(position>=0),
  primary key(owner_id,source_revision,name),
  unique(owner_id,source_revision,department,position),
  foreign key(owner_id,source_revision,department) references catalogue_relational_stage.departments
);
create table catalogue_relational_stage.collections (
  owner_id uuid not null, source_revision uuid not null,
  name text not null, position integer not null check(position>=0),
  primary key(owner_id,source_revision,name),
  unique(owner_id,source_revision,position),
  foreign key(owner_id,source_revision) references catalogue_relational_stage.generations
);
create table catalogue_relational_stage.families (
  owner_id uuid not null, source_revision uuid not null,
  id text not null, name text not null, category text not null, cover_photo text not null,
  position integer not null check(position>=0),
  primary key(owner_id,source_revision,id),
  unique(owner_id,source_revision,position),
  foreign key(owner_id,source_revision,category) references catalogue_relational_stage.categories,
  check(id ~ '^[A-Za-z0-9-]{1,64}$')
);
create table catalogue_relational_stage.variants (
  owner_id uuid not null, source_revision uuid not null,
  id text not null, family_id text not null, name text not null,
  position integer not null check(position>=0), unit text not null,
  purchase_text text not null, rate_text text not null,
  purchase_amount numeric(10,2) generated always as (nullif(purchase_text,'')::numeric) stored,
  rate_amount numeric(10,2) generated always as (nullif(rate_text,'')::numeric) stored,
  ready boolean not null, override_photo text not null,
  record_revision uuid not null default gen_random_uuid(),
  primary key(owner_id,source_revision,id),
  unique(owner_id,source_revision,family_id,position),
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.families,
  check(id ~ '^[A-Za-z0-9-]{1,64}$'),
  check(unit in ('Piece','Pack','Box','Carton','Roll','Set')),
  check(purchase_text='' or (purchase_text ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and purchase_amount>0)),
  check(rate_text='' or (rate_text ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and rate_amount>0))
);
create table catalogue_relational_stage.gallery (
  owner_id uuid not null, source_revision uuid not null,
  family_id text not null, position integer not null check(position>=0), photo text not null,
  primary key(owner_id,source_revision,family_id,position),
  unique(owner_id,source_revision,family_id,photo),
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.families
);
create table catalogue_relational_stage.memberships (
  owner_id uuid not null, source_revision uuid not null,
  family_id text not null, position integer not null check(position>=0), collection text not null,
  primary key(owner_id,source_revision,family_id,position),
  unique(owner_id,source_revision,family_id,collection),
  foreign key(owner_id,source_revision,family_id) references catalogue_relational_stage.families,
  foreign key(owner_id,source_revision,collection) references catalogue_relational_stage.collections
);
create table catalogue_relational_stage.price_events (
  owner_id uuid not null, source_revision uuid not null,
  variant_id text not null, position integer not null check(position>=0),
  at_text text not null, rate_text text not null,
  primary key(owner_id,source_revision,variant_id,position),
  foreign key(owner_id,source_revision,variant_id) references catalogue_relational_stage.variants,
  check(rate_text='' or (rate_text ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and nullif(rate_text,'')::numeric>0))
);
create index stage_family_category_name on catalogue_relational_stage.families(owner_id,source_revision,category,lower(name),id);
create index stage_variant_family on catalogue_relational_stage.variants(owner_id,source_revision,family_id);
create index stage_membership_collection on catalogue_relational_stage.memberships(owner_id,source_revision,collection,family_id);
-- Defense in depth. There are deliberately no client policies or grants yet.
do $$
declare t text;
begin
  foreach t in array array['generations','departments','categories','collections','families','variants','gallery','memberships','price_events'] loop
    execute format('alter table catalogue_relational_stage.%I enable row level security',t);
    execute format('revoke all on catalogue_relational_stage.%I from public,anon,authenticated,service_role',t);
  end loop;
end;
$$;

-- Canonical product/taxonomy reconstruction; preserve all original array
-- order, optional departmentOrder absence, exact price strings and IDs.
create function catalogue_relational_stage.read_projection(p_owner uuid,p_revision uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'departments', coalesce((
      select jsonb_object_agg(d.name,coalesce((
        select jsonb_agg(c.name order by c.position) from catalogue_relational_stage.categories c
        where c.owner_id=d.owner_id and c.source_revision=d.source_revision and c.department=d.name
      ),'[]'::jsonb)) from catalogue_relational_stage.departments d
      where d.owner_id=g.owner_id and d.source_revision=g.source_revision
    ),'{}'::jsonb),
   'collections',coalesce((
      select jsonb_agg(c.name order by c.position) from catalogue_relational_stage.collections c
      where c.owner_id=g.owner_id and c.source_revision=g.source_revision
   ),'[]'::jsonb),
   'families',coalesce((
      select jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'category',f.category,'photo',f.cover_photo,
        'gallery',coalesce((select jsonb_agg(m.photo order by m.position) from catalogue_relational_stage.gallery m
          where m.owner_id=f.owner_id and m.source_revision=f.source_revision and m.family_id=f.id),'[]'::jsonb),
        'collections',coalesce((select jsonb_agg(m.collection order by m.position) from catalogue_relational_stage.memberships m
          where m.owner_id=f.owner_id and m.source_revision=f.source_revision and m.family_id=f.id),'[]'::jsonb),
        'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'variant',v.name,'unit',v.unit,
          'purchase',v.purchase_text,'rate',v.rate_text,'ready',v.ready,'overridePhoto',v.override_photo,
          'history',coalesce((select jsonb_agg(jsonb_build_object('at',h.at_text,'rate',h.rate_text) order by h.position)
            from catalogue_relational_stage.price_events h where h.owner_id=v.owner_id and h.source_revision=v.source_revision and h.variant_id=v.id),'[]'::jsonb)
          ) order by v.position) from catalogue_relational_stage.variants v
          where v.owner_id=f.owner_id and v.source_revision=f.source_revision and v.family_id=f.id),'[]'::jsonb)
      ) order by f.position) from catalogue_relational_stage.families f
      where f.owner_id=g.owner_id and f.source_revision=g.source_revision
   ),'[]'::jsonb)
 ) || case when g.explicit_department_order then jsonb_build_object('departmentOrder',coalesce((
      select jsonb_agg(d.name order by d.position) from catalogue_relational_stage.departments d
      where d.owner_id=g.owner_id and d.source_revision=g.source_revision
   ),'[]'::jsonb)) else '{}'::jsonb end
 from catalogue_relational_stage.generations g
 where g.owner_id=p_owner and g.source_revision=p_revision;
$$;
revoke all on function catalogue_relational_stage.read_projection(uuid,uuid) from public,anon,authenticated,service_role;

-- Operator-only rehearsal. Lock the exact source revision, copy product and
-- taxonomy rows in one transaction, compare source JSONB before accepting.
-- No changes to source, customer, quotation or media bytes. A new generation
-- is independent of an older one; a conflicting retry is rejected.
create function catalogue_relational_stage.stage_projection(p_owner uuid,p_revision uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  source jsonb; expected jsonb; actual jsonb;
begin
  select w.document into source from public.catalogue_workspaces w
    where w.owner_id=p_owner and w.revision=p_revision for share;
  if not found then raise exception 'Source revision mismatch' using errcode='40001'; end if;
  if (source->'schema'='3'::jsonb and jsonb_typeof(source->'departments')='object'
    and jsonb_typeof(source->'collections')='array' and jsonb_typeof(source->'families')='array') is not true then
    raise exception 'Unsupported source projection' using errcode='23514';
  end if;
  expected:=jsonb_build_object('departments',source->'departments','collections',source->'collections','families',source->'families');
  if source?'departmentOrder' then expected:=expected||jsonb_build_object('departmentOrder',source->'departmentOrder'); end if;
  -- Serialize competing stage calls for the same source owner without changing
  -- the source row. Hash collisions only cause extra serialization.
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
  if exists(select 1 from catalogue_relational_stage.generations g where g.owner_id=p_owner and g.source_revision=p_revision) then
    actual:=catalogue_relational_stage.read_projection(p_owner,p_revision);
    if actual is distinct from expected then raise exception 'Existing projection differs from source' using errcode='23514'; end if;
    return jsonb_build_object('verified',true,'activated',false,'reused',true);
  end if;
  insert into catalogue_relational_stage.generations(owner_id,source_revision,explicit_department_order)
  values(p_owner,p_revision,source?'departmentOrder');
  insert into catalogue_relational_stage.departments(owner_id,source_revision,name,position)
  select p_owner,p_revision,d.name,(d.ordinality-1)::integer
  from jsonb_array_elements_text(case when source?'departmentOrder' then source->'departmentOrder'
    else (select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_object_keys(source->'departments') k) end) with ordinality d(name,ordinality);
  insert into catalogue_relational_stage.categories(owner_id,source_revision,name,department,position)
  select p_owner,p_revision,c.name,d.key,(c.ordinality-1)::integer
  from jsonb_each(source->'departments') d cross join lateral jsonb_array_elements_text(d.value) with ordinality c(name,ordinality);
  insert into catalogue_relational_stage.collections(owner_id,source_revision,name,position)
  select p_owner,p_revision,c.name,(c.ordinality-1)::integer
  from jsonb_array_elements_text(source->'collections') with ordinality c(name,ordinality);
  insert into catalogue_relational_stage.families(owner_id,source_revision,id,name,category,cover_photo,position)
  select p_owner,p_revision,f.value->>'id',f.value->>'name',f.value->>'category',f.value->>'photo',(f.ordinality-1)::integer
  from jsonb_array_elements(source->'families') with ordinality f(value,ordinality);
  insert into catalogue_relational_stage.variants(owner_id,source_revision,id,family_id,name,position,unit,purchase_text,rate_text,ready,override_photo)
  select p_owner,p_revision,v.value->>'id',f.value->>'id',v.value->>'variant',(v.ordinality-1)::integer,
    v.value->>'unit',v.value->>'purchase',v.value->>'rate',(v.value->>'ready')::boolean,v.value->>'overridePhoto'
  from jsonb_array_elements(source->'families') f(value)
    cross join lateral jsonb_array_elements(f.value->'variants') with ordinality v(value,ordinality);
  insert into catalogue_relational_stage.gallery(owner_id,source_revision,family_id,position,photo)
  select p_owner,p_revision,f.value->>'id',(m.ordinality-1)::integer,m.photo
  from jsonb_array_elements(source->'families') f(value)
    cross join lateral jsonb_array_elements_text(f.value->'gallery') with ordinality m(photo,ordinality);
  insert into catalogue_relational_stage.memberships(owner_id,source_revision,family_id,position,collection)
  select p_owner,p_revision,f.value->>'id',(m.ordinality-1)::integer,m.collection
  from jsonb_array_elements(source->'families') f(value)
    cross join lateral jsonb_array_elements_text(f.value->'collections') with ordinality m(collection,ordinality);
  insert into catalogue_relational_stage.price_events(owner_id,source_revision,variant_id,position,at_text,rate_text)
  select p_owner,p_revision,v.value->>'id',(h.ordinality-1)::integer,h.value->>'at',h.value->>'rate'
  from jsonb_array_elements(source->'families') f(value)
    cross join lateral jsonb_array_elements(f.value->'variants') v(value)
    cross join lateral jsonb_array_elements(v.value->'history') with ordinality h(value,ordinality);
  actual:=catalogue_relational_stage.read_projection(p_owner,p_revision);
  if actual is distinct from expected then
    raise exception 'Projection reconciliation failed' using errcode='23514';
  end if;
  return jsonb_build_object('verified',true,'activated',false,'reused',false);
end;
$$;
revoke all on function catalogue_relational_stage.stage_projection(uuid,uuid) from public,anon,authenticated,service_role;
commit;
