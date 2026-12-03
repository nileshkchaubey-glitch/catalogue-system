-- Private, transactionally coupled audit and reversal. Existing roles, CAS,
-- archive and quote guards continue to govern all catalogue writes.
-- Deliberate revision/identity conflicts use PT409 rather than 40001:
-- PostgREST 14 can retry serialization failures indefinitely.
create table catalogue_private.ai_exchange_batches (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  id uuid not null,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  base_revision uuid not null,
  applied_revision uuid not null,
  applied_at timestamptz not null default statement_timestamp(),
  review jsonb not null check (jsonb_typeof(review) = 'array'),
  inverse jsonb not null check (jsonb_typeof(inverse) = 'array'),
  reversed_revision uuid,
  reversed_at timestamptz,
  primary key (owner_id, id),
  check ((reversed_at is null) = (reversed_revision is null))
);
create index ai_exchange_history on catalogue_private.ai_exchange_batches (owner_id, applied_at desc, id);

alter table catalogue_private.ai_exchange_batches enable row level security;
revoke all on catalogue_private.ai_exchange_batches from public, anon, authenticated, service_role;
grant select, insert, update (reversed_revision, reversed_at) on catalogue_private.ai_exchange_batches to catalogue_workspace_writer;
create policy ai_exchange_writer on catalogue_private.ai_exchange_batches for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));

create function catalogue_private.manage_ai_exchange(command text, args jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(true);
  batch_id uuid;
  expected uuid;
  current_revision uuid;
  next_revision uuid;
  batch catalogue_private.ai_exchange_batches%rowtype;
  changes jsonb;
  inverse_changes jsonb;
begin
  if command = 'history' then
    return coalesce((
      select jsonb_agg(jsonb_build_object('id', history.id, 'appliedAt', history.applied_at,
        'revision', history.applied_revision, 'reversedAt', history.reversed_at, 'count', jsonb_array_length(history.review))
        order by history.applied_at desc, history.id)
      from (select id, applied_at, applied_revision, reversed_at, review
        from catalogue_private.ai_exchange_batches
        where owner_id = owner order by applied_at desc, id limit 30) history
    ), '[]'::jsonb);
  end if;
  if command = 'inspect' then
    return (select review from catalogue_private.ai_exchange_batches
      where owner_id = owner and id = (args ->> 'id')::uuid);
  end if;
  if command is null or command not in ('apply', 'replay', 'reverse') then
    raise exception 'Invalid proposal command' using errcode = '23514';
  end if;

  batch_id := (args ->> 'id')::uuid;
  expected := (args ->> 'revision')::uuid;
  if batch_id is null or expected is null then
    raise exception 'Invalid proposal identity' using errcode = '23514';
  end if;
  if command in ('apply', 'replay') and
      not coalesce((args ->> 'digest') ~ '^[0-9a-f]{64}$' and jsonb_typeof(args -> 'digest') = 'string', false) then
    raise exception 'Invalid proposal digest' using errcode = '23514';
  end if;
  if command = 'replay' then
    -- Receipt lookups need only the committed audit row, independent of the current head.
    if args is distinct from jsonb_build_object('id', batch_id, 'revision', expected, 'digest', args ->> 'digest') then
      raise exception 'Invalid receipt lookup' using errcode = '23514';
    end if;
  else
    perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
  end if;
  select * into batch from catalogue_private.ai_exchange_batches where owner_id = owner and id = batch_id;
  if command <> 'reverse' and found then
    if batch.digest is distinct from args ->> 'digest' or batch.base_revision is distinct from expected then
      raise exception 'Proposal identity already used' using errcode = 'PT409';
    end if;
    return jsonb_build_object('id', batch.id, 'revision', coalesce(batch.reversed_revision, batch.applied_revision),
      'replayed', true, 'reversed', batch.reversed_at is not null);
  end if;
  if command = 'replay' then return null; end if;

  if command = 'reverse' then
    if batch.id is null or batch.applied_revision is distinct from expected then
      raise exception 'Proposal can only be reversed at its applied revision' using errcode = 'PT409';
    end if;
    if batch.reversed_at is not null then
      return jsonb_build_object('id', batch.id, 'revision', batch.reversed_revision, 'reversed', true);
    end if;
  end if;

  select revision into current_revision from catalogue_private.relational_heads
    where owner_id = owner and active;
  if current_revision is null or expected is distinct from current_revision then
    raise exception 'Workspace revision mismatch' using errcode = 'PT409';
  end if;

  if command = 'reverse' then
    next_revision := case when jsonb_array_length(batch.inverse) = 0 then current_revision
      else catalogue_private.write_record_workspace(current_revision, null, batch.inverse) end;
    if next_revision is null then raise exception 'Workspace revision mismatch' using errcode = 'PT409'; end if;
    update catalogue_private.ai_exchange_batches set reversed_revision = next_revision, reversed_at = statement_timestamp()
      where owner_id = owner and id = batch_id;
    return jsonb_build_object('id', batch_id, 'revision', next_revision, 'reversed', true);
  end if;

  changes := args -> 'changes';
  inverse_changes := args -> 'inverse';
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_typeof(inverse_changes) is distinct from 'array'
      or jsonb_typeof(args -> 'review') is distinct from 'array' then
    raise exception 'Invalid proposal contents' using errcode = '23514';
  end if;
  if jsonb_array_length(changes) > 1000 or jsonb_array_length(inverse_changes) > 1000
      or jsonb_array_length(args -> 'review') not between 1 and 400
      or exists (select 1 from jsonb_array_elements(changes) as change
        where change ->> 'kind' not in ('settings', 'family', 'variant') or change -> 'remove' = 'true'::jsonb)
      or exists (select 1 from jsonb_array_elements(inverse_changes) as undo
        where undo ->> 'kind' not in ('settings', 'family', 'variant'))
      or exists (select 1 from jsonb_array_elements(inverse_changes) as undo
        join catalogue_private.relational_records as existing on existing.owner_id = owner
          and existing.kind in ('family', 'variant') and existing.id = undo ->> 'id'
        where undo -> 'remove' = 'true'::jsonb) then
    raise exception 'Invalid proposal record scope or an ID is already in use' using errcode = '23514';
  end if;
  -- Also advance the head for flag/map-only batches so every batch has an
  -- exclusive applied revision and can be reversed in a predictable order.
  next_revision := catalogue_private.write_record_workspace(current_revision, null, changes);
  if next_revision is null then raise exception 'Workspace revision mismatch' using errcode = 'PT409'; end if;
  insert into catalogue_private.ai_exchange_batches
    (owner_id, id, digest, base_revision, applied_revision, review, inverse)
    values (owner, batch_id, args ->> 'digest', expected, next_revision, args -> 'review', inverse_changes);
  return jsonb_build_object('id', batch_id, 'revision', next_revision, 'replayed', false, 'reversed', false);
end;
$$;

grant create on schema catalogue_private to catalogue_workspace_writer;
alter function catalogue_private.manage_ai_exchange(text, jsonb) owner to catalogue_workspace_writer;
revoke create on schema catalogue_private from catalogue_workspace_writer;
revoke all on function catalogue_private.manage_ai_exchange(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.manage_ai_exchange(text, jsonb) to authenticated;

create function public.manage_catalogue_ai_exchange(command text, args jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.manage_ai_exchange(command, args);
$$;
revoke all on function public.manage_catalogue_ai_exchange(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manage_catalogue_ai_exchange(text, jsonb) to authenticated;
