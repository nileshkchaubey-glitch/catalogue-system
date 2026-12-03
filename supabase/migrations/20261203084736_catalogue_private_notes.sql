create table catalogue_private.private_notes (
  owner_id uuid primary key references public.business_profiles(owner_id) on delete restrict,
  revision uuid not null,
  notes jsonb not null check (jsonb_typeof(notes) = 'array' and octet_length(notes::text) <= 196608),
  updated_at timestamptz not null default clock_timestamp()
);
alter table catalogue_private.private_notes enable row level security;
revoke all on catalogue_private.private_notes from public, anon, authenticated, service_role;
grant select, insert, update (revision, notes, updated_at) on catalogue_private.private_notes to catalogue_workspace_writer;
create policy private_notes_owner on catalogue_private.private_notes for all to catalogue_workspace_writer
  using (owner_id = (select catalogue_private.active_session_owner()))
  with check (owner_id = (select catalogue_private.active_session_owner()));

create function catalogue_private.manage_private_notes(expected_revision uuid, new_revision uuid, notes_document jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  owner uuid := catalogue_private.require_record_owner(notes_document is not null);
  current_notes catalogue_private.private_notes%rowtype;
begin
  if notes_document is null then
    if expected_revision is not null or new_revision is not null then
      raise exception 'Invalid private notes request' using errcode = '22023';
    end if;
    select * into current_notes from catalogue_private.private_notes where owner_id = owner;
  else
    if new_revision is null or new_revision = expected_revision or jsonb_typeof(notes_document) <> 'array' then
      raise exception 'Invalid private notes request' using errcode = '22023';
    end if;
    if jsonb_array_length(notes_document) > 30 or octet_length(notes_document::text) > 196608 then
      raise exception 'Invalid private notes document' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(notes_document) as n(note) where jsonb_typeof(n.note) <> 'object') then
      raise exception 'Invalid private note' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(notes_document) as n(note)
      where not (n.note ?& array['id', 'text', 'pinned'])
        or (n.note - array['id', 'text', 'pinned', 'task']) <> '{}'::jsonb
        or jsonb_typeof(n.note -> 'id') <> 'string'
        or (n.note ->> 'id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(n.note -> 'text') <> 'string'
        or char_length(n.note ->> 'text') > 1000
        or jsonb_typeof(n.note -> 'pinned') <> 'boolean'
        or (n.note ? 'task' and (
          jsonb_typeof(n.note -> 'task') <> 'string'
          or (n.note ->> 'task') not in ('entry','board','photos','review','rates','builder','customers','share')
        ))
    ) or (select count(distinct n.note ->> 'id') from jsonb_array_elements(notes_document) as n(note))
      <> jsonb_array_length(notes_document) then
      raise exception 'Invalid private note' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements(notes_document) with ordinality as n(note, position)
      where n.note -> 'pinned' = 'true'::jsonb and n.position >
        (select count(*) from jsonb_array_elements(notes_document) as p(note) where p.note -> 'pinned' = 'true'::jsonb)
    ) then
      raise exception 'Invalid private note order' using errcode = '22023';
    end if;
    -- A separate namespace avoids holding catalogue writes behind note edits.
    perform pg_advisory_xact_lock(hashtextextended(owner::text, 57));
    select * into current_notes from catalogue_private.private_notes where owner_id = owner;
    if current_notes.revision = new_revision then
      if current_notes.notes is distinct from notes_document then
        raise exception 'Invalid private notes revision' using errcode = '22023';
      end if;
    elsif current_notes.revision is not distinct from expected_revision then
      insert into catalogue_private.private_notes(owner_id, revision, notes)
        values (owner, new_revision, notes_document)
        on conflict (owner_id) do update set revision = excluded.revision, notes = excluded.notes,
          updated_at = clock_timestamp()
        returning * into current_notes;
    end if;
  end if;
  return jsonb_build_object('revision', current_notes.revision, 'notes', coalesce(current_notes.notes, '[]'::jsonb));
end;
$$;
grant create on schema catalogue_private to catalogue_workspace_writer;
alter function catalogue_private.manage_private_notes(uuid, uuid, jsonb) owner to catalogue_workspace_writer;
revoke create on schema catalogue_private from catalogue_workspace_writer;
revoke all on function catalogue_private.manage_private_notes(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function catalogue_private.manage_private_notes(uuid, uuid, jsonb) to authenticated;

create function public.manage_catalogue_private_notes(expected_revision uuid, new_revision uuid, notes_document jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select catalogue_private.manage_private_notes(expected_revision, new_revision, notes_document);
$$;
revoke all on function public.manage_catalogue_private_notes(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.manage_catalogue_private_notes(uuid, uuid, jsonb) to authenticated;
