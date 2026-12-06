-- The Emergency card (spec #23 §6.4, story 23).
--
-- `emergency_cards`: one per Patient, created on the first save. `fields` holds the card's
-- fields as `{state, value, visible}` objects (see `medisynth.domain.emergency_card`); the API
-- validates their shape and decides when a card may be active. Name, age and sex are not
-- copied here: they come from `patients` when the card is shown.
-- `token_hash`: SHA-256 of the public QR token. Null until a token is issued (#48: regenerate
-- and the public view through the SECURITY DEFINER function `get_emergency_card(token)`).
-- Only a definer function may write it, so the Patient has no grant on it.
--
-- The photo lives in the private Storage bucket `emergency-photos` at `{patient_id}/photo`.
-- The API issues signed upload and read URLs as the Patient; the Storage policies below keep
-- each Patient inside their own prefix.

create table public.emergency_cards (
  patient_id uuid primary key references public.patients (user_id) on delete cascade,
  token_hash bytea unique check (octet_length(token_hash) = 32),
  active boolean not null default false,
  fields jsonb not null default '{}'::jsonb check (jsonb_typeof(fields) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.emergency_cards enable row level security;

revoke all on public.emergency_cards from anon, authenticated, service_role;

grant select (patient_id, active, fields, updated_at) on public.emergency_cards to authenticated;
grant insert (patient_id, active, fields, updated_at) on public.emergency_cards to authenticated;
grant update (active, fields, updated_at) on public.emergency_cards to authenticated;

-- A Patient with current Processing consent reads and writes only their own card.
-- No delete: the card goes with the account (cascade).
create policy "own emergency card: read" on public.emergency_cards
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own emergency card: create" on public.emergency_cards
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and public.has_current_consent());

create policy "own emergency card: edit" on public.emergency_cards
  for update to authenticated
  using (patient_id = (select auth.uid()))
  with check (patient_id = (select auth.uid()) and public.has_current_consent());

-- The photo bucket: private, small images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emergency-photos', 'emergency-photos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp']);

-- A signed-in user may touch only objects under their own `{user_id}/` prefix. Signed URLs
-- are created with these rights; the browser never uses its own session against Storage.
create policy "emergency photos: own prefix read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'emergency-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "emergency photos: own prefix upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'emergency-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "emergency photos: own prefix replace" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'emergency-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'emergency-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "emergency photos: own prefix delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'emergency-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
