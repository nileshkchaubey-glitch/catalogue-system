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
