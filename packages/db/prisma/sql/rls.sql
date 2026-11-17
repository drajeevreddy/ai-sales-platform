-- Row-Level Security and runtime grants for tenant-scoped tables.
-- Applied after `prisma migrate deploy` to the platform and test databases.
-- See ADR-0002: app_user is RLS-bound; app_owner is only used by audited platform code.
--
-- IMPORTANT: every tenant-owned table must be registered in BOTH sections below.

-- ---------------------------------------------------------------------------
-- 1. Runtime grants for app_user (tenant client)
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO app_user;

-- audit_logs (Phase 1 tenant table)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE audit_logs TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- ---------------------------------------------------------------------------
-- 2. RLS policies
--    A row is visible/writable only when organisation_id equals the
--    transaction-local GUC app.current_organization_id. NULLIF guards against
--    the empty-string value some drivers leave for unset GUCs (fail-closed:
--    unset GUC ⇒ no rows).
-- ---------------------------------------------------------------------------

-- audit_logs: org rows are scoped; platform rows (organisation_id IS NULL) are
-- not readable through the tenant client.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON audit_logs;
CREATE POLICY tenant_isolation ON audit_logs
  USING (organisation_id IS NOT NULL
         AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
  WITH CHECK (organisation_id IS NOT NULL
         AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);
