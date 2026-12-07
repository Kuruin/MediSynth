-- Patient summaries (GLOSSARY): a plain-language explanation of each Report, in English, Hindi
-- and Marathi, written by the extractor with the Report. All three or none, so the report
-- page's language switch never offers an empty language. They live on `reports`, so the
-- existing policies (the Patient's own, a Doctor's active grant, the worker's replace) and
-- `on delete cascade` cover them without new grants.

alter table public.reports
  add column summary_en text,
  add column summary_hi text,
  add column summary_mr text,
  add constraint reports_patient_summary_complete check (
    (summary_en is null and summary_hi is null and summary_mr is null)
    or (summary_en is not null and summary_hi is not null and summary_mr is not null)
  );
