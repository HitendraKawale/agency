#!/bin/sh
# pnpm blank:prod <command>: the control CLI against production. Production's variables are pulled into a
# temporary file, loaded after .env.local so they win (DATABASE_URL above all; `vercel env run` lets
# .env.local override them, which pointed this at the local database), and deleted on exit. Values marked
# sensitive in Vercel can't be pulled, so commands that need one (sign-in-link) don't work against production.
set -eu
env_file=$(mktemp "${TMPDIR:-/tmp}/blank-prod.XXXXXX")
trap 'rm -f "$env_file"' EXIT INT TERM
vercel env pull "$env_file" --environment=production --yes >/dev/null 2>&1
node --import tsx --disable-warning=DEP0205 --env-file-if-exists=.env.local --env-file="$env_file" bin/blank.ts "$@"
