-- Deleting an Upload (spec #23 story 14, §8). The Patient asks (`request_upload_deletion`): the
-- Upload becomes `deleting` and a `delete_upload` job is queued in the same transaction. The
-- worker then logs `upload.delete` (`log_upload_deletion`), removes the Storage object with the
-- secret key, and deletes the Upload's row; its Reports and Findings (and later Corrections)
-- go with it through their cascading foreign keys. Only the Access log row is left.
--
-- `deleting` Uploads are hidden from the Patient by the API and are never processed again.

alter table public.uploads drop constraint uploads_status_check;
alter table public.uploads add constraint uploads_status_check
  check (status in ('awaiting_file', 'queued', 'processing', 'processed', 'failed', 'deleting'));

-- ------------------------------------------------------------------------------ the worker
-- Processing never touches an Upload being deleted (nor one still awaiting its file).
alter policy "worker: set upload status" on public.uploads
  using (status not in ('awaiting_file', 'deleting'));

-- The worker deletes only Uploads their Patient asked to delete.
grant delete on public.uploads to medisynth_worker;
create policy "worker: delete uploads being deleted" on public.uploads
  for delete to medisynth_worker using (status = 'deleting');

-- Write the `upload.delete` Access log row for an Upload being deleted, once: a retried job
-- calls it again and nothing more is written. The actor is the Patient, who asked for it; the
-- job holds IDs only, so there is no IP or user agent. Returns true if the row exists now,
-- false if the Upload is not being deleted (or is already gone).
create function public.log_upload_deletion(upload_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.uploads;
begin
  select * into target from public.uploads
  where id = upload_id and status = 'deleting';
  if not found then
    return false;
  end if;
  insert into public.access_log (patient_id, actor_type, actor_id, action, target_type, target_id)
  select target.patient_id, 'patient', target.patient_id, 'upload.delete', 'upload', target.id
  where not exists (
    select 1 from public.access_log l
    where l.patient_id = target.patient_id
      and l.action = 'upload.delete'
      and l.target_id = target.id
  );
  return true;
end
$$;

revoke all on function public.log_upload_deletion(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.log_upload_deletion(uuid) to medisynth_worker;

-- --------------------------------------------------------------------------- queueing a job
-- Queue `delete_upload` for one Upload (payload: its ID only). It shares `process_upload`'s
-- lock, so it waits for a running processing job to finish; its own queueing lock keeps at
-- most one deletion waiting. Internal: only `request_upload_deletion` calls it.
create function public.queue_delete_upload(upload_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into procrastinate.procrastinate_jobs (queue_name, task_name, lock, queueing_lock, args)
  values (
    'default',
    'delete_upload',
    'upload:' || upload_id::text,
    'delete-upload:' || upload_id::text,
    jsonb_build_object('upload_id', upload_id)
  )
  on conflict (queueing_lock) where status = 'todo' do nothing
$$;

revoke all on function public.queue_delete_upload(uuid)
  from public, anon, authenticated, service_role;

-- The Patient asks to delete their own Upload, in any status: it becomes `deleting`, a waiting
-- `process_upload` job for it is cancelled (so the deletion doesn't wait behind its retry
-- backoff), and `delete_upload` is queued, all in the caller's transaction. Asking again
-- changes nothing. Returns true, or null if the Upload is not theirs.
create function public.request_upload_deletion(upload_id uuid)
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
  if target.status <> 'deleting' then
    update public.uploads set status = 'deleting' where id = target.id;
  end if;
  perform procrastinate.procrastinate_cancel_job_v1(j.id, false, false)
  from procrastinate.procrastinate_jobs j
  where j.lock = 'upload:' || target.id::text
    and j.task_name = 'process_upload'
    and j.status = 'todo';
  perform public.queue_delete_upload(target.id);
  return true;
end
$$;

revoke all on function public.request_upload_deletion(uuid) from public, anon;
grant execute on function public.request_upload_deletion(uuid) to authenticated;
