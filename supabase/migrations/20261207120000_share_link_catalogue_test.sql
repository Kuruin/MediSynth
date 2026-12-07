-- Trend charts on every record view: `get_shared_record` (last replaced in
-- 20261206225900_share_link_corrections.sql) now returns each test Finding's `catalogue_test`,
-- so the Share link view groups a test across Reports like the Patient's and Doctor's views do.
-- Same signature, so grants are kept; restated below anyway.
create or replace function public.get_shared_record(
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
                                     'catalogue_test', f.catalogue_test,
                                     'name_as_printed', f.name_as_printed,
                                     'dose', f.dose,
                                     'frequency', f.frequency,
                                     'duration', f.duration,
                                     'instructions', f.instructions,
                                     'corrections', coalesce(
                                       (select jsonb_agg(
                                                 jsonb_build_object(
                                                   'field', c.field,
                                                   'original_value', c.original_value,
                                                   'corrected_value', c.corrected_value,
                                                   'corrected_at', c.corrected_at
                                                 ) order by c.field)
                                          from public.finding_latest_corrections c
                                         where c.finding_id = f.id),
                                       '[]'::jsonb)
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

revoke all on function public.get_shared_record(text, inet, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_shared_record(text, inet, text) to anon;
