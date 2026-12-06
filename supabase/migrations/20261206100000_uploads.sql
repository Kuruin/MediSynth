-- Uploads (spec #23 §6.2) and the private `uploads` Storage bucket (spec #23 §6.6).
--
-- An Upload is one file a Patient sent. The API creates it as `awaiting_file` and issues a
-- signed upload URL; the browser sends the file straight to Storage at
-- `{patient_id}/{upload_id}`; then `complete_upload` checks the file arrived and sets `queued`.
-- Later statuses (`processing`, `processed`, `failed`) are set by the worker, never a user.
-- An exact duplicate (same SHA-256 for the same Patient) is refused by a unique constraint.

create table public.uploads (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  storage_path text generated always as (patient_id::text || '/' || id::text) stored,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  source text not null default 'web' check (source in ('web', 'whatsapp')),
  status text not null default 'awaiting_file'
    check (status in ('awaiting_file', 'queued', 'processing', 'processed', 'failed')),
  error text check (error ~ '^[a-z_]{1,64}$'),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint uploads_patient_sha256_key unique (patient_id, sha256)
);

create index uploads_patient_created on public.uploads (patient_id, created_at desc);

alter table public.uploads enable row level security;

revoke all on public.uploads from anon, authenticated, service_role;

-- A Patient reads their own Uploads and creates them only with current Processing consent.
-- They never set the path, status or error: those columns have no insert or update grant.
-- Doctors get read access with an active Access grant in the Access ticket.
grant select on public.uploads to authenticated;
grant insert (patient_id, sha256, mime_type, size_bytes) on public.uploads to authenticated;

create policy "own uploads: read" on public.uploads
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own uploads: create with consent" on public.uploads
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and public.has_current_consent());

-- The private bucket. Storage itself refuses other types and files over 20 MiB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'uploads', 'uploads', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png']
);

-- The Patient's own Upload still waiting for its file at this Storage object name.
create function public.upload_awaits_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.uploads u
    where u.storage_path = object_name
      and u.patient_id = (select auth.uid())
      and u.status = 'awaiting_file'
  )
$$;

revoke all on function public.upload_awaits_file(text) from public, anon;
grant execute on function public.upload_awaits_file(text) to authenticated;

-- Storage: a Patient writes only under their own prefix, and only the file of one of their
-- Uploads that is still awaiting it (so a file can't be swapped after it was queued). The API
-- issues the signed upload URL with the Patient's own token, so these policies apply to it.
-- Reads go through API-issued signed URLs; the Patient's own select is for the API's checks.
create policy "uploads bucket: patient reads own files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "uploads bucket: patient adds the awaited file" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and public.upload_awaits_file(name));

create policy "uploads bucket: patient replaces the awaited file" on storage.objects
  for update to authenticated
  using (bucket_id = 'uploads' and public.upload_awaits_file(name))
  with check (bucket_id = 'uploads' and public.upload_awaits_file(name));

-- `awaiting_file` -> `queued` once the file is in Storage. Runs as the Patient's request: it
-- only sees their own Upload (RLS on the select) and only moves this one transition, so a
-- Patient can never set any other status. Returns the new status, or null if the Upload is not
-- theirs. Raises `file_missing` (P0002) when the file is not in Storage yet.
create function public.complete_upload(upload_id uuid)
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
  return 'queued';
end
$$;

revoke all on function public.complete_upload(uuid) from public, anon;
grant execute on function public.complete_upload(uuid) to authenticated;
