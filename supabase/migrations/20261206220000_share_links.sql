-- Share links (spec #23 stories 21-22, §5, §6.3, §6.6; ADR 0003).
--
-- A Patient creates a link that lets anyone holding it view their whole record, read-only,
-- without an account, until it expires (1 hour, 24 hours, 7 days) or the Patient revokes it.
-- The token is 32 random bytes, base64url (43 characters); only its SHA-256 is stored, so it
-- is shown to the Patient once, when the link is made.
--
-- `create_share_link(duration)`: the only way to make a link (no insert grant), so the token
--   is always made here and a client can't choose its own. The API logs `share_link.create`.
-- Revoking: the Patient sets `revoked_at` on their own open link (column grant + policy); the
--   API logs `share_link.revoke`.
-- `get_shared_record(token, ip, user_agent)`: with `get_emergency_card` the only functions
--   `anon` may call. Answers only for a link that is neither expired nor revoked, with who the
--   record belongs to (name, age, sex; never the date of birth, Medical ID or user ID) and the
--   Timeline: Reports newest Report date first (as `db/timeline.py::read_timeline` orders
--   them) with their live Findings. Writes `share_link.open` (actor `share_link`, actor_id =
--   the link) to the Access log in the caller's transaction.

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (user_id) on delete cascade,
  token_hash bytea not null unique check (length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint share_links_expiry check (expires_at > created_at)
);

create index share_links_patient_created on public.share_links (patient_id, created_at desc);

alter table public.share_links enable row level security;

revoke all on public.share_links from anon, authenticated, service_role;
-- Never `token_hash`: the token can't be recovered from it, but there's no reason to read it.
grant select (id, patient_id, created_at, expires_at, revoked_at) on public.share_links
  to authenticated;
grant update (revoked_at) on public.share_links to authenticated;

create policy "share_links: a patient reads their own"
  on public.share_links for select to authenticated
  using (patient_id = (select auth.uid()));

-- Revoking only: an open link can be revoked once, now, and never restored or extended.
create policy "share_links: a patient revokes their own"
  on public.share_links for update to authenticated
  using (patient_id = (select auth.uid()) and revoked_at is null)
  with check (
    patient_id = (select auth.uid()) and revoked_at is not null and revoked_at <= now()
  );

create function public.create_share_link(duration text)
returns table (id uuid, token text, created_at timestamptz, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  lifetime interval := case duration
    when '1h' then interval '1 hour'
    when '24h' then interval '24 hours'
    when '7d' then interval '7 days'
  end;
  new_token text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  if lifetime is null then
    raise exception 'share_link_bad_duration' using errcode = '22023';
  end if;
  if not exists (select 1 from public.patients p where p.user_id = (select auth.uid()))
     or not public.has_current_consent() then
    raise exception 'share_link_not_allowed' using errcode = '42501';
  end if;
  return query
  insert into public.share_links as s (patient_id, token_hash, expires_at)
  values ((select auth.uid()), sha256(convert_to(new_token, 'UTF8')), now() + lifetime)
  returning s.id, new_token, s.created_at, s.expires_at;
end;
$$;

create function public.get_shared_record(
  token text,
  ip inet default null,
  user_agent text default null
)
returns table (
  full_name text,
  age integer,
  sex text,
  expires_at timestamptz,
  reports jsonb
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  link public.share_links;
begin
  if token is null or length(token) <> 43 then
    return;
  end if;
  select l.* into link
    from public.share_links l
   where l.token_hash = sha256(convert_to(token, 'UTF8'))
     and l.revoked_at is null
     and l.expires_at > now();
  if not found then
    return;
  end if;

  insert into public.access_log
    (patient_id, actor_type, actor_id, action, target_type, target_id, ip, user_agent)
  values
    (link.patient_id, 'share_link', link.id, 'share_link.open', 'record', link.patient_id,
     ip, left(user_agent, 512));

  return query
  select p.full_name,
         extract(year from age(current_date, p.date_of_birth))::integer,
         p.sex,
         link.expires_at,
         coalesce(
           (select jsonb_agg(
                     jsonb_build_object(
                       'id', r.id,
                       'upload_id', r.upload_id,
                       'upload_mime_type', u.mime_type,
                       'report_type', r.report_type,
                       'report_date', r.report_date,
                       'pages', to_jsonb(r.pages),
                       'findings', coalesce(
                         (select jsonb_agg(
                                   jsonb_build_object(
                                     'id', f.id,
                                     'kind', f.kind,
                                     'test_as_printed', f.test_as_printed,
                                     'value_as_printed', f.value_as_printed,
                                     'unit', f.unit,
                                     'range_as_printed', f.range_as_printed,
                                     'flagged_on_report', f.flagged_on_report,
                                     'abnormal_vs_range', f.abnormal_vs_range,
                                     'name_as_printed', f.name_as_printed,
                                     'dose', f.dose,
                                     'frequency', f.frequency,
                                     'duration', f.duration,
                                     'instructions', f.instructions
                                   ) order by f.position)
                            from public.findings f
                           where f.report_id = r.id and f.deleted_at is null),
                         '[]'::jsonb)
                     ) order by r.report_date desc nulls last, u.created_at desc, u.id,
                                r.position)
              from public.reports r
              join public.uploads u on u.id = r.upload_id
             where r.patient_id = link.patient_id
               and u.status <> 'deleting'),
           '[]'::jsonb)
    from public.patients p
   where p.user_id = link.patient_id;
end;
$$;

revoke all on function public.create_share_link(text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_share_link(text) to authenticated;

revoke all on function public.get_shared_record(text, inet, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_shared_record(text, inet, text) to anon;
