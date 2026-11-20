# Web QA checklist (live deployment)

Executed against the AWS deployment on 2026-11-20 after the ChunkLoadError and
runtime-TypeError fixes. Browser: headless Chromium via `agent-browser`, using
an SSH tunnel to the live nginx (`localhost:18080 → EC2:80`) because the browser
tool refuses non-loopback targets. An init script captured `window.onerror` and
`unhandledrejection` on every navigation; network requests were checked for
4xx/5xx. Result: **0 JavaScript errors, 0 failed requests on all routes**.

## Routes — all verified 200 with no JS errors

| Area | Paths |
| --- | --- |
| Pipeline | `/dashboard`, `/leads`, `/agents`, `/workflows`, `/approvals` |
| Engagement | `/campaigns`, `/conversations`, `/voice-calls`, `/calendar` |
| Records | `/crm`, `/analytics` |
| Workspace | `/integrations`, `/team`, `/billing`, `/settings`, `/audit` |
| Detail pages | `/leads/:id`, `/voice-calls/:id`, `/workflows/:id` |
| Other | `/onboarding`, `/forgot-password`, `/reset-password` (forms render) |

## Interactions — verified

- Login via "Use the demo account"; org auto-selected; Live (SSE) indicator connects.
- Settings tabs: profile, ICP, goals, services, approval policies, knowledge, **security** (MFA/password/export/danger zone).
- Team: invite-member dialog and new-custom-role dialog open/close cleanly.
- Topbar: organisation switcher, account menu, dark/light theme toggle.
- Reload/navigation between every route (no stale-chunk 404s after the deploy-kit restart fix).
- `/favicon.ico` is no longer requested; the app serves `/icon.svg`.

## Defects found and fixed during this pass

1. `/agents` crashed with `.map is not a function`: `/leads` returns a
   `Paginated` envelope, but the page treated it as an array. Now uses
   `data.items`.
2. `/leads/:id` crashed on `scoreBreakdown.length`: the API returns score
   records (`scores[0].breakdown`, a factor→points map). The page now derives
   the breakdown from those records.
3. `/voice-calls/:id` crashed rendering an object as a React child:
   API uses `callEvents` / `qualificationResults` and event `detail` can be a
   JSON object. The page normalises those fields and renders details through
   `toDisplayText`.
4. `/workflows/:id` crashed for the same object-as-child reason; event fields
   (`type`, `step`, `createdAt`) and timer fields (`fireAt`, `payload`) now
   match the API.
5. Dashboard/analytics showed e.g. "5000% reply rate": API rate fields are
   already percentages; `formatPercent` no longer multiplies by 100.
6. Numeric query parameters were only coerced on `/leads`; `/calls`,
   `/workflows`, `/approvals`, `/conversations`, `/crm/sync-jobs`, `/meetings`
   and the audit-list endpoint returned 400 for `?page=1&pageSize=5`. Added
   `@Type(() => Number)` across those DTOs plus `pagination.e2e-spec.ts`.
7. Missing favicon → added `src/app/icon.svg`.

## Re-running the check

Start a tunnel to the instance, then with `agent-browser` (or any browser with
a console):

```bash
ssh -N -L 18080:localhost:80 -i infrastructure/deployment/aws/.aisales-deploy.pem \
  ec2-user@15.252.19.104
agent-browser open http://localhost:18080/login
# use the demo account button, then navigate the routes above; watch
# `agent-browser errors`, `agent-browser console` and `network requests`.
```

For a code change, repeat after each `bash deploy-app.sh` — the kit now
restarts both services and verifies build artifacts before starting them.
