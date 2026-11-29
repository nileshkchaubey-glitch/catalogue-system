-- One active store per owner. The original document is an inactive rollback
-- checkpoint after activation. All app access uses the existing session and key.
create table catalogue_private.relational_heads (
  owner_id uuid primary key references auth.users(id) on delete restrict,
  revision uuid not null,
  source_revision uuid,
  active boolean not null default true,
  activated_at timestamptz not null default statement_timestamp()
);

create table catalogue_private.relational_records (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  kind text not null check (kind in ('settings', 'family', 'variant', 'customer', 'draft', 'snapshot', 'extraction')),
  id text not null check (id ~ '^[A-Za-z0-9-]{1,64}$'),
  parent_id text,
  parent_kind text generated always as (case when kind = 'variant' then 'family' end) stored,
  position integer not null check (position between 0 and 1000000),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  purchase_amount numeric(10,2) generated always as (case when kind = 'variant' then nullif(value ->> 'purchase','')::numeric end) stored,
  selling_amount numeric(10,2) generated always as (case when kind = 'variant' then nullif(value ->> 'rate','')::numeric end) stored,
  revision uuid not null default gen_random_uuid(),
  archived_at timestamptz,
  archive_batch uuid,
  primary key (owner_id, kind, id),
  foreign key (owner_id, parent_kind, parent_id)
    references catalogue_private.relational_records(owner_id, kind, id) deferrable initially deferred,
  check ((kind = 'variant') = (parent_id is not null)),
  check (kind <> 'variant' or (purchase_amount is null or purchase_amount > 0) and (selling_amount is null or selling_amount > 0)),
  check (case when kind = 'settings' then id = 'workspace' and position = 0
    else (value ->> 'id' = id) is true end)
);
create index relational_active_family_order
  on catalogue_private.relational_records(owner_id, parent_id, position)
  where kind = 'variant' and archived_at is null;
create unique index relational_active_variant_sku
  on catalogue_private.relational_records(owner_id, lower(value ->> 'sku'))
  where kind = 'variant' and archived_at is null and value ? 'sku';

create table catalogue_private.relational_rate_audit (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  variant_id text not null,
  revision uuid not null,
  prior_revision uuid,
  before_purchase text,
  after_purchase text not null,
  before_rate text,
  after_rate text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, variant_id, revision)
);

create table catalogue_private.relational_recovery (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  revision uuid not null,
  legacy_revision uuid not null,
  document jsonb not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, revision),
  unique (owner_id, legacy_revision)
);

alter table catalogue_private.relational_heads enable row level security;
alter table catalogue_private.relational_records enable row level security;
alter table catalogue_private.relational_rate_audit enable row level security;
alter table catalogue_private.relational_recovery enable row level security;
revoke all on catalogue_private.relational_heads, catalogue_private.relational_records,
  catalogue_private.relational_rate_audit, catalogue_private.relational_recovery from public, anon, authenticated, service_role;
grant select, insert, update on catalogue_private.relational_heads, catalogue_private.relational_records
  to catalogue_workspace_writer;
grant insert on catalogue_private.relational_rate_audit to catalogue_workspace_writer;
grant select (document) on public.catalogue_workspaces to catalogue_workspace_writer;

create policy relational_heads_writer on catalogue_private.relational_heads for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));
create policy relational_records_writer on catalogue_private.relational_records for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));
create policy relational_audit_writer on catalogue_private.relational_rate_audit for insert to catalogue_workspace_writer
  with check (owner_id = (select catalogue_private.active_session_owner()));

create function catalogue_private.require_record_owner(write_required boolean)
returns uuid language plpgsql stable security invoker set search_path = '' as $$
declare
  owner uuid := catalogue_private.active_session_owner();
  write_key text := nullif(current_setting('request.headers', true), '')::jsonb
    ->> 'x-catalogue-workspace-write-key';
begin
  if owner is null or (select count(owner_id) from public.business_profiles where owner_id = owner) <> 1 then
    raise exception 'Active catalogue owner required' using errcode = '42501';
  end if;
  if write_required and (write_key is null or write_key !~ '^[a-f0-9]{64}$'
    or not exists (select 1 from catalogue_private.workspace_write_key
      where key_sha256 = sha256(convert_to(write_key, 'UTF8')))) then
    raise exception 'Workspace write authorization required' using errcode = '42501';
  end if;
  return owner;
end;
$$;
revoke all on function catalogue_private.require_record_owner(boolean) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.require_record_owner(boolean) to catalogue_workspace_writer;

