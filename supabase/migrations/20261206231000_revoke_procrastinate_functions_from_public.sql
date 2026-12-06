-- procrastinate's functions were created with Postgres' default `execute` to PUBLIC, so anon and
-- authenticated held it (unusable today only because they lack usage on the schema). Take it
-- away: the worker has its own explicit grant (20261206140200_upload_processing.sql), and the
-- API queues jobs only through SECURITY DEFINER functions owned by postgres.
revoke execute on all functions in schema procrastinate from public, anon, authenticated;
alter default privileges in schema procrastinate revoke execute on functions from public;
