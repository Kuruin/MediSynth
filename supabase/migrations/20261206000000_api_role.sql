-- The role the API connects as (spec §5, ADR 0003).
--
-- It can only act as a user: each transaction runs `set local role authenticated` (or `anon`)
-- plus the verified JWT claims, so row-level security applies to every query.
-- It has no BYPASSRLS and is not a member of service_role or postgres, so it cannot escape RLS.
-- NOINHERIT: connected but not yet switched, it holds none of authenticated's privileges.
--
-- Its password is not set here. Locally supabase/seed.sql sets a dev-only one; in a hosted
-- project set it once by hand and keep it in Secret Manager.
create role medisynth_api with login noinherit nobypassrls nocreatedb nocreaterole;

grant authenticated to medisynth_api;
grant anon to medisynth_api;
