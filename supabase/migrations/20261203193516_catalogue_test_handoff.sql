-- One short-lived TEST capability per owner. The sample payload is fixed in
-- the application. Neither recipient values nor catalogue snapshots live here.
create table catalogue_private.test_catalogue_links (
  owner_id uuid primary key references catalogue_private.relational_heads(owner_id) on delete restrict,
  id uuid not null unique,
  customer_id text not null check (customer_id ~ '^[A-Za-z0-9-]{1,64}$'),
  customer_revision uuid not null,
  workspace_revision uuid not null,
  dialing text not null check (dialing = 'india-local' or dialing ~ '^[1-9][0-9]{0,2}$'),
  activated_at timestamptz not null,
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  prepared_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > prepared_at and expires_at <= prepared_at + interval '15 minutes')
);

create role catalogue_test_link_reader nologin noinherit nobypassrls;
do $$
begin
  execute format('grant catalogue_test_link_reader to %I with inherit false, set true', current_user);
end;
$$;
alter table catalogue_private.test_catalogue_links enable row level security;
revoke all on catalogue_private.test_catalogue_links from public, anon, authenticated, service_role;
grant usage on schema catalogue_private to catalogue_test_link_reader;
grant select on catalogue_private.test_catalogue_links to catalogue_test_link_reader;
grant select, insert, update on catalogue_private.test_catalogue_links to catalogue_workspace_writer;
create policy test_catalogue_link_writer on catalogue_private.test_catalogue_links
  for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));
create policy test_catalogue_link_reader on catalogue_private.test_catalogue_links
  for select to catalogue_test_link_reader using (revoked_at is null and expires_at > statement_timestamp());

-- The guest lookup can compare revisions, but its function owner has no
-- privileges on customer values, contact numbers or any catalogue content.
grant select (owner_id, activated_at, active) on catalogue_private.relational_heads to catalogue_test_link_reader;
grant select (owner_id, kind, id, revision, archived_at) on catalogue_private.relational_records to catalogue_test_link_reader;
create policy test_catalogue_link_head on catalogue_private.relational_heads
  for select to catalogue_test_link_reader using (active);
create policy test_catalogue_link_contact_revision on catalogue_private.relational_records
  for select to catalogue_test_link_reader using (kind = 'customer' and archived_at is null);

create view catalogue_private.active_test_catalogue_links with (security_invoker = true) as
  select l.* from catalogue_private.test_catalogue_links l
  join catalogue_private.relational_heads h on h.owner_id = l.owner_id and h.active and h.activated_at = l.activated_at
  join catalogue_private.relational_records r on r.owner_id = l.owner_id and r.kind = 'customer' and r.id = l.customer_id
    and r.revision = l.customer_revision and r.archived_at is null
  where l.revoked_at is null and l.expires_at > clock_timestamp();
revoke all on catalogue_private.active_test_catalogue_links from public, anon, authenticated, service_role;
grant select on catalogue_private.active_test_catalogue_links to catalogue_test_link_reader, catalogue_workspace_writer;

create function catalogue_private.test_catalogue_destination(saved_phone text, dialing text)
returns text language sql immutable strict set search_path = '' as $$
  select case
    when dialing = 'india-local' and saved_phone ~ '^[6-9][0-9]{9}$' then '91' || saved_phone
    when dialing ~ '^[1-9][0-9]{0,2}$' and saved_phone ~ '^[0-9]{8,15}$'
      and starts_with(saved_phone, dialing) and length(saved_phone) >= length(dialing) + 4 then saved_phone
  end;
$$;
revoke all on function catalogue_private.test_catalogue_destination(text, text) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.test_catalogue_destination(text, text) to catalogue_workspace_writer;

