#!/usr/bin/env bash
# Logical backup of the whole platform database (custom pg_dump format).
#
# Usage:
#   pnpm --filter @platform/db db:backup
#   BACKUP_DIR=/var/backups/aisales BACKUP_KEEP=30 pnpm --filter @platform/db db:backup
#
# Requires pg_dump (postgresql-client) and DATABASE_URL (app_owner). The URL is
# never echoed. Backups are kept locally and must be copied to durable/off-site
# storage by the operator (see docs/deployment.md).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

if [[ -z "${DATABASE_URL:-}" && -f "$ROOT_DIR/.env" ]]; then
  # Only load the local dev file if the caller did not provide a URL.
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required (app_owner connection)" >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump is required (install postgresql-client)" >&2
  exit 1
fi

OUT_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
KEEP="${BACKUP_KEEP:-14}"
if ! [[ "$KEEP" =~ ^[0-9]+$ ]] || (( KEEP < 1 )); then
  echo "BACKUP_KEEP must be a positive integer" >&2
  exit 1
fi
mkdir -p "$OUT_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/ai_sales_${STAMP}.dump"
TMP="$FILE.partial"
trap 'rm -f "$TMP"' EXIT

echo "==> Dumping database to ${FILE##*/}..."
pg_dump "${DATABASE_URL%%\?*}" --format=custom --no-owner --no-privileges --file="$TMP"
if [[ ! -s "$TMP" ]]; then
  echo "Backup file is empty — aborting" >&2
  exit 1
fi
mv "$TMP" "$FILE"
trap - EXIT

sha256sum "$FILE" > "$FILE.sha256"
echo "==> Backup complete: $FILE ($(du -h "$FILE" | cut -f1))"
echo "==> Checksum: $(cut -d' ' -f1 < "$FILE.sha256")"

# Retention applies only to files this script created.
mapfile -t DUMPS < <(find "$OUT_DIR" -maxdepth 1 -type f -name 'ai_sales_*.dump' | sort -r)
if (( ${#DUMPS[@]} > KEEP )); then
  for old in "${DUMPS[@]:KEEP}"; do
    rm -f "$old" "$old.sha256"
    echo "==> Removed old backup: ${old##*/}"
  done
fi
