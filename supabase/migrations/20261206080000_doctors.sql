-- Doctors (spec #23 §6.1, story 5): a Doctor's declared registration.
--
-- Patients always see a Doctor as "registration not verified": `registration_verified` stays
-- false until MediSynth checks it, and a Doctor can never set it (no insert or update grant on
-- that column). Being a Doctor grants no access to any Patient's records by itself: nothing
-- here touches `patients`, whose policies only ever show a user their own row.

create table public.doctors (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 200),
  specialization text not null check (length(btrim(specialization)) between 1 and 200),
  registration_number text not null check (length(btrim(registration_number)) between 1 and 50),
  registration_council text not null check (length(btrim(registration_council)) between 1 and 200),
  registration_verified boolean not null default false
);

alter table public.doctors enable row level security;

revoke all on public.doctors from anon, authenticated;

-- A Doctor reads, creates and edits only their own row; only a user whose profile says Doctor
-- can create one. Column grants leave out `registration_verified` (and the key on update).
grant select on public.doctors to authenticated;
grant insert (user_id, full_name, specialization, registration_number, registration_council)
  on public.doctors to authenticated;
grant update (full_name, specialization, registration_number, registration_council)
  on public.doctors to authenticated;

create policy "own doctor row: read" on public.doctors
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own doctor row: create" on public.doctors
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.user_id = (select auth.uid()) and p.role = 'doctor'
    )
  );

create policy "own doctor row: edit" on public.doctors
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
