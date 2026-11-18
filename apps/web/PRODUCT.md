# PRODUCT.md — AI Sales Platform

## Product
A multi-tenant AI Sales Automation SaaS. Four specialised agents (Lead Generation,
Outreach, Sales Calling, CRM Integration) run a business's sales funnel under
configurable human approval controls, orchestrated by durable workflows.

## Audience
Indian mid-market B2B companies (robotics, SaaS, manufacturing) — founders, sales
leads, and ops managers who currently run outreach manually. Secondary: the global
SMB market. Desktop-first SaaS experience, mobile-tolerant.

## Surfaces
- **Landing (`/`)** — Persuade. Visitor decides to try the product. Proof comes from
  the product's real mechanism (four agents, approval gates, consent enforcement),
  its real integration targets, and real plan structure. Never fabricated metrics.
- **Dashboard (`/dashboard`, `/leads`, …)** — Operate. Task completion, scanability,
  consistency. Brand lives in precise details.
- **Auth (`/login`, `/register`, `/onboarding`)** — Operate.

## Brand commitments
- Product name: "AI Sales Platform" (working name; copy avoids inventing a brand voice).
- Honesty rule (hard): no fabricated metrics, no fake customers, no invented claims.
  Sandbox capability is labelled. Demo data is labelled.
- Compliance stance is a feature: consent records, suppression, approval gates are
  shown, not hidden.

## Constraints
- Tailwind v4 + oklch tokens; shadcn-style hand-rolled components in `src/components/ui`.
- No backend-driven imagery; product visuals must be drawn (SVG) or clearly synthetic.
- English (India) copy; ₹ for currency where relevant.
