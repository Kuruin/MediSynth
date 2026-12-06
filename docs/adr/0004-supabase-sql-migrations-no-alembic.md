# Supabase SQL migrations are the only source of schema truth

Schema, roles, row-level security policies and Storage rules all live in plain SQL migrations under `supabase/migrations/`, applied with the Supabase CLI. SQLAlchemy 2 is used for queries only, and **there is no Alembic**, even though SQLAlchemy projects usually pair with it. Two migration systems on one database would conflict. Alembic's autogenerate does not understand RLS policies, and the policies are the security core, so they belong in reviewed SQL. Decided in [Backend language](https://github.com/Kuruin/MediSynth/issues/7).
