-- A Doctor reads a granted record (spec #23 story 20, §6.6; ticket #43).
--
-- A Doctor selects a Patient's Uploads, Reports and Findings only while they hold an active
-- Access grant from that Patient (`public.has_active_grant`, from the Access ticket; `patients`
-- already has its own grant policy). No insert, update or delete: the existing grants and
-- policies give a Doctor no write path on any record table.
--
-- Original files: no Storage policy for Doctors. The API checks the grant (by reading the
-- Upload through these policies as the Doctor), signs a 5-minute URL with the secret key and
-- writes `file.view` in the same request, so a Doctor can't list or fetch objects from Storage
-- directly, unlogged.

create policy "uploads: a doctor with an active grant" on public.uploads
  for select to authenticated
  using (public.has_active_grant(patient_id));

create policy "reports: a doctor with an active grant" on public.reports
  for select to authenticated
  using (public.has_active_grant(patient_id));

create policy "findings: a doctor with an active grant" on public.findings
  for select to authenticated
  using (public.has_active_grant(patient_id));
