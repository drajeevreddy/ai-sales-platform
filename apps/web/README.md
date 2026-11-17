# Web (`apps/web`)

Next.js 15 (App Router) + React 19 + TypeScript strict frontend for the
AI Sales Platform. All data comes from the backend API — there are no mock or
demo numbers anywhere in the UI.

## Running

```bash
pnpm install          # from the repo root
pnpm --filter web dev # http://localhost:3000
```

The Next.js rewrite in `next.config.ts` proxies `/api/v1/*` to the NestJS API
at `http://localhost:4000` (override with `API_ORIGIN`). Because the proxy is
same-origin, httpOnly auth cookies just work — no CORS, no token storage in JS.

## Implemented pages

| Route | What it does | Key endpoints |
| --- | --- | --- |
| `/login`, `/register` | Auth with zod validation, server error states | `POST /auth/login`, `POST /auth/register` |
| `/onboarding` | Multi-step setup: create org (when needed) → business profile → ICP → goals → approval policies → complete | `POST /organisations`, `PUT /business/*`, `POST /business/onboarding/complete` |
| `/` (Overview) | Org metrics, activity timeseries, lead funnel, pending approvals, active workflows | `/analytics/overview`, `/analytics/timeseries`, `/approvals`, `/workflows` |
| `/agents` | Four agent cards with enable/disable + manual run (audited) | `GET /agents`, `POST /agents/:type/enable\|disable\|run` |
| `/leads`, `/leads/[id]` | Filterable lead table, CSV import/export; detail with score breakdown, activities, qualify, assign, add-to-list, start funnel | `/leads*`, `/lead-lists*`, `/workflows/lead-funnel/start` |
| `/campaigns` | Campaign table with launch/pause/resume/cancel + stats dialog; template management; 3-step create wizard | `/campaigns*`, `/templates*` |
| `/conversations` | Unified inbox: filterable list + thread pane, reply, close, handoff | `/conversations*` |
| `/voice-calls`, `/voice-calls/[id]` | Calls table, new call, voice-agent settings; detail with events, qualification, transcript, handoff | `/calls*`, `/voice-agent` |
| `/calendar` | Week view of availability slots + meetings, book meeting dialog | `/calendar/availability`, `/meetings` |
| `/crm` | Tabs: deals (stage editing), tasks, connections, sync jobs | `/deals`, `/tasks`, `/crm/*` |
| `/workflows`, `/workflows/[id]` | Execution list with filters; detail timeline, timers, pause/resume/cancel, manual tick | `/workflows*` |
| `/approvals` | Approvals inbox (pending/decided), approve/reject with comment, decision history | `/approvals*` |
| `/analytics` | Stat cards + recharts timeseries + funnel + pipeline breakdown | `/analytics/*` |
| `/integrations` | Provider cards with status, configure dialog (encrypted secrets), test, explicit sandbox switch | `/integrations*` |
| `/team` | Members with role editing, removal; invitations | `/organisations/current/members`, `/organisations/current/invitations` |
| `/billing` | Current plan, usage bars, sandbox plan checkout (labelled) | `/billing/*` |
| `/settings` | Tabs: business profile, ICP (weights must sum to 100), goals, services, approval policies, knowledge upload | `/business/*` |
| `/audit` | Paginated audit log (requires `audit:read`) | `/organisations/current/audit-logs` |

## How auth works

- `POST /auth/login` and `/auth/register` set httpOnly cookies (proxied
  same-origin). No token is ever stored in the browser.
- The `(app)` route-group layout gates rendering on `GET /auth/me`
  (TanStack Query). Invalid/expired sessions are redirected to `/login`.
- The typed client (`src/lib/api.ts`) retries every 401 once after
  `POST /auth/refresh`; if that still fails it redirects to
  `/login?reason=unauthenticated`.

## How organisation switching works

- `/auth/me` returns the user's memberships; the topbar org switcher lists
  exactly those (never a fabricated list).
- The selected org id lives in a Zustand store persisted to
  `localStorage` (`platform.selected-org`) and is attached as the
  `X-Organisation-Id` header on every org-scoped request by `src/lib/api.ts`.
- Membership is always re-validated server-side; the stored id is convenience
  only. On switch, all cached queries are cleared so no cross-tenant data lingers.
- If the selected org is not among the memberships (or there is none), the app
  falls back to the first membership or to `/onboarding`.

## Permissions

`src/lib/permissions.ts` mirrors `@platform/config` RBAC (OWNER / ADMIN /
MEMBER / VIEWER). Buttons for actions the role can't perform are disabled with
a `title` tooltip explaining why. The server always re-checks.

## Verification

```bash
pnpm --filter web lint      # eslint, 0 problems
pnpm --filter web build     # next build incl. type check
pnpm lint                   # repo-root lint (web contributes no errors)
```

`scripts/normalize-next-env.mjs` runs after `next build`: Next 15.5 generates
`next-env.d.ts` with a `/// <reference path=...>` directive, which the
repo-root ESLint config (`--ext .ts`, `triple-slash-reference`) rejects. The
script rewrites it to an equivalent `import "./.next/types/routes.d.ts";`.
`next dev` regenerates the file again — re-run `pnpm --filter web build` before
a root lint if you used dev mode.

## Notes / known contract gaps

- `GET /business` fields for the profile object are consumed as documented in
  `docs/api-contract-v1.md`; if the API adds/removes fields, update
  `src/lib/types.ts` (single source of web-side API types).
- `followUps` on `POST /campaigns` is sent as a plain count (number); the
  contract does not fix its shape.
- Integration configuration exposes a generic secret key/value pair plus an
  optional JSON config; provider-specific field names are not fixed in the
  contract.
