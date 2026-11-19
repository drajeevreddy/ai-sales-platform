# Secret rotation runbook

All secrets live in the server environment / secret manager, never in the
repository. See `.env.example` for the catalogue. Rotations are audited at the
application level where the secret affects sessions or vault access.

## General procedure

1. Generate the new value with a CSPRNG (`openssl rand -hex 32` or equivalent).
2. Add it as a **new** version in the secret manager; do not overwrite in place
   until step 4 (allowing rollback).
3. Update the deployment environment (`.env` on the box or SSM parameter), then
   restart the affected service and run readiness + a smoke login.
4. Only after verification, delete the old version.
5. Record what changed, when, and who approved it in the operational log.

## Per-secret impact

| Secret | Rotation procedure | Blast radius |
| --- | --- | --- |
| `JWT_ACCESS_SECRET` | Generate, restart API. Plain sign change (no separate key id yet) invalidates all access tokens → clients refresh once using the refresh token; **also used to derive the MFA challenge key**, so any in-flight MFA login must restart. | Brief 401 spike; automatic refresh recovers sessions. |
| `JWT_REFRESH_SECRET` | Generate, restart API. All existing refresh sessions become unverifiable → every user must sign in again. Announce a maintenance window. | Global logout. |
| `CREDENTIAL_ENCRYPTION_KEY` | **Cannot be rotated in place with the current vault design** — existing rows would be undecryptable. Re-encrypt all `integration_credentials` rows under a new key before switching (migration tool pending, tracked in TASKS.md). | Loss of all provider credentials if done incorrectly. |
| `DATABASE_URL` / `DATABASE_TENANT_URL` | Rotate the Postgres role password, update both URLs, restart API/worker/scripts. Use `pg_isready` and `/health/ready` to verify both roles. | API outage while stale; no data loss. |
| `METRICS_TOKEN` | Generate, update API + Prometheus credentials file, reload Prometheus. | Scrape failures only. |
| `RAZORPAY_*`, voice/CRM/email keys | Rotate at the provider first, update the vault entry through the integrations API, then run the provider's `test` action. | Provider-specific outage; sandbox fallback stays labelled. |
| `APP_BASE_URL` | Not a secret; update when the public hostname changes so provider webhooks point at the new URL. | Missed webhook callbacks until updated at the provider. |

## Emergency compromise

1. Revoke the affected credential at the provider (if applicable).
2. For session/token compromise, call the user-sessions revocation path (logout
   everywhere) and rotate the JWT secrets; reuse detection already revokes all
   sessions of a user when a rotated refresh token is replayed.
3. Search structured access logs by `requestId` and `userId` for the affected
   window; preserve the logs before truncation.
4. Write an incident note with timeline, impact, and follow-up actions.
