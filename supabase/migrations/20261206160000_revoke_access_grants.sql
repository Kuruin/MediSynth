-- Revoking Access grants (spec #23 story 18, ticket #44).
--
-- The Patient sets `revoked_at` on one of their own active grants. It is the only column anyone
-- may update, so a Doctor can never extend a grant (no update on `expires_at`), and the policy
-- matches only the Patient's own rows, so a Doctor cannot revoke one either. A revoked grant
-- stays revoked: the policy only matches rows with `revoked_at is null`, and the new value must
-- be set and not in the future. `has_active_grant` already treats a revoked grant as inactive,
-- so the Doctor loses access on their next request.

grant update (revoked_at) on public.access_grants to authenticated;

create policy "access grants: the patient revokes their own" on public.access_grants
  for update to authenticated
  using (patient_id = (select auth.uid()) and revoked_at is null)
  with check (
    patient_id = (select auth.uid())
    and revoked_at is not null
    and revoked_at <= now()
  );
