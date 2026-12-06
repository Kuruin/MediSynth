-- Access requests and Access grants (spec #23 §6.3, stories 15, 16 and 19).
--
-- A Doctor asks by Medical ID; the Patient approves with a duration (creating an Access grant)
-- or declines. At most one pending request per (Doctor, Patient); a pending request expires
-- after 7 days; a Doctor cannot ask the same Patient again within 24 hours of a decline.
--
-- An Access grant is **active** when `revoked_at is null and expires_at > now()`:
-- `public.has_active_grant(patient_id)` answers that for the signed-in Doctor, for use in RLS
-- policies on record tables.

create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (user_id) on delete cascade,
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((status = 'pending') = (decided_at is null))
);

-- At most one pending request per Doctor and Patient.
create unique index access_requests_one_pending
  on public.access_requests (doctor_id, patient_id) where status = 'pending';
create index access_requests_patient on public.access_requests (patient_id, status);

create table public.access_grants (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  doctor_id uuid not null references public.doctors (user_id) on delete cascade,
  source text not null check (source in ('request', 'invite')),
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > granted_at)
);

create index access_grants_doctor on public.access_grants (doctor_id, patient_id);
create index access_grants_patient on public.access_grants (patient_id);

alter table public.access_requests enable row level security;
alter table public.access_grants enable row level security;

revoke all on public.access_requests, public.access_grants from anon, authenticated;

-- Whether the signed-in user (a Doctor) holds an active Access grant from this Patient.
-- Runs as the caller: a Doctor sees only their own grants, so it can answer only for them.
create function public.has_active_grant(p_patient_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.access_grants g
    where g.patient_id = p_patient_id
      and g.doctor_id = (select auth.uid())
      and g.revoked_at is null
      and g.expires_at > now()
  )
$$;

-- The Patient with this Medical ID, for a Doctor about to request access. Doctors cannot read
-- `patients` without a grant, so this is the one lookup they get: the Patient's id only, and
-- only for a caller who is a Doctor.
create function public.patient_id_for_medical_id(p_medical_id text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id from public.patients p
  where p.medical_id = p_medical_id
    and exists (select 1 from public.doctors d where d.user_id = (select auth.uid()))
$$;

-- Pending requests older than 7 days become `expired`. Called by the API before it reads or
-- changes requests; touches only requests the signed-in user is part of.
create function public.expire_stale_access_requests()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.access_requests
  set status = 'expired', decided_at = created_at + interval '7 days'
  where status = 'pending'
    and created_at + interval '7 days' <= now()
    and (select auth.uid()) in (doctor_id, patient_id)
$$;

-- Whether this Patient declined the signed-in Doctor's request in the last 24 hours. Security
-- definer only so the insert policy on `access_requests` can ask without re-entering its own
-- policies (Postgres refuses a policy that reads its own table); it reads only the caller's rows.
create function public.declined_in_last_24_hours(p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.access_requests r
    where r.doctor_id = (select auth.uid())
      and r.patient_id = p_patient_id
      and r.status = 'declined'
      and r.decided_at > now() - interval '24 hours'
  )
$$;

revoke all on function public.has_active_grant(uuid), public.patient_id_for_medical_id(text),
  public.expire_stale_access_requests(), public.declined_in_last_24_hours(uuid)
  from public, anon;
grant execute on function public.has_active_grant(uuid), public.patient_id_for_medical_id(text),
  public.expire_stale_access_requests(), public.declined_in_last_24_hours(uuid)
  to authenticated;

-- access_requests: a Doctor reads and creates their own; a Patient reads the ones made to them
-- and decides pending ones. The foreign keys make sure the requester is a Doctor and the
-- target a Patient.
grant select on public.access_requests to authenticated;
grant insert (doctor_id, patient_id) on public.access_requests to authenticated;
grant update (status, decided_at) on public.access_requests to authenticated;

create policy "access requests: the doctor's own and the patient's" on public.access_requests
  for select to authenticated
  using ((select auth.uid()) in (doctor_id, patient_id));

create policy "access requests: a doctor asks, not again within 24 h of a decline"
  on public.access_requests
  for insert to authenticated
  with check (
    doctor_id = (select auth.uid())
    and status = 'pending'
    and not public.declined_in_last_24_hours(patient_id)
  );

create policy "access requests: the patient approves or declines a pending one"
  on public.access_requests
  for update to authenticated
  using (patient_id = (select auth.uid()) and status = 'pending')
  with check (
    patient_id = (select auth.uid())
    and status in ('approved', 'declined')
    and decided_at is not null
  );

-- access_grants: the Patient and the Doctor read theirs; a Patient creates grants on their own
-- record. Revoking (and invites) come with their own tickets.
grant select on public.access_grants to authenticated;
grant insert (patient_id, doctor_id, source, expires_at) on public.access_grants to authenticated;

create policy "access grants: the patient's and the doctor's" on public.access_grants
  for select to authenticated
  using ((select auth.uid()) in (doctor_id, patient_id));

create policy "access grants: a patient grants access to their own record"
  on public.access_grants
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and expires_at > now());

-- doctors: a Patient sees the Doctors who asked them for access or hold a grant from them
-- (shown with "registration not verified" until MediSynth verifies it).
create policy "doctors: a patient sees doctors who asked or hold a grant" on public.doctors
  for select to authenticated
  using (
    exists (
      select 1 from public.access_requests r
      where r.doctor_id = doctors.user_id and r.patient_id = (select auth.uid())
    )
    or exists (
      select 1 from public.access_grants g
      where g.doctor_id = doctors.user_id and g.patient_id = (select auth.uid())
    )
  );

-- patients: a Doctor with an active grant reads that Patient's profile row.
create policy "patients: a doctor with an active grant" on public.patients
  for select to authenticated
  using (public.has_active_grant(user_id));

-- access_log: a Doctor writes rows for their own actions, about a Patient they asked or hold an
-- active grant from.
create policy "access log: a doctor's own actions" on public.access_log
  for insert to authenticated
  with check (
    actor_type = 'doctor'
    and actor_id = (select auth.uid())
    and (
      public.has_active_grant(patient_id)
      or exists (
        select 1 from public.access_requests r
        where r.doctor_id = (select auth.uid()) and r.patient_id = access_log.patient_id
      )
    )
  );
