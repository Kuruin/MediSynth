# Local Supabase

`supabase/migrations/` is the only source of schema, roles, RLS policies and Storage rules
([ADR 0004](../docs/adr/0004-supabase-sql-migrations-no-alembic.md)). The Supabase CLI is pinned
in the root `package.json`; run it with `npx supabase` from the repo root (after `npm install`).

```sh
npx supabase start      # first run pulls images; applies migrations + seed.sql to an empty DB
npx supabase db reset   # re-apply every migration from empty, then seed.sql
npx supabase status     # URLs and local keys
npx supabase stop
```

Studio, realtime, edge functions and analytics are turned off in `config.jsonc` to keep the
stack light. `seed.sql` is local only (it sets the dev password of the API's `medisynth_api`
role); it never runs against a hosted project.

## Sign-in email

Login is email-only ([ADR 0007](../docs/adr/0007-email-only-login.md)). `templates/sign_in.html`
sends both a 6-digit code and a magic link (PKCE, so the link works only in the browser that
asked; the code works anywhere), valid for 10 minutes. Locally every email lands in Mailpit at
http://127.0.0.1:54324. Hosted projects need the same template and redirect URLs set in the
dashboard.

## Adding a migration

```sh
npx supabase migration new <what_it_does>   # creates migrations/<timestamp>_<what_it_does>.sql
npx supabase db reset                       # prove it applies cleanly from empty
```

Every new `public` table needs `enable row level security`, explicit policies, and RLS tests
(spec §6.6). Never edit a migration that has reached `stage`; add a new one.

### Publishing a new terms version

Add a migration that inserts a `terms_versions` row (`version` like `2027-01-15`, a
`published_at`, and `text_url`, a path in the web app such as `/terms`). Once `published_at`
has passed it is the current version (`public.current_terms_version()`), and every Patient must
accept it again before the API lets them touch records.

### The Access log

`access_log` is append-only for every role: a trigger refuses `update`, `delete` and `truncate`,
even for `postgres`. Rows hold IDs and action names only (check constraints list the allowed
`action` and `target_type` values, so a new action needs a migration). Test runs leave their
rows behind; they belong to deleted test users.

## Several worktrees on one machine

Test data is isolated per run (each run creates its own users), so worktrees can share the
default stack **as long as they have the same migrations**. A `db reset` from one worktree
replaces the schema every other worktree sees, so a branch that adds migrations should run its
own stack in a separate slot:

```sh
eval "$(scripts/supabase-slot.sh 3)"   # project medisynth-3, ports 54620-54624
npx supabase start
cd apps/api && uv run pytest             # same shell: the tests follow the slot
```

The variables only last for that shell. `npx supabase stop` with the same variables stops that
slot's stack. Each stack takes about 400 MB of RAM.
