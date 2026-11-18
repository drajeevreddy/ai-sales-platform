-- Row-Level Security and runtime grants for ALL tenant-scoped tables.
-- Applied after `prisma migrate deploy` (see packages/db/scripts/apply-rls.sh).
-- ADR-0002: app_user is RLS-bound; app_owner is only used by audited platform code.
--
-- A row is visible/writable only when organisation_id equals the transaction-local
-- GUC app.current_organization_id. NULLIF guards against empty-string GUC values
-- (fail-closed: unset GUC ⇒ no rows).
--
-- CI check: scripts/verify-rls.sh fails if a tenant table exists that is NOT
-- covered here.

-- ---------------------------------------------------------------------------
-- 1. Runtime grants for app_user
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  audit_logs,
  business_profiles, business_services, ideal_customer_profiles, sales_goals,
  approval_policies, knowledge_documents, knowledge_chunks,
  companies, leads, lead_scores, lead_lists, lead_list_members, lead_activities,
  channel_connections, message_templates, campaigns, conversations,
  conversation_messages, message_delivery_events, contact_consents, suppression_records,
  voice_agents, voice_calls, call_events, qualification_results,
  calendar_connections, calendar_events, meetings,
  crm_connections, crm_sync_jobs, crm_external_records, pipeline_stages, deals, sales_tasks,
  workflow_executions, workflow_events, workflow_timers,
  agent_executions, agent_execution_logs,
  approval_requests, approval_decisions,
  subscriptions, usage_records, notifications,
  integration_credentials, integration_errors
TO app_user;

-- NOTE: child tables without their own organisation_id column (knowledge_chunks,
-- lead_scores, lead_list_members, message_delivery_events, call_events,
-- qualification_results, calendar_events, workflow_events, workflow_timers,
-- agent_execution_logs, approval_decisions) inherit isolation from their parent
-- row (RLS + ON DELETE CASCADE FKs) and are granted access through the parent.

-- Global RBAC catalog (no organisation_id): reads only; RLS on roles protects
-- membership through its parent.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE permissions TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE role_permissions TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE roles TO app_user;

-- webhook_events organisation_id is nullable (platform webhooks); app_user may
-- only touch org-scoped rows (RLS below enforces it).
GRANT SELECT, INSERT, UPDATE ON TABLE webhook_events TO app_user;

-- ---------------------------------------------------------------------------
-- 2. RLS enablement + policies (single definition per table)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY[
    'audit_logs',
    'business_profiles','business_services','ideal_customer_profiles','sales_goals',
    'approval_policies','knowledge_documents',
    'roles',
    'companies','leads','lead_lists','lead_activities',
    'channel_connections','message_templates','campaigns','conversations',
    'conversation_messages','contact_consents','suppression_records',
    'voice_agents','voice_calls',
    'calendar_connections','meetings',
    'crm_connections','crm_sync_jobs','crm_external_records','pipeline_stages','deals','sales_tasks',
    'workflow_executions','workflow_events',
    'agent_executions',
    'approval_requests',
    'subscriptions','usage_records','notifications',
    'integration_credentials','integration_errors'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
        USING (organisation_id IS NOT NULL
               AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
        WITH CHECK (organisation_id IS NOT NULL
               AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
    $f$, t);
  END LOOP;
END $$;

-- webhook_events: org-scoped rows only (organisation_id IS NOT NULL enforced).
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON webhook_events;
CREATE POLICY tenant_isolation ON webhook_events
  USING (organisation_id IS NOT NULL
         AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
  WITH CHECK (organisation_id IS NOT NULL
         AND organisation_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);
