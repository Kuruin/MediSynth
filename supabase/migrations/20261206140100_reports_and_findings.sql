-- Reports and Findings (spec #23 §6.2): what extraction found in an Upload.
--
-- A Report is one document inside an Upload (one Upload may hold several, e.g. two lab reports
-- and a prescription). A Finding is one test result or one medication on a Report, with every
-- field kept exactly as printed. Only the worker creates them (`process_upload`); a rerun
-- replaces all of an Upload's Reports in one transaction. Patients read their own. Corrections,
-- deleting a Finding and the Doctor's read access arrive with their own tickets.

-- A Report's and a Finding's patient_id always match their Upload's (composite foreign keys).
alter table public.uploads add constraint uploads_id_patient_key unique (id, patient_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null,
  patient_id uuid not null,
  position smallint not null check (position >= 0),
  report_type text not null
    check (report_type in ('lab_report', 'prescription', 'discharge_summary', 'imaging_report', 'other')),
  report_date date,
  pages int[] not null default '{}',
  patient_name_as_printed text,
  created_at timestamptz not null default now(),
  constraint reports_upload_position_key unique (upload_id, position),
  constraint reports_id_patient_key unique (id, patient_id),
  constraint reports_upload_fkey foreign key (upload_id, patient_id)
    references public.uploads (id, patient_id) on delete cascade
);

create index reports_patient_date on public.reports (patient_id, report_date desc);

create table public.findings (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  patient_id uuid not null,
  position smallint not null check (position >= 0),
  kind text not null check (kind in ('test', 'medication')),
  -- A test result, as printed.
  test_as_printed text,
  value_as_printed text,
  unit text,
  range_as_printed text,
  -- A medication, as printed.
  name_as_printed text,
  dose text,
  frequency text,
  duration text,
  instructions text,
  -- Filled by the pipeline.
  catalogue_test text,
  flagged_on_report boolean,
  abnormal_vs_range boolean,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint findings_report_position_key unique (report_id, position),
  constraint findings_report_fkey foreign key (report_id, patient_id)
    references public.reports (id, patient_id) on delete cascade,
  constraint findings_test_fields check (
    kind <> 'test' or (test_as_printed is not null and value_as_printed is not null
      and name_as_printed is null and dose is null and frequency is null
      and duration is null and instructions is null)
  ),
  constraint findings_medication_fields check (
    kind <> 'medication' or (name_as_printed is not null
      and test_as_printed is null and value_as_printed is null and unit is null
      and range_as_printed is null and catalogue_test is null
      and flagged_on_report is null and abnormal_vs_range is null)
  )
);

create index findings_patient on public.findings (patient_id);

alter table public.reports enable row level security;
alter table public.findings enable row level security;

revoke all on public.reports from anon, authenticated, service_role;
revoke all on public.findings from anon, authenticated, service_role;

-- A Patient reads their own Reports and Findings. They never create them: only the worker does.
grant select on public.reports to authenticated;
grant select on public.findings to authenticated;

create policy "own reports: read" on public.reports
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own findings: read" on public.findings
  for select to authenticated
  using (patient_id = (select auth.uid()));