create function catalogue_private.workspace_rows(doc jsonb)
returns table (kind text, id text, parent_id text, ordinal integer, value jsonb)
language sql immutable security invoker set search_path = '' as $$
  select 'settings', 'workspace', null, 0, jsonb_build_object(
    'settings', doc - array['families', 'customers', 'quoteDrafts', 'quoteSnapshots', 'extractionJobs'],
    'hasDrafts', doc ? 'quoteDrafts', 'hasSnapshots', doc ? 'quoteSnapshots', 'hasExtraction', doc ? 'extractionJobs')
  union all
  select 'family', f.value ->> 'id', null, (f.n - 1)::integer, f.value - 'variants'
    from jsonb_array_elements(doc -> 'families') with ordinality as f(value, n)
  union all
  select 'variant', v.value ->> 'id', f.value ->> 'id', (v.n - 1)::integer, v.value
    from jsonb_array_elements(doc -> 'families') as f(value)
    cross join lateral jsonb_array_elements(f.value -> 'variants') with ordinality as v(value, n)
  union all
  select section.kind, x.value ->> 'id', null, (x.n - 1)::integer, x.value
    from (values ('customer', 'customers'), ('draft', 'quoteDrafts'), ('snapshot', 'quoteSnapshots'),
      ('extraction', 'extractionJobs')) as section(kind, field)
    cross join lateral jsonb_array_elements(doc -> section.field) with ordinality as x(value, n);
$$;

