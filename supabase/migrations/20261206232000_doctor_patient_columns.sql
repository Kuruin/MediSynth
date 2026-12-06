-- A Doctor sees only a granted Patient's name and Medical ID (spec #23 §6.6).
--
-- The policy from 20261206110000_access_requests_and_grants.sql let a granted Doctor select the
-- whole `patients` row (date of birth, sex, preferred language too). Postgres can't grant columns
-- per policy, so the Doctor loses direct read access to the table and gets a definer that returns
-- only what the Doctor views show: the Patient's id (to link the record), Medical ID and name.
-- The Patient's own read policy is unchanged.

drop policy "patients: a doctor with an active grant" on public.patients;

create function public.my_granted_patients()
returns table (
  patient_id uuid,
  medical_id text,
  full_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  -- has_active_grant() checks the signed-in user (auth.uid() reads the request's claims), so
  -- this returns the Patients who hold an active grant to the caller, nobody for anyone else.
  select p.user_id, p.medical_id, p.full_name
  from public.patients p
  where p.user_id in (
    select g.patient_id from public.access_grants g where g.doctor_id = (select auth.uid())
  )
  and public.has_active_grant(p.user_id)
$$;

revoke all on function public.my_granted_patients() from public, anon;
grant execute on function public.my_granted_patients() to authenticated;
