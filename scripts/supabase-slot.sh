#!/usr/bin/env bash
# Print exports that point the Supabase CLI (and the API tests) at local stack slot N.
#
#   eval "$(scripts/supabase-slot.sh 2)"   # then: npx supabase start / db reset / stop
#
# Slot 0 is the default stack (project "medisynth", ports 54320-54324). Slot N uses project
# "medisynth-N" and ports 54320+100N .. 54324+100N, so several git worktrees can each run
# their own stack (and their own migrations) side by side. The API tests find the right stack
# through `supabase status`, which reads these same variables.
set -euo pipefail

slot="${1:-0}"
if ! [[ "$slot" =~ ^[0-9]+$ ]] || (( slot > 9 )); then
  echo "usage: $0 <slot 0-9>" >&2
  exit 1
fi

offset=$(( slot * 100 ))
if (( slot == 0 )); then
  echo "export SUPABASE_PROJECT_ID=medisynth"
else
  echo "export SUPABASE_PROJECT_ID=medisynth-${slot}"
fi
echo "export SUPABASE_DB_SHADOW_PORT=$(( 54320 + offset ))"
echo "export SUPABASE_API_PORT=$(( 54321 + offset ))"
echo "export SUPABASE_DB_PORT=$(( 54322 + offset ))"
echo "export SUPABASE_LOCAL_SMTP_PORT=$(( 54324 + offset ))"
