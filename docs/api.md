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
