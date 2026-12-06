-- Processing consent (spec #23 §6.1) and the Access log (spec #23 §6.5).
--
-- `terms_versions`: each published version of MediSynth's terms. The current version is the
-- latest one whose `published_at` has passed. Publishing a new version (a migration inserting
-- a row) makes every Patient accept again.
-- `processing_consents`: append-only. A Patient's current consent is their row for the current
-- version. Withdrawing consent means deleting the account (GLOSSARY), so nobody updates rows.
-- `access_log`: append-only for every role, including the table owner. No FK to the Patient,
-- so entries outlive account deletion. IDs and action names only, never record content.

create table public.terms_versions (
  version text primary key check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(\.[0-9]+)?$'),
  published_at timestamptz not null unique,
  text_url text not null
);

create table public.processing_consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  terms_version text not null references public.terms_versions (version),
  accepted_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create index processing_consents_patient_version
  on public.processing_consents (patient_id, terms_version, accepted_at desc);

create table public.access_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  -- No foreign key: the log survives account deletion.
  patient_id uuid not null,
  actor_type text not null
    check (actor_type in ('patient', 'doctor', 'share_link', 'emergency_public', 'system')),
  actor_id uuid,
  action text not null check (action in (
    'upload.create', 'upload.delete', 'file.view', 'record.view',
    'finding.correct', 'finding.delete',
    'request.create', 'request.approve', 'request.decline',
    'invite.create', 'invite.accept', 'grant.revoke',
    'share_link.create', 'share_link.open', 'share_link.revoke',
    'emergency_card.update', 'emergency_card.view', 'emergency_card.regenerate',
    'consent.accept', 'account.delete'
  )),
  target_type text check (target_type in (
    'processing_consent', 'upload', 'report', 'finding', 'record', 'access_request',
    'doctor_invite', 'access_grant', 'share_link', 'emergency_card', 'account'
  )),
  target_id uuid,
  ip inet,
  user_agent text check (length(user_agent) <= 512)
);

create index access_log_patient_at on public.access_log (patient_id, at desc);

-- The first terms version. Later versions are published by later migrations.
insert into public.terms_versions (version, published_at, text_url)
values ('2026-12-06', '2026-12-06 00:00:00+05:30', '/terms');

-- The current terms version: the latest one already published.
create function public.current_terms_version()
returns text
language sql
stable
set search_path = ''
as $$
  select version from public.terms_versions
  where published_at <= now()
  order by published_at desc
  limit 1
$$;

-- Whether the signed-in user is a Patient with Processing consent to the current version.
-- Record endpoints check this (the API's `ConsentedPatient` dependency); RLS policies on
-- record tables may use it too.
create function public.has_current_consent()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.processing_consents c
    where c.patient_id = (select auth.uid())
      and c.terms_version = public.current_terms_version()
      and c.withdrawn_at is null
  )
$$;

alter table public.terms_versions enable row level security;
alter table public.processing_consents enable row level security;
alter table public.access_log enable row level security;

revoke all on public.terms_versions, public.processing_consents, public.access_log
  from anon, authenticated, service_role;
revoke all on function public.current_terms_version(), public.has_current_consent()
  from public, anon;
grant execute on function public.current_terms_version(), public.has_current_consent()
  to authenticated;

-- terms_versions: any signed-in user reads them; only migrations publish.
grant select on public.terms_versions to authenticated;

create policy "terms: read" on public.terms_versions
  for select to authenticated
  using (true);

-- processing_consents: a Patient reads their own and accepts the current version only.
-- No update or delete: append-only.
grant select on public.processing_consents to authenticated;
grant insert (patient_id, terms_version) on public.processing_consents to authenticated;

create policy "own consents: read" on public.processing_consents
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own consent: accept the current terms" on public.processing_consents
  for insert to authenticated
  with check (
    patient_id = (select auth.uid())
    and terms_version = public.current_terms_version()
  );

-- access_log: a Patient reads the rows about them. A user writes rows only as themselves;
-- for now only a Patient's own actions on their own record. Later tickets add policies for
-- Doctors (with an active grant) and SECURITY DEFINER functions for public actors.
grant select on public.access_log to authenticated;
grant insert (patient_id, actor_type, actor_id, action, target_type, target_id, ip, user_agent)
  on public.access_log to authenticated;

create policy "own access log: read" on public.access_log
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own access log: a patient's own actions" on public.access_log
  for insert to authenticated
  with check (
    actor_type = 'patient'
    and actor_id = (select auth.uid())
    and patient_id = (select auth.uid())
  );

-- Append-only for everyone: even the table owner and superusers hit this trigger.
create function public.access_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'access_log is append-only' using errcode = 'insufficient_privilege';
end
$$;

create trigger access_log_no_update_or_delete
  before update or delete on public.access_log
  for each row execute function public.access_log_is_append_only();

create trigger access_log_no_truncate
  before truncate on public.access_log
  for each statement execute function public.access_log_is_append_only();
