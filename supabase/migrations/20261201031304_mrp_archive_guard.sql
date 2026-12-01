-- Additive release guard: keep MRP history independent of selling-rate history.
-- No change to the existing JWT, RLS, write capability or record RPC.
create function catalogue_private.valid_mrp_amount(amount jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  price text;
begin
  if jsonb_typeof(amount) is distinct from 'string' then return false; end if;
  price := amount #>> '{}';
  if price = '' then return true; end if;
  if price !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' then return false; end if;
  return price::numeric > 0;
end;
$$;

create function catalogue_private.valid_mrp_record(record_value jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  event jsonb;
  stamp text;
  previous_price jsonb := '""'::jsonb;
begin
  if not (record_value ? 'mrp' or record_value ? 'mrpHistory') then return true; end if;
  if not catalogue_private.valid_mrp_amount(record_value -> 'mrp')
      or jsonb_typeof(record_value -> 'mrpHistory') is distinct from 'array' then return false; end if;
  if jsonb_array_length(record_value -> 'mrpHistory') = 0 then return false; end if;
  for event in select value from jsonb_array_elements(record_value -> 'mrpHistory') loop
    if jsonb_typeof(event) is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(event)) <> 2
        or not catalogue_private.valid_mrp_amount(event -> 'mrp')
        or jsonb_typeof(event -> 'at') is distinct from 'string'
        or event -> 'mrp' = previous_price then return false; end if;
    stamp := event ->> 'at';
    if stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' then return false; end if;
    begin
      if to_char(stamp::timestamp, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') <> stamp then return false; end if;
    exception when invalid_datetime_format or datetime_field_overflow then return false;
    end;
    previous_price := event -> 'mrp';
  end loop;
  return previous_price = record_value -> 'mrp';
end;
$$;

revoke all on function catalogue_private.valid_mrp_amount(jsonb), catalogue_private.valid_mrp_record(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function catalogue_private.valid_mrp_amount(jsonb), catalogue_private.valid_mrp_record(jsonb)
  to catalogue_workspace_writer;

-- Validate existing active and archived rows; never silently discard historical values.
alter table catalogue_private.relational_records add constraint relational_variant_mrp_shape
  check (kind <> 'variant' or catalogue_private.valid_mrp_record(value));

create table catalogue_private.relational_mrp_audit (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  variant_id text not null,
  revision uuid not null,
  prior_revision uuid,
  before_mrp text,
  after_mrp text not null,
  history_event jsonb not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, variant_id, revision)
);
alter table catalogue_private.relational_mrp_audit enable row level security;
revoke all on catalogue_private.relational_mrp_audit from public, anon, authenticated, service_role;
grant insert on catalogue_private.relational_mrp_audit to catalogue_workspace_writer;
create policy relational_mrp_audit_writer on catalogue_private.relational_mrp_audit
  for insert to catalogue_workspace_writer
  with check (owner_id = (select catalogue_private.active_session_owner()));

-- AFTER is intentional: INSERT ... ON CONFLICT must not audit an attempted
-- insert before PostgreSQL chooses the actual UPDATE path.
create function catalogue_private.guard_mrp_and_archive()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  before_history jsonb := '[]'::jsonb;
  after_history jsonb;
  prior_revision uuid;
  before_mrp text;
  after_mrp text;
  restored_value jsonb;
begin
  if tg_op = 'UPDATE' then
    if old.archived_at is not null and old.archive_batch is not null and old.kind in ('family','variant') then
      restored_value := old.value;
      if old.kind = 'variant' and new.archived_at is null and coalesce(old.value ->> 'brand','') <> '' then
        restored_value := old.value || '{"ready":false}'::jsonb;
      end if;
      if new.value is distinct from restored_value or new.parent_id is distinct from old.parent_id then
        raise exception 'Restore original archived product data; branded variants must be Draft' using errcode = '23514';
      end if;
    end if;
  end if;
  if new.kind <> 'variant' then return new; end if;
  if not catalogue_private.valid_mrp_record(new.value) then
    raise exception 'Invalid MRP history' using errcode = '23514';
  end if;
  after_history := coalesce(new.value -> 'mrpHistory','[]'::jsonb);
  after_mrp := new.value ->> 'mrp';
  if tg_op = 'UPDATE' then
    before_history := coalesce(old.value -> 'mrpHistory','[]'::jsonb);
    before_mrp := old.value ->> 'mrp';
    prior_revision := old.revision;
    if exists (select 1 from jsonb_array_elements(before_history) with ordinality h(value,n)
        where h.value is distinct from after_history -> (h.n - 1)::integer) then
      raise exception 'MRP history is append-only' using errcode = '23514';
    end if;
    if coalesce(before_mrp,'') = coalesce(after_mrp,'') then
      if before_mrp is distinct from after_mrp or before_history is distinct from after_history then
        raise exception 'Unchanged MRP must preserve its exact history' using errcode = '23514';
      end if;
      return new;
    end if;
    if jsonb_array_length(after_history) <> jsonb_array_length(before_history) + 1 then
      raise exception 'MRP change requires exactly one history event' using errcode = '23514';
    end if;
  elsif after_mrp is null then
    return new;
  end if;
  -- Initial imported MRP history is retained in the record. This ledger
  -- starts at the actual insertion/change, not a fabricated historical date.
  insert into catalogue_private.relational_mrp_audit
    (owner_id,variant_id,revision,prior_revision,before_mrp,after_mrp,history_event)
  values (new.owner_id,new.id,new.revision,prior_revision,before_mrp,after_mrp,after_history -> -1);
  return new;
end;
$$;
revoke all on function catalogue_private.guard_mrp_and_archive() from public, anon, authenticated, service_role;
grant execute on function catalogue_private.guard_mrp_and_archive() to catalogue_workspace_writer;
create trigger relational_mrp_archive_guard after insert or update of value, archived_at
  on catalogue_private.relational_records for each row execute function catalogue_private.guard_mrp_and_archive();

-- The v0.1.0 Worker cannot faithfully write the advanced record format.
-- Refuse legacy-store deactivation if any advanced fields remain, including
-- archives, saved entry recovery or confirmed quotations. The exception rolls
-- back the entire existing rollback RPC, including its recovery insert.
create function catalogue_private.guard_advanced_legacy_rollback()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.active and not new.active and exists (
    select 1 from catalogue_private.relational_records r where r.owner_id = old.owner_id
      and (jsonb_path_exists(r.value,'$.**.brand') or jsonb_path_exists(r.value,'$.**.brandImages')
        or jsonb_path_exists(r.value,'$.**.mrp') or jsonb_path_exists(r.value,'$.**.mrpHistory'))
  ) then
    raise exception 'Advanced catalogue data requires a compatible record-store recovery; legacy rollback blocked' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function catalogue_private.guard_advanced_legacy_rollback() from public, anon, authenticated, service_role;
grant execute on function catalogue_private.guard_advanced_legacy_rollback() to catalogue_workspace_writer;
create trigger relational_advanced_legacy_rollback before update of active
  on catalogue_private.relational_heads for each row execute function catalogue_private.guard_advanced_legacy_rollback();