create function catalogue_private.reconstruct_workspace(owner uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with variants as (
    select parent_id, jsonb_agg(value order by position, id) as items
    from catalogue_private.relational_records
    where owner_id = owner and kind = 'variant' and archived_at is null group by parent_id
  ), families as (
    select jsonb_agg(f.value || jsonb_build_object('variants', coalesce(v.items, '[]'::jsonb))
      order by f.position, f.id) as items
    from catalogue_private.relational_records f left join variants v on v.parent_id = f.id
    where f.owner_id = owner and f.kind = 'family' and f.archived_at is null
  ), sections as (
    select kind, jsonb_agg(value order by position, id) as items
    from catalogue_private.relational_records
    where owner_id = owner and kind in ('customer', 'draft', 'snapshot', 'extraction') and archived_at is null group by kind
  )
  select (s.value -> 'settings') || jsonb_build_object(
    'families', coalesce((select items from families), '[]'::jsonb),
    'customers', coalesce((select items from sections where kind = 'customer'), '[]'::jsonb))
    || case when s.value -> 'hasDrafts' = 'true'::jsonb then jsonb_build_object(
      'quoteDrafts', coalesce((select items from sections where kind = 'draft'), '[]'::jsonb)) else '{}'::jsonb end
    || case when s.value -> 'hasSnapshots' = 'true'::jsonb then jsonb_build_object(
      'quoteSnapshots', coalesce((select items from sections where kind = 'snapshot'), '[]'::jsonb)) else '{}'::jsonb end
    || case when s.value -> 'hasExtraction' = 'true'::jsonb then jsonb_build_object(
      'extractionJobs', coalesce((select items from sections where kind = 'extraction'), '[]'::jsonb)) else '{}'::jsonb end
  from catalogue_private.relational_records s where s.owner_id = owner and s.kind = 'settings';
$$;
revoke all on function catalogue_private.workspace_rows(jsonb), catalogue_private.reconstruct_workspace(uuid)
  from public, anon, authenticated, service_role;
grant execute on function catalogue_private.workspace_rows(jsonb), catalogue_private.reconstruct_workspace(uuid)
  to catalogue_workspace_writer;

-- The old RPC and the activation/write command serialize on the same owner
-- lock. Any old client holding a pre-cutover revision gets a conflict.
grant create on schema catalogue_private to catalogue_workspace_writer;
set local role catalogue_workspace_writer;
create or replace function catalogue_private.save_workspace(expected_revision uuid, workspace_document jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(true);
  saved_revision uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  if exists (select 1 from catalogue_private.relational_heads where owner_id = owner and active) then return null; end if;
  if expected_revision is null then
    insert into public.catalogue_workspaces (owner_id, revision, document)
    values (owner, gen_random_uuid(), workspace_document) on conflict (owner_id) do nothing
    returning revision into saved_revision;
  else
    update public.catalogue_workspaces set revision = gen_random_uuid(), document = workspace_document
    where owner_id = owner and revision = expected_revision returning revision into saved_revision;
  end if;
  return saved_revision;
end;
$$;
reset role;
revoke create on schema catalogue_private from catalogue_workspace_writer;

create function catalogue_private.read_record_workspace()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(false);
  current_revision uuid;
  doc jsonb;
begin
  select revision into current_revision from catalogue_private.relational_heads where owner_id = owner and active;
  if found then
    return jsonb_build_object('active', true, 'revision', current_revision,
      'document', catalogue_private.reconstruct_workspace(owner));
  end if;
  select revision, document into current_revision, doc from public.catalogue_workspaces where owner_id = owner;
  return jsonb_build_object('active', false, 'revision', current_revision, 'document', doc);
end;
$$;

create function catalogue_private.write_record_workspace(expected_revision uuid, initial_document jsonb, changes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(true);
  current_revision uuid;
  next_revision uuid := gen_random_uuid();
  prior_document jsonb;
  change jsonb;
  record_kind text;
  record_id text;
  prior catalogue_private.relational_records%rowtype;
  next_record_revision uuid;
  incoming_value jsonb;
  before_history jsonb;
  appended_history integer;
  snapshot_change jsonb;
  snapshot_value jsonb;
  quote_draft jsonb;
  customer jsonb;
begin
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) > 15000 then
    raise exception 'Invalid workspace changes' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  select revision into current_revision from catalogue_private.relational_heads where owner_id = owner and active;
  if not found then
    select revision, document into current_revision, prior_document from public.catalogue_workspaces where owner_id = owner;
    if expected_revision is distinct from current_revision then return null; end if;
    if prior_document is null and not catalogue_private.has_workspace_shape(initial_document) then
      raise exception 'Initial workspace required' using errcode = '23514';
    end if;
    prior_document := coalesce(prior_document, initial_document);
    insert into catalogue_private.relational_heads (owner_id, revision, source_revision)
      values (owner, next_revision, current_revision)
      on conflict (owner_id) do update set revision = excluded.revision, source_revision = excluded.source_revision,
        active = true, activated_at = statement_timestamp();
    update catalogue_private.relational_records set archived_at = statement_timestamp(), revision = next_revision
      where owner_id = owner and archived_at is null;
    insert into catalogue_private.relational_records (owner_id, kind, id, parent_id, position, value)
      select owner, r.kind, r.id, r.parent_id, r.ordinal, r.value from catalogue_private.workspace_rows(prior_document) r
      on conflict (owner_id, kind, id) do update set parent_id = excluded.parent_id, position = excluded.position,
        value = excluded.value, revision = excluded.revision, archived_at = null, archive_batch = null;
    if catalogue_private.reconstruct_workspace(owner) is distinct from prior_document then
      raise exception 'Workspace record reconciliation failed' using errcode = '23514';
    end if;
  elsif expected_revision is distinct from current_revision then
    return null;
  end if;

  -- Confirmation consumes exactly its saved draft and cannot be part of a
  -- product or customer update. Worker validation also recalculates its totals.
  select item into snapshot_change from jsonb_array_elements(changes) item where item ->> 'kind' = 'snapshot';
  if snapshot_change is not null then
    snapshot_value := snapshot_change -> 'value';
    select value into quote_draft from catalogue_private.relational_records
      where owner_id = owner and kind = 'draft' and id = snapshot_change ->> 'id' and archived_at is null;
    select value into customer from catalogue_private.relational_records
      where owner_id = owner and kind = 'customer' and id = quote_draft ->> 'customerId' and archived_at is null;
    if (snapshot_value ->> 'customerId' = quote_draft ->> 'customerId' and customer -> 'consent' = 'true'::jsonb
        and snapshot_value -> 'customerPhone' = customer -> 'phone' and snapshot_value -> 'customerName' = customer -> 'name') is not true
      or (select count(*) from jsonb_array_elements(changes) item where item ->> 'kind' = 'snapshot') <> 1
      or (select count(*) from jsonb_array_elements(changes) item where item ->> 'kind' = 'draft'
        and item ->> 'id' = snapshot_change ->> 'id' and item -> 'remove' = 'true'::jsonb) <> 1
      or (snapshot_change ->> 'position')::integer is distinct from (select count(*) from catalogue_private.relational_records
        where owner_id = owner and kind = 'snapshot' and archived_at is null)
      or exists (select 1 from jsonb_array_elements(changes) item where item ->> 'kind' not in ('draft', 'snapshot', 'settings'))
    then raise exception 'Quote confirmation requires the saved consenting customer and draft' using errcode = '23514'; end if;
  end if;

  for change in select value from jsonb_array_elements(changes) loop
    record_kind := change ->> 'kind';
    record_id := change ->> 'id';
    incoming_value := change -> 'value';
    select * into prior from catalogue_private.relational_records
      where owner_id = owner and kind = record_kind and id = record_id;
    if prior.revision is distinct from (change ->> 'expected')::uuid and change ? 'expected' then
      raise exception 'Record revision mismatch' using errcode = '40001';
    end if;
    if record_kind = 'snapshot' and prior.revision is not null then
      raise exception 'Quote snapshots are immutable' using errcode = '23514';
    end if;
    if record_kind = 'settings' and (snapshot_change is not null and (incoming_value -> 'settings'
        is distinct from prior.value -> 'settings' or incoming_value -> 'hasSnapshots' is distinct from 'true'::jsonb)
      or incoming_value -> 'hasSnapshots' is distinct from 'true'::jsonb and exists (
        select 1 from catalogue_private.relational_records where owner_id = owner and kind = 'snapshot')) then
      raise exception 'Quote confirmation must preserve catalogue data' using errcode = '23514';
    end if;
    if snapshot_change is not null and record_kind = 'draft' and record_id <> snapshot_change ->> 'id'
      and incoming_value is distinct from prior.value then
      raise exception 'Quote confirmation must preserve other drafts' using errcode = '23514';
    end if;
    next_record_revision := gen_random_uuid();
    if change -> 'remove' = 'true'::jsonb then
      if prior.revision is null or prior.archived_at is not null or record_kind in ('settings', 'snapshot') then
        raise exception 'Cannot archive record' using errcode = '23514';
      end if;
      update catalogue_private.relational_records set archived_at = statement_timestamp(), revision = next_record_revision,
        archive_batch = next_revision
        where owner_id = owner and kind = record_kind and id = record_id;
      if record_kind = 'variant' then
        update catalogue_private.relational_records set revision = next_revision
          where owner_id = owner and kind = 'family' and id = prior.parent_id and archived_at is null;
      end if;
      continue;
    end if;

    if record_kind = 'variant' then
      if prior.revision is not null and prior.parent_id is distinct from change ->> 'parent' then
        raise exception 'A variant must stay with its original product' using errcode = '23514';
      end if;
      before_history := coalesce(prior.value -> 'history', '[]'::jsonb);
      if jsonb_typeof(incoming_value -> 'history') is distinct from 'array' or exists (
        select 1 from jsonb_array_elements(before_history) with ordinality as h(value, n)
        where h.value is distinct from incoming_value -> 'history' -> (h.n - 1)::integer
      ) then
        raise exception 'Rate history is append-only' using errcode = '23514';
      end if;
      appended_history := jsonb_array_length(incoming_value -> 'history') - jsonb_array_length(before_history);
      if prior.revision is not null and (case
        when prior.value ->> 'rate' is not distinct from incoming_value ->> 'rate' then appended_history <> 0
        else appended_history not between 1 and 2 or
          incoming_value -> 'history' -> -1 ->> 'rate' is distinct from incoming_value ->> 'rate' or
          appended_history = 2 and incoming_value -> 'history' -> -2 ->> 'rate' is distinct from prior.value ->> 'rate'
        end) then
        raise exception 'Rate history must match the recorded selling change' using errcode = '23514';
      end if;
    end if;
    insert into catalogue_private.relational_records (owner_id, kind, id, parent_id, position, value, revision)
      values (owner, record_kind, record_id, change ->> 'parent', (change ->> 'position')::integer,
        incoming_value, next_record_revision)
      on conflict (owner_id, kind, id) do update set position = excluded.position, value = excluded.value,
        revision = excluded.revision, archived_at = null, archive_batch = null;
    if record_kind = 'variant' and (prior.value ->> 'purchase' is distinct from incoming_value ->> 'purchase'
        or prior.value ->> 'rate' is distinct from incoming_value ->> 'rate') then
      insert into catalogue_private.relational_rate_audit
        (owner_id, variant_id, revision, prior_revision, before_purchase, after_purchase, before_rate, after_rate)
      values (owner, record_id, next_record_revision, prior.revision, prior.value ->> 'purchase',
        incoming_value ->> 'purchase', prior.value ->> 'rate', incoming_value ->> 'rate');
    end if;
    if record_kind = 'variant' then
      -- A product revision covers changes to any of its variants as well.
      update catalogue_private.relational_records set revision = next_revision
        where owner_id = owner and kind = 'family' and id = change ->> 'parent' and archived_at is null;
    end if;
  end loop;
  update catalogue_private.relational_heads set revision = next_revision where owner_id = owner;
  return next_revision;
end;
$$;

create function catalogue_private.page_workspace_records(record_kind text, after_id text, page_size integer, archived boolean,
  parent_filter text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(false);
  result jsonb;
begin
  if record_kind is null or record_kind not in ('family', 'variant', 'customer', 'draft', 'snapshot', 'extraction') or
    (after_id is not null and after_id !~ '^[A-Za-z0-9-]{1,64}$') or
    (parent_filter is not null and (record_kind <> 'variant' or parent_filter !~ '^[A-Za-z0-9-]{1,64}$')) or
    page_size is null or page_size not between 1 and 100 or archived is null then
    raise exception 'Invalid record page' using errcode = '22023';
  end if;
  with page as (
    select id, parent_id as parent, revision, position, value, archive_batch as "archiveBatch"
    from catalogue_private.relational_records
    where owner_id = owner and kind = record_kind and (archived_at is not null) = archived
      and exists (select 1 from catalogue_private.relational_heads where owner_id = owner and active)
      and (parent_filter is null or parent_id = parent_filter)
      and (after_id is null or id > after_id)
    order by id limit (page_size + 1)
  ), shown as (select * from page order by id limit page_size)
  select jsonb_build_object('items', coalesce((select jsonb_agg(to_jsonb(shown) order by id) from shown), '[]'::jsonb),
    'nextCursor', case when (select count(*) from page) > page_size then (select max(id) from shown) end,
    'revision', (select revision from catalogue_private.relational_heads where owner_id = owner and active)) into result;
  return result;
end;
$$;

-- A rate-only command can validate its edited variants without decoding the
-- rest of the catalogue. The read receipt and write use the same root CAS.
create function catalogue_private.rate_command_basis(variant_ids text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(false);
  current_revision uuid;
  records jsonb;
begin
  if coalesce(cardinality(variant_ids), 0) not between 1 and 1000 or exists (
    select 1 from unnest(variant_ids) id where id is null or id !~ '^[A-Za-z0-9-]{1,64}$'
  ) then raise exception 'Invalid rate command' using errcode = '22023'; end if;
  select revision into current_revision from catalogue_private.relational_heads where owner_id = owner and active;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'parent',parent_id,'revision',revision,
    'position',position,'value',value)), '[]'::jsonb) into records
    from catalogue_private.relational_records where owner_id = owner and kind = 'variant'
      and archived_at is null and id = any(variant_ids);
  return jsonb_build_object('revision', current_revision, 'items', records);
end;
$$;

-- Keep private definer functions owned by the narrow, RLS-subject writer.
grant create on schema catalogue_private to catalogue_workspace_writer;
alter function catalogue_private.read_record_workspace() owner to catalogue_workspace_writer;
alter function catalogue_private.write_record_workspace(uuid, jsonb, jsonb) owner to catalogue_workspace_writer;
alter function catalogue_private.page_workspace_records(text, text, integer, boolean, text) owner to catalogue_workspace_writer;
alter function catalogue_private.rate_command_basis(text[]) owner to catalogue_workspace_writer;
revoke create on schema catalogue_private from catalogue_workspace_writer;
revoke all on function catalogue_private.read_record_workspace(),
  catalogue_private.write_record_workspace(uuid, jsonb, jsonb),
  catalogue_private.page_workspace_records(text, text, integer, boolean, text),
  catalogue_private.rate_command_basis(text[]) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.read_record_workspace(),
  catalogue_private.write_record_workspace(uuid, jsonb, jsonb),
  catalogue_private.page_workspace_records(text, text, integer, boolean, text),
  catalogue_private.rate_command_basis(text[]) to authenticated;

create function public.read_catalogue_records_document()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select catalogue_private.read_record_workspace();
$$;
create function public.write_catalogue_records(expected_revision uuid, initial_document jsonb, changes jsonb)
returns uuid language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.write_record_workspace(expected_revision, initial_document, changes);
$$;
create function public.page_catalogue_records(record_kind text, after_id text, page_size integer, archived boolean,
  parent_filter text default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select catalogue_private.page_workspace_records(record_kind, after_id, page_size, archived, parent_filter);
$$;
create function public.read_catalogue_rate_basis(variant_ids text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select catalogue_private.rate_command_basis(variant_ids);
$$;
revoke all on function public.read_catalogue_records_document(), public.write_catalogue_records(uuid, jsonb, jsonb),
  public.page_catalogue_records(text, text, integer, boolean, text), public.read_catalogue_rate_basis(text[])
  from public, anon, authenticated, service_role;
grant execute on function public.read_catalogue_records_document(), public.write_catalogue_records(uuid, jsonb, jsonb),
  public.page_catalogue_records(text, text, integer, boolean, text), public.read_catalogue_rate_basis(text[]) to authenticated;

-- Frozen legacy rows remain available to the rollback operator only. A legacy
-- client cannot read a stale document and mistake it for its working catalogue.
create function catalogue_private.owner_uses_record_store()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from catalogue_private.relational_heads
    where owner_id = catalogue_private.active_session_owner() and active);
$$;
grant create on schema catalogue_private to catalogue_workspace_writer;
alter function catalogue_private.owner_uses_record_store() owner to catalogue_workspace_writer;
revoke create on schema catalogue_private from catalogue_workspace_writer;
revoke all on function catalogue_private.owner_uses_record_store() from public, anon, authenticated, service_role;
grant execute on function catalogue_private.owner_uses_record_store() to authenticated;
alter policy catalogue_workspaces_owner_read on public.catalogue_workspaces using (
  owner_id = (select auth.uid()) and (select catalogue_private.has_provisioned_profile())
  and not (select catalogue_private.owner_uses_record_store()));

-- The only exception to normal legacy quote history transitions is restoring an
-- exact, private checkpoint made by the database operator. The app writer has
-- no grant on that table, and this invoker helper fails closed for that role.
create function catalogue_private.is_record_recovery(owner uuid, restored_revision uuid, restored_document jsonb)
returns boolean language plpgsql stable security invoker set search_path = '' as $$
begin
  if not has_table_privilege(current_user, 'catalogue_private.relational_recovery', 'SELECT') then return false; end if;
  if nullif(current_setting('catalogue_private.restore_revision', true), '') is distinct from restored_revision::text
    then return false; end if;
  return exists (select 1 from catalogue_private.relational_recovery
    where owner_id = owner and legacy_revision = restored_revision and document = restored_document);
end;
$$;
revoke all on function catalogue_private.is_record_recovery(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.is_record_recovery(uuid, uuid, jsonb) to catalogue_workspace_writer;

drop trigger catalogue_workspace_history on public.catalogue_workspaces;
create trigger catalogue_workspace_history before insert or update on public.catalogue_workspaces
  for each row when (not catalogue_private.is_record_recovery(new.owner_id, new.revision, new.document))
  execute function catalogue_private.guard_workspace_history();
drop trigger catalogue_quote_catalogue on public.catalogue_workspaces;
create trigger catalogue_quote_catalogue before update on public.catalogue_workspaces
  for each row when (not catalogue_private.is_record_recovery(new.owner_id, new.revision, new.document))
  execute function catalogue_private.guard_quote_catalogue();

create function catalogue_private.rollback_record_workspace(owner uuid, expected_revision uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  restored jsonb;
  legacy uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  if not exists (select 1 from catalogue_private.relational_heads
    where owner_id = owner and active and revision = expected_revision) then return null; end if;
  restored := catalogue_private.reconstruct_workspace(owner);
  if not catalogue_private.has_workspace_shape(restored) then
    raise exception 'Cannot reconstruct workspace for rollback' using errcode = '23514';
  end if;
  insert into catalogue_private.relational_recovery(owner_id, revision, legacy_revision, document)
    values (owner, expected_revision, legacy, restored);
  perform set_config('catalogue_private.restore_revision', legacy::text, true);
  insert into public.catalogue_workspaces(owner_id, revision, document) values (owner, legacy, restored)
    on conflict (owner_id) do update set revision = excluded.revision, document = excluded.document;
  perform set_config('catalogue_private.restore_revision', '', true);
  if not exists (select 1 from public.catalogue_workspaces
    where owner_id = owner and revision = legacy and document = restored) then
    raise exception 'Rollback reconciliation failed' using errcode = '23514';
  end if;
  update catalogue_private.relational_heads set active = false where owner_id = owner;
  return legacy;
end;
$$;
revoke all on function catalogue_private.rollback_record_workspace(uuid, uuid) from public, anon, authenticated, service_role;
