-- Processing an Upload (spec #23 §8, ADR 0005): completing it queues a `process_upload` job in
-- the same transaction; the worker turns the file into Reports and Findings; a failed Upload can
-- be retried by its Patient.

-- ------------------------------------------------------------------------------ worker role
-- The role the worker connects as. Like the API's role it has no BYPASSRLS: it reaches patient
-- tables only through the explicit grants and `to medisynth_worker` policies below, which cover
-- exactly what processing needs (read an Upload and set its status; replace its Reports and
-- Findings). Its password is set like the API's: seed.sql locally, by hand when hosted.
create role medisynth_worker with login nobypassrls nocreatedb nocreaterole;
alter role medisynth_worker set search_path = procrastinate, public;

grant usage on schema procrastinate to medisynth_worker;
grant select, insert, update, delete on all tables in schema procrastinate to medisynth_worker;
grant usage, select on all sequences in schema procrastinate to medisynth_worker;
grant execute on all functions in schema procrastinate to medisynth_worker;

grant select, update (status, error, processed_at) on public.uploads to medisynth_worker;
grant select, insert, delete on public.reports to medisynth_worker;
grant select, insert, delete on public.findings to medisynth_worker;

create policy "worker: read uploads" on public.uploads
  for select to medisynth_worker using (true);
create policy "worker: set upload status" on public.uploads
  for update to medisynth_worker using (status <> 'awaiting_file') with check (true);

create policy "worker: read reports" on public.reports
  for select to medisynth_worker using (true);
create policy "worker: create reports" on public.reports
  for insert to medisynth_worker with check (true);
create policy "worker: replace reports" on public.reports
  for delete to medisynth_worker using (true);

create policy "worker: read findings" on public.findings
  for select to medisynth_worker using (true);
create policy "worker: create findings" on public.findings
  for insert to medisynth_worker with check (true);
create policy "worker: replace findings" on public.findings
  for delete to medisynth_worker using (true);

-- --------------------------------------------------------------------------- queueing a job
-- Queue `process_upload` for one Upload. The payload holds the Upload's ID only, never patient
-- content. The lock keeps two runs for one Upload from overlapping; the queueing lock keeps at
-- most one job waiting for it (if one already waits, that one will do). Internal: only the
-- definer functions below call it.
create function public.queue_process_upload(upload_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into procrastinate.procrastinate_jobs (queue_name, task_name, lock, queueing_lock, args)
  values (
    'default',
    'process_upload',
    'upload:' || upload_id::text,
    'upload:' || upload_id::text,
    jsonb_build_object('upload_id', upload_id)
  )
  on conflict (queueing_lock) where status = 'todo' do nothing
$$;

revoke all on function public.queue_process_upload(uuid)
  from public, anon, authenticated, service_role;

-- `awaiting_file` -> `queued`, now also queueing the job in the same transaction. Otherwise as
-- in 20261206100000_uploads.sql.
create or replace function public.complete_upload(upload_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.uploads;
begin
  select * into target from public.uploads
  where id = upload_id and patient_id = (select auth.uid())
  for update;
  if not found then
    return null;
  end if;
  if target.status <> 'awaiting_file' then
    return target.status;
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'uploads' and o.name = target.storage_path
  ) then
    raise exception 'file_missing' using errcode = 'no_data_found';
  end if;
  update public.uploads set status = 'queued' where id = target.id;
  perform public.queue_process_upload(target.id);
  return 'queued';
end
$$;

-- `failed` -> `queued` and a new job, for the Patient's own Upload. Returns true if it was
-- requeued, false if it had not failed (nothing changes), or null if the Upload is not theirs.
create function public.retry_upload(upload_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.uploads;
begin
  select * into target from public.uploads
  where id = upload_id and patient_id = (select auth.uid())
  for update;
  if not found then
    return null;
  end if;
  if target.status <> 'failed' then
    return false;
  end if;
  update public.uploads set status = 'queued', error = null where id = target.id;
  perform public.queue_process_upload(target.id);
  return true;
end
$$;

revoke all on function public.retry_upload(uuid) from public, anon;
grant execute on function public.retry_upload(uuid) to authenticated;
