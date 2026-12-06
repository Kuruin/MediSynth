-- Local development only: runs after migrations on `supabase start` (fresh volume) and
-- `supabase db reset`. Never applied to a hosted project.

-- Dev-only password for the API's connecting role (see migrations/*_api_role.sql).
alter role medisynth_api with password 'medisynth-api-local';

-- Dev-only password for the worker's connecting role (see migrations/*_upload_processing.sql).
alter role medisynth_worker with password 'medisynth-worker-local';
