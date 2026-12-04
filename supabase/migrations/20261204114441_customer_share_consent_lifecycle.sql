-- Recipient-bound links must not revive after consent is withdrawn or a phone is changed.
-- Keep the existing archive/restoration invariants and owner-scoped writer role.
create or replace function catalogue_private.revoke_archived_customer_links()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  revoke_links boolean;
begin
  if new.kind <> 'customer' then return new; end if;
  if tg_op = 'UPDATE' and old.value ? 'archive' then
    if not (new.value ? 'archive') then
      raise exception 'Keep the customer archive record' using errcode = '23514';
    end if;
    if not ((old.value -> 'archive') ? 'restoredAt') and (new.value -> 'archive') ? 'restoredAt'
      and ((new.value -> 'archive') - 'restoredAt' is distinct from (old.value -> 'archive')
        or (new.value -> 'consent') is distinct from 'false'::jsonb) then
      raise exception 'Restore this customer before recording new consent' using errcode = '23514';
    end if;
  end if;
  revoke_links := new.archived_at is not null
    or (new.value -> 'consent') is distinct from 'true'::jsonb
    or (new.value ? 'archive' and not ((new.value -> 'archive') ? 'restoredAt'));
  if tg_op = 'UPDATE' then
    if (old.value ->> 'phone') is distinct from (new.value ->> 'phone')
      and (new.value -> 'consent') is distinct from 'false'::jsonb then
      raise exception 'Save the changed customer number before recording new consent' using errcode = '23514';
    end if;
    revoke_links := revoke_links
      or old.archived_at is not null
      or (old.value -> 'consent') is distinct from 'true'::jsonb
      or (old.value ->> 'phone') is distinct from (new.value ->> 'phone');
  end if;
  if revoke_links then
    update catalogue_private.buyer_shares
      set revoked_at = clock_timestamp()
      where owner_id = new.owner_id and customer_id = new.id and revoked_at is null;
  end if;
  return new;
end;
$$;

drop trigger relational_archived_customer_links on catalogue_private.relational_records;
create trigger relational_archived_customer_links
  after insert or update of value, archived_at on catalogue_private.relational_records
  for each row execute function catalogue_private.revoke_archived_customer_links();

-- Conservative, one-time release behavior: previous consent withdrawals/re-grants
-- and number changes/reversions cannot be reconstructed from the old records.
-- Retire all still-valid legacy recipient-bound capabilities, including quote links.
-- Preserve payloads, activity, quotation records and already-expired links.
-- Unbound collection links are unaffected. Release requires owner approval.
update catalogue_private.buyer_shares
set revoked_at = clock_timestamp()
where customer_id is not null and revoked_at is null and expires_at > clock_timestamp();


-- Owner-only activity metadata. Older clients may omit source_kind.
alter table catalogue_private.buyer_shares
  add column source_kind text check (source_kind in ('collection','customer','quotation')
    and ((source_kind = 'collection' and customer_id is null)
      or (source_kind in ('customer','quotation') and customer_id is not null)));
create index buyer_share_customer_order on catalogue_private.buyer_shares
  (owner_id, customer_id, prepared_at desc, id) where customer_id is not null;

-- Replace the existing writer-owned function using the role already delegated
-- by the write-boundary migration. The enclosing migration is atomic.
grant create on schema catalogue_private to catalogue_workspace_writer;
set local role catalogue_workspace_writer;
create or replace function catalogue_private.manage_buyer_shares(command text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(command <> 'list');
  head catalogue_private.relational_heads%rowtype;
  days integer;
  share_id uuid;
  share_row catalogue_private.buyer_shares%rowtype;
  listing jsonb;
  customer_filter text;
begin
  if command = 'list' then
    customer_filter := args ->> 'customerId';
    if customer_filter is not null and customer_filter !~ '^[A-Za-z0-9-]{1,64}$' then
      raise exception 'Invalid customer filter' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'title', s.payload -> 'title',
      'customerId', s.customer_id, 'sourceKind', s.source_kind,
      'itemCount', case when jsonb_typeof(s.payload -> 'items') = 'array' then jsonb_array_length(s.payload -> 'items') end,
      'preparedAt', s.prepared_at, 'expiresAt', s.expires_at, 'sentAt', s.sent_at,
      'openedAt', s.opened_at, 'revokedAt', s.revoked_at)
      order by s.prepared_at desc, s.id), '[]'::jsonb) into listing
    from (select * from catalogue_private.buyer_shares where owner_id = owner
      and (customer_filter is null or customer_id = customer_filter)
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
      recipient_digest, expires_at, source_kind)
      values (owner, args ->> 'digest', head.activated_at, args -> 'payload', args ->> 'customerId',
        args ->> 'recipientDigest', clock_timestamp() + make_interval(days => days), args ->> 'sourceKind')
      returning * into share_row;
  elsif command = 'handoff' then
    perform pg_advisory_xact_lock(hashtextextended(owner::text, 0));
    select * into head from catalogue_private.relational_heads where owner_id = owner and active;
    if not found or head.revision is distinct from (args ->> 'revision')::uuid then
      raise exception 'Catalogue revision changed' using errcode = '40001';
    end if;
    select s.* into share_row from catalogue_private.buyer_shares s
      where s.owner_id = owner and s.id = (args ->> 'id')::uuid
        and s.activated_at = head.activated_at
        and s.customer_id = args ->> 'customerId'
        and s.source_kind in ('customer', 'quotation') and s.source_kind = args ->> 'sourceKind'
        and s.token_digest = args ->> 'digest' and s.recipient_digest = args ->> 'recipientDigest'
        and s.revoked_at is null and s.expires_at > clock_timestamp()
        and exists (select 1 from catalogue_private.relational_records r
          where r.owner_id = owner and r.kind = 'customer' and r.id = s.customer_id
            and r.archived_at is null and r.value -> 'consent' = 'true'::jsonb
            and not (r.value ? 'archive' and not ((r.value -> 'archive') ? 'restoredAt'))
            and encode(sha256(convert_to(r.value ->> 'phone', 'UTF8')), 'hex') = s.recipient_digest);
    if not found then return null; end if;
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
reset role;
revoke create on schema catalogue_private from catalogue_workspace_writer;
