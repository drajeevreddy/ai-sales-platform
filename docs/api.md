# API

Base URL: `/api/v1` — full working contract: [`api-contract-v1.md`](./api-contract-v1.md)
Swagger UI: `http://localhost:4000/docs` (OpenAPI generated from controllers/DTOs).

Conventions:
- Auth via httpOnly cookies (web proxies `/api/v1` through Next.js → same-origin) or `Authorization: Bearer`.
- Org context via `X-Organisation-Id` (validated against membership server-side on every request).
- Success envelope `{ "data": ... }`; errors `{ statusCode, message, code?, details? }`.
- Pagination `{ items, total, page, pageSize, pageCount }`.
- Idempotency: `Idempotency-Key` header on side-effecting sends; webhook dedupe by `(source, external_id)`.
- Rate limits: 300/min/IP global; 20/min auth; 600/min webhooks.
- Permissions per endpoint documented inline in controllers (`@RequirePermissions`).

## Authentication & account
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | Creates user (+ organisation when `organisationName` given) |
| POST | `/auth/login` | Sets cookies, or returns `{ mfaRequired, challengeToken }` |
| POST | `/auth/mfa/login` | Completes login with TOTP or a recovery code (challenge is single-use) |
| POST | `/auth/mfa/enroll` / `enable` / `disable` | TOTP lifecycle; `enable` returns recovery codes once |
| POST | `/auth/password/change` | Current password required; other sessions revoked |
| POST | `/auth/password-reset/request` / `confirm` | Hashed single-use token, 30-minute TTL |
| POST | `/auth/account/delete` | Anonymises the account; ownership must be transferred first |
| GET | `/auth/me` | User, `mfaEnabled`, memberships (+ custom-role permission overrides) |

## RBAC, data rights, real-time
| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET/POST | `/organisations/current/roles` | `settings:read` / `settings:manage` | Custom roles |
| PATCH/DELETE | `/organisations/current/roles/:id` | `settings:manage` | Update / delete (blocked while assigned) |
| POST | `/organisations/current/roles/assign/:memberId` | `members:manage` | Assign or clear a custom role |
| GET | `/organisations/current/export` | `org:read` | JSON archive; secrets excluded |
| POST/DELETE | `/organisations/current/deletion-request` | `org:manage` | OWNER, slug confirmation, 14-day grace |
| GET | `/events/stream?organisationId=` | cookie auth | Server-Sent Events; membership re-validated |
| GET | `/metrics` | `METRICS_TOKEN` | Prometheus text exposition |

Events are invalidation hints (`notification.created`, `approval.created`,
`approval.decided`, `workflow.updated`, …) plus a `ping` heartbeat every 25s.
