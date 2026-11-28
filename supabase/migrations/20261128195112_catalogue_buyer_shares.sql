create table catalogue_private.buyer_shares (
  owner_id uuid not null references catalogue_private.relational_heads(owner_id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  activated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 300000),
  customer_id text,
  recipient_digest text,
  prepared_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  sent_at timestamptz,
  opened_at timestamptz,
  revoked_at timestamptz,
  primary key (owner_id, id),
  check ((customer_id is null and recipient_digest is null) or
    (customer_id ~ '^[A-Za-z0-9-]{1,64}$' and recipient_digest ~ '^[a-f0-9]{64}$'))
);
create index buyer_share_owner_order on catalogue_private.buyer_shares(owner_id, prepared_at desc, id);
alter table catalogue_private.buyer_shares enable row level security;
revoke all on catalogue_private.buyer_shares from public, anon, authenticated, service_role;
grant select, insert, update (sent_at, revoked_at) on catalogue_private.buyer_shares to catalogue_workspace_writer;
create policy buyer_shares_writer on catalogue_private.buyer_shares for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));

create function catalogue_private.manage_buyer_shares(command text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(command <> 'list');
  head catalogue_private.relational_heads%rowtype;
  days integer;
  share_id uuid;
  share_row catalogue_private.buyer_shares%rowtype;
  listing jsonb;
begin
  if command = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.payload -> 'title',
      'preparedAt', s.prepared_at, 'expiresAt', s.expires_at, 'sentAt', s.sent_at,
      'openedAt', s.opened_at, 'revokedAt', s.revoked_at)
      order by s.prepared_at desc, s.id), '[]'::jsonb) into listing
    from (select * from catalogue_private.buyer_shares where owner_id = owner
      order by prepared_at desc, id limit 100) s;
    return listing;
  end if;
  if command = 'prepare' then
    perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
    select * into head from catalogue_private.relational_heads where owner_id = owner and active;
    if not found or head.revision is distinct from (args ->> 'revision')::uuid then
      raise exception 'Catalogue revision changed' using errcode = '40001';
    end if;
    days := (args ->> 'days')::integer;
    if days is null or days not in (1, 3, 7, 30) then
      raise exception 'Invalid link expiry' using errcode = '22023';
    end if;
    insert into catalogue_private.buyer_shares(owner_id, token_digest, activated_at, payload, customer_id,
      recipient_digest, expires_at)
      values (owner, args ->> 'digest', head.activated_at, args -> 'payload', args ->> 'customerId',
        args ->> 'recipientDigest', clock_timestamp() + make_interval(days => days))
      returning * into share_row;
  elsif command in ('sent', 'revoke') then
    share_id := (args ->> 'id')::uuid;
    update catalogue_private.buyer_shares
      set sent_at = case when command = 'sent' then coalesce(sent_at, clock_timestamp()) else sent_at end,
          revoked_at = case when command = 'revoke' then coalesce(revoked_at, clock_timestamp()) else revoked_at end
      where owner_id = owner and id = share_id and (command = 'revoke' or (revoked_at is null and expires_at > clock_timestamp()))
      returning * into share_row;
    if not found then return null; end if;
  else
    raise exception 'Invalid share command' using errcode = '22023';
  end if;
  return jsonb_build_object('id', share_row.id, 'expiresAt', share_row.expires_at,
    'sentAt', share_row.sent_at, 'openedAt', share_row.opened_at, 'revokedAt', share_row.revoked_at);
end;
$$;
grant create on schema catalogue_private to catalogue_workspace_writer;
alter function catalogue_private.manage_buyer_shares(text, jsonb) owner to catalogue_workspace_writer;
revoke create on schema catalogue_private from catalogue_workspace_writer;
revoke all on function catalogue_private.manage_buyer_shares(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.manage_buyer_shares(text, jsonb) to authenticated;

-- The anonymous capability is random, unlogged by the share URL, and stored
-- only as a digest. A match returns the explicit buyer projection and nothing
-- else. No storage credentials, owner identifiers or contact data are returned.
create function catalogue_private.open_buyer_share(buyer_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if buyer_token is null or buyer_token !~ '^[a-f0-9]{64}$' then return null; end if;
  update catalogue_private.buyer_shares s set opened_at = coalesce(s.opened_at, clock_timestamp())
    where s.token_digest = encode(sha256(convert_to(buyer_token, 'UTF8')), 'hex')
      and s.revoked_at is null and s.expires_at > clock_timestamp()
      and exists (select 1 from catalogue_private.relational_heads h
        where h.owner_id = s.owner_id and h.active and h.activated_at = s.activated_at)
      and (s.customer_id is null or exists (
        select 1 from catalogue_private.relational_records r
          where r.owner_id = s.owner_id and r.kind = 'customer' and r.id = s.customer_id
            and r.archived_at is null and r.value -> 'consent' = 'true'::jsonb
            and encode(sha256(convert_to(r.value ->> 'phone', 'UTF8')), 'hex') = s.recipient_digest))
    returning s.payload into result;
  return result;
end;
$$;
grant usage on schema catalogue_private to anon;
revoke all on function catalogue_private.open_buyer_share(text) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.open_buyer_share(text) to anon, authenticated;

create function public.manage_catalogue_buyer_shares(command text, args jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.manage_buyer_shares(command, args);
$$;
create function public.open_catalogue_buyer_share(buyer_token text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.open_buyer_share(buyer_token);
$$;
revoke all on function public.manage_catalogue_buyer_shares(text, jsonb), public.open_catalogue_buyer_share(text)
  from public, anon, authenticated, service_role;
grant execute on function public.manage_catalogue_buyer_shares(text, jsonb) to authenticated;
grant execute on function public.open_catalogue_buyer_share(text) to anon, authenticated;
