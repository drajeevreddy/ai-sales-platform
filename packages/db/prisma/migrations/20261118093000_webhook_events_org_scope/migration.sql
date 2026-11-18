-- Webhook dedupe becomes per-organisation: (organisation_id, source, external_id).
-- Platform-level events (organisation_id IS NULL) keep dedupe via the composite
-- index with NULLs distinct (Postgres treats NULLs as distinct in unique indexes).

-- Remove duplicates that would break the new unique index, keeping the newest row.
DELETE FROM "webhook_events" a
USING "webhook_events" b
WHERE a.id <> b.id
  AND a.organisation_id IS NOT DISTINCT FROM b.organisation_id
  AND a.source = b.source
  AND a.external_id IS NOT DISTINCT FROM b.external_id
  AND (a.received_at < b.received_at OR (a.received_at = b.received_at AND a.id < b.id));

DROP INDEX IF EXISTS "webhook_events_source_external_id_key";
CREATE UNIQUE INDEX "webhook_events_organisation_id_source_external_id_key" ON "webhook_events"("organisation_id", "source", "external_id");
