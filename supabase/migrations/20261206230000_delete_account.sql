-- Deleting a Patient's account (spec #23 story 27, §8). The Patient asks
-- (`request_account_deletion`): in one transaction it logs `account.delete`, records the
-- request in `account_deletions`, deletes the Patient's profile and queues `delete_account`.
-- Deleting the profile cascades through every table keyed on the Patient (patients ->
-- uploads, reports, findings, consents, Access requests and grants, invites, the Emergency
-- card, and later tables that reference `patients` or `profiles` with `on delete cascade`), so
-- every Access grant, invite, Share link and Emergency card token ends at once.
--
-- The worker then logs again if needed (`log_account_deletion`, idempotent), removes the
-- Patient's Storage objects with the secret key, deletes anything left (a profile the user
-- tried to recreate), and deletes the auth user through the Auth admin API. That last step
-- removes the `account_deletions` row too (cascade). Only Access log rows are left.

-- One row per account being deleted, until its auth user is gone. Nobody but the definer
-- functions and the worker reads it.
create table public.account_deletions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  requested_at timestamptz not null default now()
);

alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from anon, authenticated, service_role;

-- Whether the signed-in user's account is being deleted. A definer, so policies can ask
-- without the user reading the table.
create function public.account_deletion_requested()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.account_deletions where user_id = (select auth.uid())
  )
$$;

revoke all on function public.account_deletion_requested() from public, anon, service_role;
grant execute on function public.account_deletion_requested() to authenticated;

-- An account being deleted can't be set up again (and so can't add data the job would miss).
alter policy "own profile: create" on public.profiles
  with check (user_id = (select auth.uid()) and not public.account_deletion_requested());

-- ------------------------------------------------------------------------------ the worker
grant select on public.account_deletions to medisynth_worker;
create policy "worker: read account deletions" on public.account_deletions
  for select to medisynth_worker using (true);

-- The worker deletes only profiles of accounts being deleted; everything keyed on the profile
-- goes by cascade (referential actions bypass RLS).
grant select, delete on public.profiles to medisynth_worker;
create policy "worker: read profiles being deleted" on public.profiles
  for select to medisynth_worker
  using (user_id in (select d.user_id from public.account_deletions d));
create policy "worker: delete profiles being deleted" on public.profiles
  for delete to medisynth_worker
  using (user_id in (select d.user_id from public.account_deletions d));

-- Write the `account.delete` Access log row for an account being deleted, once: the request
-- already wrote it, so this only fills in if it is somehow missing. Returns true while the
-- account is being deleted, false once it is gone (or was never asked).
create function public.log_account_deletion(user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.account_deletions d where d.user_id = $1) then
    return false;
  end if;
  insert into public.access_log (patient_id, actor_type, actor_id, action, target_type, target_id)
  select $1, 'patient', $1, 'account.delete', 'account', $1
  where not exists (
    select 1 from public.access_log l
    where l.patient_id = $1 and l.action = 'account.delete'
  );
  return true;
end
$$;

revoke all on function public.log_account_deletion(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.log_account_deletion(uuid) to medisynth_worker;

-- --------------------------------------------------------------------------- queueing a job
-- Queue `delete_account` (payload: the user ID only). Internal: only
-- `request_account_deletion` calls it.
create function public.queue_delete_account(user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into procrastinate.procrastinate_jobs (queue_name, task_name, lock, queueing_lock, args)
  values (
    'default',
    'delete_account',
    'account:' || user_id::text,
    'delete-account:' || user_id::text,
    jsonb_build_object('user_id', user_id)
  )
  on conflict (queueing_lock) where status = 'todo' do nothing
$$;

revoke all on function public.queue_delete_account(uuid)
  from public, anon, authenticated, service_role;

-- The signed-in Patient asks to delete their account. Logs `account.delete` (with the
-- request's IP and user agent), cancels their waiting processing jobs, deletes their profile
-- (and by cascade everything keyed on it) and queues `delete_account`, all in the caller's
-- transaction. Asking again changes nothing and returns true. Returns null for anyone who is
-- not a Patient (Doctor accounts are not deleted here).
create function public.request_account_deletion(ip inet default null, user_agent text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    return null;
  end if;
  if exists (select 1 from public.account_deletions d where d.user_id = me) then
    return true;
  end if;
  if not exists (select 1 from public.patients p where p.user_id = me) then
    return null;
  end if;

  insert into public.access_log
    (patient_id, actor_type, actor_id, action, target_type, target_id, ip, user_agent)
  values (me, 'patient', me, 'account.delete', 'account', me, ip, left(user_agent, 512));

  insert into public.account_deletions (user_id) values (me);

  perform procrastinate.procrastinate_cancel_job_v1(j.id, false, false)
  from procrastinate.procrastinate_jobs j
  join public.uploads u on j.lock = 'upload:' || u.id::text
  where u.patient_id = me
    and j.task_name = 'process_upload'
    and j.status = 'todo';

  delete from public.profiles where user_id = me;

  perform public.queue_delete_account(me);
  return true;
end
$$;

revoke all on function public.request_account_deletion(inet, text) from public, anon;
grant execute on function public.request_account_deletion(inet, text) to authenticated;
