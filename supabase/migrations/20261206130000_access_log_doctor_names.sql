-- Access log screen (spec #23 story 26): a Patient sees the name of each Doctor in their log.
--
-- Patients cannot read `doctors` rows (their policies show a Doctor only their own row), so
-- this SECURITY DEFINER function returns one Doctor's name, and only to a Patient whose own
-- Access log names that Doctor as an actor. Anyone else, and any other Doctor ID, gets null.
-- It reveals nothing beyond the name, and nothing the log does not already point to.

create function public.access_log_doctor_name(doctor_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.full_name
  from public.doctors d
  where d.user_id = doctor_id
    and exists (
      select 1 from public.access_log l
      where l.patient_id = (select auth.uid())
        and l.actor_type = 'doctor'
        and l.actor_id = doctor_id
    )
$$;

revoke all on function public.access_log_doctor_name(uuid) from public, anon;
grant execute on function public.access_log_doctor_name(uuid) to authenticated;
