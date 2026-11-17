#!/usr/bin/env bash
# CI check (TASKS.md): fails if a tenant-owned table (organisation_id NOT NULL)
# is missing from rls.sql's coverage, or lacks RLS/policy.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -z "${DATABASE_URL:-}" && -f "$SCRIPT_DIR/../.env" ]]; then
  set -a; source "$SCRIPT_DIR/../.env"; set +a
fi
URL="${DATABASE_RLS_URL:-${DATABASE_URL:?DATABASE_URL must be set}}"
URL="${URL%%\?*}"

PSQL="psql"
if ! command -v psql >/dev/null 2>&1; then
  PSQL="docker compose -f $(dirname "$SCRIPT_DIR")/../../docker-compose.yml exec -T postgres psql"
fi

QUERY="
-- Tables that carry organisation_id (tenant-owned)
WITH tenant_tables AS (
  SELECT c.relname AS table_name
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'organisation_id'
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    -- Platform-managed tables: organisation lifecycle, identity, sessions.
    -- Accessed only through the audited platform client (ADR-0002).
    AND c.relname NOT IN ('organisations','organisation_members','users','sessions','invitations','_prisma_migrations')
),
rls_tables AS (
  SELECT tablename AS table_name FROM pg_tables
  WHERE schemaname = 'public' AND rowsecurity = true
),
policed AS (
  SELECT tablename AS table_name FROM pg_policies
  WHERE schemaname = 'public' AND policyname = 'tenant_isolation'
)
SELECT t.table_name,
       CASE WHEN r.table_name IS NULL THEN 'no_rls' ELSE 'ok' END AS rls_status,
       CASE WHEN p.table_name IS NULL THEN 'no_policy' ELSE 'ok' END AS policy_status
FROM tenant_tables t
LEFT JOIN rls_tables r USING (table_name)
LEFT JOIN policed p USING (table_name)
ORDER BY 1;
"

OUT=$($PSQL "$URL" -t -A -F '|' -c "$QUERY")
FAIL=0
echo "$OUT" | while IFS='|' read -r table rls policy; do
  [[ -z "$table" ]] && continue
  if [[ "$rls" != "ok" || "$policy" != "ok" ]]; then
    echo "FAIL: $table rls=$rls policy=$policy"
    exit 1
  fi
done
echo "$OUT" | awk -F'|' '{print "  ok:", $1}'
echo "RLS coverage OK ($(echo "$OUT" | grep -c .) tenant tables)"
