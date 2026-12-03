-- Preserve the customer row and all quotations. Enforce suspended consent
-- and revoke recipient-bound links as part of the archive transaction.
alter table catalogue_private.relational_records
  add constraint relational_archived_customer_consent check (
    kind <> 'customer' or not (value ? 'archive') or
    (jsonb_typeof(value -> 'archive') = 'object' and
     ((value -> 'archive') ? 'restoredAt' or (value -> 'consent') is not distinct from 'false'::jsonb))
  );

create index buyer_share_active_recipient
  on catalogue_private.buyer_shares(owner_id, customer_id)
  where customer_id is not null and revoked_at is null;

create function catalogue_private.revoke_archived_customer_links()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.kind = 'customer' and new.value ? 'archive' and not ((new.value -> 'archive') ? 'restoredAt') then
    if tg_op = 'UPDATE' and (old.value -> 'archive') is not distinct from (new.value -> 'archive') then
      return new;
    end if;
    update catalogue_private.buyer_shares
      set revoked_at = clock_timestamp()
      where owner_id = new.owner_id and customer_id = new.id and revoked_at is null;
  end if;
  return new;
end;
$$;
revoke all on function catalogue_private.revoke_archived_customer_links()
  from public, anon, authenticated, service_role;
grant execute on function catalogue_private.revoke_archived_customer_links() to catalogue_workspace_writer;
create trigger relational_archived_customer_links
  after insert or update of value on catalogue_private.relational_records
  for each row execute function catalogue_private.revoke_archived_customer_links();
