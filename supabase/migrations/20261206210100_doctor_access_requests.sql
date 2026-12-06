-- The Doctor's own Access requests with the Medical ID they asked for (spec #23 §7
-- `GET /doctor/requests`; ticket #43).
--
-- A Doctor can't read `patients` without an active grant, so a definer returns the Medical ID,
-- which the Doctor typed or scanned themselves, and nothing else about the Patient. Only the
-- caller's own requests, newest first.

create function public.my_access_requests()
returns table (
  id uuid,
  status text,
  created_at timestamptz,
  decided_at timestamptz,
  medical_id text
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.status, r.created_at, r.decided_at, p.medical_id
  from public.access_requests r
  join public.patients p on p.user_id = r.patient_id
  where r.doctor_id = (select auth.uid())
  order by r.created_at desc, r.id
$$;

revoke all on function public.my_access_requests() from public, anon;
grant execute on function public.my_access_requests() to authenticated;
