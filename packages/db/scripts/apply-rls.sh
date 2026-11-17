#!/usr/bin/env bash
# Applies RLS policies + grants to the database pointed at by DATABASE_RLS_URL
# (falls back to DATABASE_URL). Idempotent.
set -euo pipefail

# Load .env (symlinked to the repo root) if pnpm didn't already.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -z "${DATABASE_URL:-}" && -f "$SCRIPT_DIR/../.env" ]]; then
  set -a
  source "$SCRIPT_DIR/../.env"
  set +a
fi

# Strip Prisma-only query params (?schema=...) that psql rejects.
URL="${DATABASE_RLS_URL:-${DATABASE_URL:?DATABASE_URL must be set}}"
URL="${URL%%\?*}"

# Prefer psql if present, otherwise fall back to docker exec into the compose postgres.
if command -v psql >/dev/null 2>&1; then
  psql "$URL" -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../prisma/sql/rls.sql"
else
  echo "psql not found; running through docker compose postgres container"
  docker compose -f "$(dirname "$0")/../../../docker-compose.yml" exec -T postgres \
    psql "$URL" -v ON_ERROR_STOP=1 \
    < "$(dirname "$0")/../prisma/sql/rls.sql"
fi
echo "RLS applied successfully"