create function catalogue_private.manage_test_catalogue_link(
  command text, contact_id text, reviewed_revision uuid, link_id uuid, link_digest text, confirmed boolean,
  reviewed_dialing text, reviewed_destination text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(command is distinct from 'status');
  link catalogue_private.test_catalogue_links%rowtype;
  activation timestamptz;
  contact_revision uuid;
  current_phone text;
  now_at timestamptz;
begin
  if command = 'status' then
    select * into link from catalogue_private.active_test_catalogue_links where owner_id = owner;
  else
    -- Serialize against workspace writes as well as competing TEST requests.
    perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
    if command = 'revoke' then
      update catalogue_private.test_catalogue_links set revoked_at = coalesce(revoked_at, clock_timestamp())
        where owner_id = owner and id = link_id returning * into link;
    elsif command = 'handoff' then
      select l.* into link from catalogue_private.active_test_catalogue_links l
      join catalogue_private.relational_heads h on h.owner_id = l.owner_id and h.revision = reviewed_revision
      join catalogue_private.relational_records r on r.owner_id = l.owner_id and r.kind = 'customer' and r.id = l.customer_id
      where l.owner_id = owner and l.id = link_id and l.token_digest = link_digest
        and l.workspace_revision = reviewed_revision and l.dialing = reviewed_dialing
        and r.value -> 'consent' = 'true'::jsonb and (not (r.value ? 'archive') or (r.value -> 'archive') ? 'restoredAt')
        and catalogue_private.test_catalogue_destination(r.value ->> 'phone', l.dialing) = reviewed_destination;
    elsif command = 'prepare' then
      if confirmed is distinct from true or contact_id is null or contact_id !~ '^[A-Za-z0-9-]{1,64}$'
        or link_digest is null or link_digest !~ '^[a-f0-9]{64}$' then
        raise exception 'Invalid TEST preparation' using errcode = '22023';
      end if;
      select activated_at into activation from catalogue_private.relational_heads
        where owner_id = owner and active and revision = reviewed_revision;
      if not found then raise exception 'Workspace changed' using errcode = 'PT409'; end if;
      select revision, value ->> 'phone' into contact_revision, current_phone from catalogue_private.relational_records
        where owner_id = owner and kind = 'customer' and id = contact_id and archived_at is null
          and value -> 'consent' = 'true'::jsonb and (not (value ? 'archive') or (value -> 'archive') ? 'restoredAt')
          and value ->> 'phone' ~ '^[0-9]{8,15}$';
      if not found or reviewed_destination is null or
        catalogue_private.test_catalogue_destination(current_phone, reviewed_dialing) is distinct from reviewed_destination then
        raise exception 'TEST contact or destination unavailable' using errcode = 'PT422';
      end if;
      now_at := clock_timestamp();
      if exists (select 1 from catalogue_private.active_test_catalogue_links where owner_id = owner) then
        raise exception 'An active TEST link already exists' using errcode = 'PT409';
      end if;
      if exists (select 1 from catalogue_private.test_catalogue_links
        where owner_id = owner and prepared_at > now_at - interval '1 minute') then
        raise exception 'TEST link cooldown' using errcode = 'PT429';
      end if;
      insert into catalogue_private.test_catalogue_links as l
        (owner_id, id, customer_id, customer_revision, workspace_revision, dialing, activated_at, token_digest, prepared_at, expires_at)
        values (owner, gen_random_uuid(), contact_id, contact_revision, reviewed_revision, reviewed_dialing, activation,
          link_digest, now_at, now_at + interval '15 minutes')
        on conflict (owner_id) do update set id = excluded.id, customer_id = excluded.customer_id,
          customer_revision = excluded.customer_revision, workspace_revision = excluded.workspace_revision, dialing = excluded.dialing,
          activated_at = excluded.activated_at, token_digest = excluded.token_digest,
          prepared_at = excluded.prepared_at, expires_at = excluded.expires_at, revoked_at = null
        returning l.* into link;
    else
      raise exception 'Invalid TEST command' using errcode = '22023';
    end if;
  end if;
  if link.id is null then return null; end if;
  return jsonb_build_object('id', link.id, 'expiresAt', link.expires_at,
    'destination', case when command = 'handoff' then reviewed_destination end);
end;
$$;

create function catalogue_private.can_open_test_catalogue_link(bearer text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select case when bearer ~ '^[a-f0-9]{64}$' then exists (
    select 1 from catalogue_private.active_test_catalogue_links
    where token_digest = encode(sha256(convert_to(bearer, 'UTF8')), 'hex')
  ) else false end;
$$;

grant create on schema catalogue_private to catalogue_workspace_writer, catalogue_test_link_reader;
alter function catalogue_private.manage_test_catalogue_link(text, text, uuid, uuid, text, boolean, text, text) owner to catalogue_workspace_writer;
alter function catalogue_private.can_open_test_catalogue_link(text) owner to catalogue_test_link_reader;
revoke create on schema catalogue_private from catalogue_workspace_writer, catalogue_test_link_reader;

create function public.manage_catalogue_test_link(
  command text, contact_id text, reviewed_revision uuid, link_id uuid, link_digest text, confirmed boolean,
  reviewed_dialing text, reviewed_destination text
) returns jsonb language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.manage_test_catalogue_link(command, contact_id, reviewed_revision, link_id, link_digest, confirmed,
    reviewed_dialing, reviewed_destination);
$$;
create function public.can_open_catalogue_test_link(bearer text)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.can_open_test_catalogue_link(bearer);
$$;
revoke all on function catalogue_private.manage_test_catalogue_link(text, text, uuid, uuid, text, boolean, text, text),
  public.manage_catalogue_test_link(text, text, uuid, uuid, text, boolean, text, text),
  catalogue_private.can_open_test_catalogue_link(text), public.can_open_catalogue_test_link(text)
  from public, anon, authenticated, service_role;
grant execute on function catalogue_private.manage_test_catalogue_link(text, text, uuid, uuid, text, boolean, text, text),
  public.manage_catalogue_test_link(text, text, uuid, uuid, text, boolean, text, text) to authenticated;
grant execute on function catalogue_private.can_open_test_catalogue_link(text), public.can_open_catalogue_test_link(text)
  to anon, authenticated;
