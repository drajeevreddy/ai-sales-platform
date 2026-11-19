#!/usr/bin/env bash
# Restore a pg_dump custom-format backup into an EXPLICIT target database.
# The source DATABASE_URL is never a valid target by default: an empty or
# missing TARGET_DATABASE_URL is rejected, and interactive use requires typing
# the target database name. Set CONFIRM_RESTORE=1 only for scripted drills.
#
# Usage:
#   RESTORE_FILE=backups/ai_sales_....dump \
#     TARGET_DATABASE_URL=postgresql://app_owner:...@host:5432/ai_sales_restore \
#     pnpm --filter @platform/db db:restore
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

if [[ -z "${RESTORE_FILE:-}" || -z "${TARGET_DATABASE_URL:-}" ]]; then
  echo "RESTORE_FILE and TARGET_DATABASE_URL are both required" >&2
  exit 1
fi
if [[ ! -f "$RESTORE_FILE" ]]; then
  echo "Backup file not found: $RESTORE_FILE" >&2
  exit 1
fi
if ! command -v pg_restore >/dev/null 2>&1; then
  echo "pg_restore is required (install postgresql-client)" >&2
  exit 1
fi

target_name="${TARGET_DATABASE_URL##*/}"
target_name="${target_name%%\?*}"
if [[ -z "$target_name" || "$target_name" == "postgres" ]]; then
  echo "Refusing to restore into the maintenance database" >&2
  exit 1
fi

# Refuse to overwrite the live database even if someone passes it explicitly.
live_url="${DATABASE_URL:-}"
if [[ -f "$ROOT_DIR/.env" && -z "$live_url" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
  live_url="${DATABASE_URL:-}"
fi
if [[ -n "$live_url" && "${live_url%%\?*}" == "${TARGET_DATABASE_URL%%\?*}" ]]; then
  echo "Refusing to restore into DATABASE_URL (the live source database)" >&2
  exit 1
fi

if [[ "${CONFIRM_RESTORE:-0}" != "1" ]]; then
  echo "This will DROP and recreate all objects in database '$target_name'." >&2
  read -r -p "Type the database name to continue: " answer
  if [[ "$answer" != "$target_name" ]]; then
    echo "Confirmation did not match; nothing was restored" >&2
    exit 1
  fi
fi

echo "==> Restoring ${RESTORE_FILE##*/} into '$target_name'..."
pg_restore \
  --dbname="${TARGET_DATABASE_URL%%\?*}" \
  --clean --if-exists --no-owner --no-privileges \
  --single-transaction --exit-on-error \
  "$RESTORE_FILE"

echo "==> Restore complete."
echo "==> Next: run migrations status and the verification queries (docs/deployment.md)."
