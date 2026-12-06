-- Correcting and deleting a Finding (spec #23 stories 12 and 13, §6.2 `finding_corrections`).
--
-- A Correction never changes the Finding: the printed value stays in `findings`, and each
-- Correction records one field's original and corrected value. A Finding shows its latest
-- Correction per field (`public.finding_latest_corrections`). Deleting a Finding sets
-- `deleted_at`; the row stays.

alter table public.findings add constraint findings_id_patient_key unique (id, patient_id);

create table public.finding_corrections (
  id uuid primary key default gen_random_uuid(),
  finding_id uuid not null,
  patient_id uuid not null,
  field text not null check (field in (
    'test_as_printed', 'value_as_printed', 'unit', 'range_as_printed',
    'name_as_printed', 'dose', 'frequency', 'duration', 'instructions'
  )),
  original_value text,
  corrected_value text not null
    check (length(btrim(corrected_value)) between 1 and 500),
  corrected_at timestamptz not null default now(),
  -- A Correction belongs to the same Patient as its Finding, and goes with it (an Upload's
  -- deletion or reprocessing removes its Findings and so their Corrections).
  constraint finding_corrections_finding_fkey foreign key (finding_id, patient_id)
    references public.findings (id, patient_id) on delete cascade
);

create index finding_corrections_finding
  on public.finding_corrections (finding_id, field, corrected_at desc);

-- The server fills `original_value` (what was printed) and `corrected_at`, and refuses a field
-- of the other kind of Finding or a deleted Finding. Runs as the caller: their own Finding must
-- be visible to them.
create function public.finding_correction_fill()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  f public.findings;
begin
  select * into f from public.findings
    where id = new.finding_id and patient_id = new.patient_id and deleted_at is null;
  if not found then
    raise exception 'finding_not_found' using errcode = 'P0002';
  end if;
  if (f.kind = 'test' and new.field not in
        ('test_as_printed', 'value_as_printed', 'unit', 'range_as_printed'))
     or (f.kind = 'medication' and new.field not in
        ('name_as_printed', 'dose', 'frequency', 'duration', 'instructions')) then
    raise exception 'field_not_correctable' using errcode = '22023';
  end if;
  new.original_value := case new.field
    when 'test_as_printed' then f.test_as_printed
    when 'value_as_printed' then f.value_as_printed
    when 'unit' then f.unit
    when 'range_as_printed' then f.range_as_printed
    when 'name_as_printed' then f.name_as_printed
    when 'dose' then f.dose
    when 'frequency' then f.frequency
    when 'duration' then f.duration
    when 'instructions' then f.instructions
  end;
  new.corrected_value := btrim(new.corrected_value);
  new.corrected_at := now();
  return new;
end;
$$;

revoke all on function public.finding_correction_fill() from public, anon, authenticated;

create trigger finding_corrections_fill
  before insert on public.finding_corrections
  for each row execute function public.finding_correction_fill();

-- Corrections are append-only: the history of what the Patient changed is kept.
alter table public.finding_corrections enable row level security;
revoke all on public.finding_corrections from anon, authenticated, service_role;

grant select on public.finding_corrections to authenticated;
grant insert (finding_id, patient_id, field, corrected_value)
  on public.finding_corrections to authenticated;

create policy "own corrections: read" on public.finding_corrections
  for select to authenticated
  using (patient_id = (select auth.uid()));

create policy "own corrections: a consented patient corrects" on public.finding_corrections
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and public.has_current_consent());

-- A Doctor with an active Access grant sees the correction marks (spec #23 §6.6, story 20).
create policy "corrections: a doctor with an active grant" on public.finding_corrections
  for select to authenticated
  using (public.has_active_grant(patient_id));

-- The latest Correction of each field of each Finding: what every record view (the Patient's,
-- a Doctor's, a Share link's) shows. Invoker rights, so the caller's RLS applies; a SECURITY
-- DEFINER function (Share link) reads it as its owner.
create view public.finding_latest_corrections
with (security_invoker = true) as
select distinct on (finding_id, field)
  id, finding_id, patient_id, field, original_value, corrected_value, corrected_at
from public.finding_corrections
order by finding_id, field, corrected_at desc, id desc;

revoke all on public.finding_latest_corrections from anon, authenticated, service_role;
grant select on public.finding_latest_corrections to authenticated;

-- Deleting a Finding: the Patient sets `deleted_at` on their own live Finding, once. Nothing
-- else about a Finding is ever updated by a Patient.
grant update (deleted_at) on public.findings to authenticated;

create policy "own findings: delete" on public.findings
  for update to authenticated
  using (patient_id = (select auth.uid()) and deleted_at is null)
  with check (
    patient_id = (select auth.uid()) and deleted_at is not null and deleted_at <= now()
  );
