-- Doctor invites (spec #23 §6.3, story 17).
--
-- A Patient invites a Doctor by email with a duration. The email carries a link with a random
-- token; only its SHA-256 is stored. An invite is open for 7 days, until it is accepted, or until
-- the Patient revokes it. A Doctor accepts through `public.accept_doctor_invite(token_hash)`, a
-- SECURITY DEFINER function: Doctors cannot read `doctor_invites`, and only Patients may insert
-- `access_grants` directly.

create table public.doctor_invites (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+$'
    and length(email) <= 254),
  token_hash bytea not null unique check (length(token_hash) = 32),
  duration text not null check (duration in ('7d', '30d', '6mo', '1y')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references public.doctors (user_id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  check (expires_at > created_at),
  check (accepted_at is null or revoked_at is null)
);

create index doctor_invites_patient on public.doctor_invites (patient_id, created_at desc);

alter table public.doctor_invites enable row level security;
revoke all on public.doctor_invites from anon, authenticated;

-- The Patient reads their own invites (never the token hash), creates them with Processing
-- consent, and revokes open ones. Doctors read nothing here.
grant select (id, patient_id, email, duration, created_at, expires_at, accepted_by, accepted_at,
  revoked_at) on public.doctor_invites to authenticated;
grant insert (patient_id, email, token_hash, duration) on public.doctor_invites to authenticated;
grant update (revoked_at) on public.doctor_invites to authenticated;

create policy "doctor invites: the patient's own" on public.doctor_invites
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "doctor invites: a consented patient invites" on public.doctor_invites
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and public.has_current_consent());

create policy "doctor invites: the patient revokes an open one" on public.doctor_invites
  for update to authenticated
  using (patient_id = (select auth.uid()) and accepted_at is null and revoked_at is null)
  with check (patient_id = (select auth.uid()) and revoked_at is not null);

-- A Doctor accepts the invite whose token hashes to `p_token_hash`: marks it accepted and
-- creates an Access grant (source 'invite') for the invite's duration. The signed-in user must
-- be a Doctor whose sign-in email is the invited address, so a forwarded link is no use to
-- anyone else. Returns the new grant's id. Raises (SQLSTATE P0001, message = reason):
-- invite_not_found, invite_wrong_email, invite_revoked, invite_accepted, invite_expired.
create function public.accept_doctor_invite(p_token_hash bytea)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_invite public.doctor_invites;
  v_doctor uuid := (select auth.uid());
  v_grant uuid;
begin
  if not exists (select 1 from public.doctors d where d.user_id = v_doctor) then
    raise exception 'invite_not_found';
  end if;
  select * into v_invite from public.doctor_invites
    where token_hash = p_token_hash for update;
  if not found then
    raise exception 'invite_not_found';
  end if;
  if v_invite.email <> lower(coalesce((select auth.jwt()) ->> 'email', '')) then
    raise exception 'invite_wrong_email';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_revoked';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'invite_accepted';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;

  update public.doctor_invites
    set accepted_by = v_doctor, accepted_at = now()
    where id = v_invite.id;
  insert into public.access_grants (patient_id, doctor_id, source, expires_at)
    values (
      v_invite.patient_id, v_doctor, 'invite',
      now() + case v_invite.duration
        when '7d' then interval '7 days'
        when '30d' then interval '30 days'
        when '6mo' then interval '6 months'
        when '1y' then interval '1 year'
      end
    )
    returning id into v_grant;
  return v_grant;
end
$$;

revoke all on function public.accept_doctor_invite(bytea) from public, anon;
grant execute on function public.accept_doctor_invite(bytea) to authenticated;
