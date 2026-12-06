#!/usr/bin/env bash
# Regenerate the web app's API types from the FastAPI schema (spec §7).
#
#   scripts/api-types.sh           # write apps/main/lib/api/openapi.json and schema.ts
#   scripts/api-types.sh --check   # fail if the committed files differ from the API (CI)
#
# Needs uv (apps/api) and `npm install` at the repo root. Run from anywhere.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/apps/main/lib/api"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

(cd "$root/apps/api" && uv run --quiet python -m medisynth.api.openapi) > "$tmp/openapi.json"
(cd "$root/apps/main" && npx --no-install openapi-typescript "$tmp/openapi.json" \
  --output "$tmp/schema.ts" --silent)

if [[ "${1:-}" == "--check" ]]; then
  status=0
  for f in openapi.json schema.ts; do
    if ! diff -u --strip-trailing-cr "$out/$f" "$tmp/$f"; then
      status=1
    fi
  done
  if (( status != 0 )); then
    echo "API types are out of date: run scripts/api-types.sh and commit the result." >&2
  fi
  exit "$status"
fi

mkdir -p "$out"
cp "$tmp/openapi.json" "$tmp/schema.ts" "$out/"
echo "Wrote $out/openapi.json and $out/schema.ts"
