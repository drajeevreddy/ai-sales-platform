"use client";

import * as React from "react";
import Link from "next/link";

/* ---------------------------------------------------------------------------
   Landing — dark, cinematic. One continuous pipeline carries the story;
   sections are stations along it, not feature cards.
--------------------------------------------------------------------------- */

/** Adds .lp-revealed when the element enters the viewport (exponential ease-out reveal). */
function useReveal() {
  React.useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".lp-reveal"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            const delay = Number(el.dataset.revealDelay ?? 0);
            el.style.animationDelay = `${delay}ms`;
            el.classList.add("lp-revealed");
            io.unobserve(el);
          }
        }
      },
      { threshold: 0.18 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 15 L3 10 L9 10 L9 5 L17 5" fill="none" stroke="oklch(0.68 0.19 266)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="3" cy="15" r="2.1" fill="oklch(0.145 0.022 262)" stroke="oklch(0.68 0.19 266)" strokeWidth="1.5" />
        <circle cx="17" cy="5" r="2.1" fill="oklch(0.68 0.19 266)" />
      </svg>
      <span
        className="text-[15px] tracking-[-0.02em] text-[var(--lp-ink)]"
        style={{ fontFamily: '"Bricolage Grotesque", system-ui, sans-serif', fontWeight: 640 }}
      >
        AI Sales Platform
      </span>
    </span>
  );
}

function LandingNav() {
  return (
    <header
      className="fixed inset-x-0 top-0 z-50 border-b border-[var(--lp-line-soft)]"
      style={{ background: "oklch(0.145 0.022 262 / 0.92)" }}
    >
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8" aria-label="Main">
        <Link href="/" aria-label="AI Sales Platform home">
          <Wordmark />
        </Link>
        <div className="hidden items-center gap-7 text-[13.5px] text-[var(--lp-ink-dim)] md:flex">
          <a href="#pipeline" className="transition-colors hover:text-[var(--lp-ink)]">Pipeline</a>
          <a href="#controls" className="transition-colors hover:text-[var(--lp-ink)]">Controls</a>
          <a href="#integrations" className="transition-colors hover:text-[var(--lp-ink)]">Integrations</a>
          <a href="#plans" className="transition-colors hover:text-[var(--lp-ink)]">Plans</a>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="text-[13.5px] text-[var(--lp-ink-dim)] transition-colors hover:text-[var(--lp-ink)]"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="rounded-md bg-[var(--lp-accent)] px-3.5 py-1.5 text-[13.5px] font-medium text-[oklch(0.16_0.03_266)] transition-colors hover:bg-[var(--lp-accent-strong)]"
          >
            Start free
          </Link>
        </div>
      </nav>
    </header>
  );
}

/* Signature interaction: the four-agent pipeline with a travelling pulse.
   Node labels are pipeline notation (data), set in mono. */
function PipelineDiagram() {
  const nodes = [
    { x: 52, label: "LEADS" },
    { x: 178, label: "QUALIFIED" },
    { x: 304, label: "OUTREACH" },
    { x: 430, label: "CALL" },
    { x: 524, label: "CRM" },
  ];
  const path = "M 20 96 H 52 M 52 96 H 178 M 178 96 H 304 M 304 96 H 430 M 430 96 H 524";
  return (
    <figure
      className="relative"
      role="img"
      aria-label="Diagram: leads flow through qualification, outreach, an AI call, and land in the CRM — each handoff logged."
    >
      <svg viewBox="0 0 560 192" className="w-full" fill="none">
        <defs>
          <linearGradient id="lp-flow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="oklch(0.5 0.15 264)" />
            <stop offset="1" stopColor="oklch(0.72 0.19 268)" />
          </linearGradient>
        </defs>
        {/* base flow line */}
        <path d={path} stroke="oklch(0.4 0.05 264 / 0.6)" strokeWidth="1.5" />
        {/* stage ticks */}
        {nodes.slice(0, -1).map((n) => (
          <g key={n.x}>
            <path
              d={`M ${n.x} 96 V 132`}
              stroke="oklch(0.4 0.05 264 / 0.5)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
            <text
              x={n.x}
              y={152}
              textAnchor="middle"
              fill="oklch(0.62 0.024 260)"
              fontSize="10"
              letterSpacing="1.5"
              style={{ fontFamily: "ui-monospace, monospace" }}
            >
              {n.label}
            </text>
          </g>
        ))}
        <text x={524} y={152} textAnchor="middle" fill="oklch(0.62 0.024 260)" fontSize="10" letterSpacing="1.5" style={{ fontFamily: "ui-monospace, monospace" }}>
          CRM
        </text>
        {/* nodes: rings light in sequence as the pulse passes */}
        {nodes.map((n, i) => (
          <g key={n.x} style={{ animation: `lp-node-light 6s linear ${i * 1.2}s infinite`, opacity: 0.99 }}>
            <circle cx={n.x} cy={96} r="9" fill="oklch(0.145 0.022 262)" stroke="url(#lp-flow)" strokeWidth="1.5" />
            <circle cx={n.x} cy={96} r="3" fill="oklch(0.72 0.19 268)" />
          </g>
        ))}
        {/* travelling pulse */}
        <circle r="4" fill="oklch(0.85 0.12 270)" style={{ offsetPath: `path("M 20 96 H 524")`, offsetRotate: "0deg", animation: "lp-pulse-travel 6s linear infinite" }}>
        </circle>
        {/* approval gate markers on the outreach and call edges */}
        <g>
          <rect x={228} y={62} width={48} height={16} rx={4} fill="oklch(0.18 0.024 262)" stroke="oklch(0.75 0.15 80 / 0.7)" strokeWidth="1" />
          <text x={252} y={73} textAnchor="middle" fill="oklch(0.8 0.15 80)" fontSize="9" letterSpacing="1" style={{ fontFamily: "ui-monospace, monospace" }}>
            GATE
          </text>
          <rect x={354} y={62} width={48} height={16} rx={4} fill="oklch(0.18 0.024 262)" stroke="oklch(0.75 0.15 80 / 0.7)" strokeWidth="1" />
          <text x={378} y={73} textAnchor="middle" fill="oklch(0.8 0.15 80)" fontSize="9" letterSpacing="1" style={{ fontFamily: "ui-monospace, monospace" }}>
            GATE
          </text>
        </g>
      </svg>
      <figcaption className="mt-2 text-[12.5px] text-[var(--lp-ink-faint)]">
        The path every lead takes. Each handoff is logged; gated steps wait for a human.
      </figcaption>
    </figure>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden pt-28 sm:pt-36">
      {/* a single soft stage light behind the pipeline — depth, not glow-splatter */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 right-[-10%] h-[560px] w-[560px] rounded-full opacity-[0.13]"
        style={{ background: "radial-gradient(circle, oklch(0.68 0.19 266) 0%, transparent 65%)" }}
      />
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <h1
              className="lp-display text-[2.65rem] leading-[1.04] text-[var(--lp-ink)] sm:text-6xl lg:text-[4.35rem]"
            >
              Your sales funnel runs itself.
              <span className="block text-[var(--lp-ink-dim)]">You keep the controls.</span>
            </h1>
            <p className="mt-6 max-w-[52ch] text-[16.5px] leading-[1.65] text-[var(--lp-ink-dim)]">
              Lead generation, outreach, AI voice calls, and CRM sync — one pipeline,
              orchestrated end to end. Sensitive steps pause for human approval. Every
              contact is consent-checked. Every action is logged.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                href="/register"
                className="rounded-md bg-[var(--lp-accent)] px-5 py-2.5 text-[15px] font-medium text-[oklch(0.16_0.03_266)] transition-colors hover:bg-[var(--lp-accent-strong)]"
              >
                Start free
              </Link>
              <Link
                href="/login"
                className="rounded-md border border-[var(--lp-line)] px-5 py-2.5 text-[15px] text-[var(--lp-ink-dim)] transition-colors hover:border-[var(--lp-accent-dim)] hover:text-[var(--lp-ink)]"
              >
                Sign in
              </Link>
              <span className="text-[13px] text-[var(--lp-ink-faint)]">
                Free plan: 100 leads · 200 messages · 10 AI calls a month
              </span>
            </div>
          </div>
          <div className="lp-reveal" data-reveal-delay="150">
            <PipelineDiagram />
          </div>
        </div>
      </div>
    </section>
  );
}

/* Stations along the pipeline — a diagram with annotations, not cards. */
const STATIONS = [
  {
    stage: "Discover",
    agent: "Lead Generation Agent",
    text: "Import CSVs or connect an approved data provider. Records are normalised, deduplicated, and kept with their source.",
  },
  {
    stage: "Qualify",
    agent: "Lead Generation Agent",
    text: "Your ideal-customer profile sets the weights. Scores are computed by a transparent rubric — the model only explains, it doesn't decide.",
  },
  {
    stage: "Outreach",
    agent: "Outreach Agent",
    text: "Personalised messages across email, WhatsApp, and SMS — only where a per-channel consent record exists. Replies are classified; opt-outs suppress instantly.",
  },
  {
    stage: "Call",
    agent: "Sales Calling Agent",
    text: "An AI voice agent that says it's AI, works your qualification script, and books meetings — with human handoff one tap away.",
  },
  {
    stage: "Sync",
    agent: "CRM Integration Agent",
    text: "Contacts, activities, deals, and call outcomes land in your CRM — idempotently, with conflict policies you choose.",
  },
];

function PipelineSection() {
  return (
    <section id="pipeline" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24 sm:px-8 sm:py-32">
      <div className="lp-reveal max-w-[58ch]">
        <h2 className="lp-display text-4xl text-[var(--lp-ink)] sm:text-[2.75rem]">
          One pipeline. Five stations. No hand-built glue.
        </h2>
        <p className="mt-5 text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
          Durable workflows carry every lead from first sight to CRM record. If a step
          fails, it retries. If you pause at an approval gate, nothing sends until you
          decide.
        </p>
      </div>

      <ol className="mt-16 space-y-0 border-l border-[var(--lp-line-soft)] pl-0">
        {STATIONS.map((s, i) => (
          <li
            key={s.stage}
            className="lp-reveal group relative border-b border-[var(--lp-line-soft)] py-8 pl-10 pr-2 transition-colors last:border-b-0 hover:bg-[oklch(0.18_0.024_262_/_0.5)] sm:pl-14"
            data-reveal-delay={i * 60}
          >
            <span
              aria-hidden="true"
              className="absolute -left-[5px] top-10 h-[9px] w-[9px] rounded-full border border-[var(--lp-accent-dim)] bg-[var(--lp-bg)] transition-colors group-hover:bg-[var(--lp-accent)]"
            />
            <div className="grid gap-2 sm:grid-cols-[190px_1fr] sm:gap-10">
              <div>
                <h3 className="lp-display text-xl text-[var(--lp-ink)]">{s.stage}</h3>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--lp-ink-faint)]">
                  {s.agent}
                </p>
              </div>
              <p className="max-w-[62ch] text-[15px] leading-[1.65] text-[var(--lp-ink-dim)]">
                {s.text}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* Product-surface illustration: our real approval inbox row, drawn statically. */
function ApprovalMock() {
  return (
    <figure className="relative">
      <div
        aria-hidden="true"
        className="rounded-lg border border-[var(--lp-line)] bg-[var(--lp-bg-raised)] p-4 shadow-[0_24px_60px_-24px_oklch(0.08_0.03_262_/_0.9)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--lp-line-soft)] pb-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--lp-ink-faint)]">
            Approval inbox · 1 pending
          </span>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--lp-warn)]">
            awaiting decision
          </span>
        </div>
        <div className="pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-medium text-[var(--lp-ink)]">Campaign launch</span>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--lp-ink-faint)]">
              campaign.launch
            </span>
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-[var(--lp-ink-dim)]">
            Policy requires approval before launching “Robotics outreach — Q4” to 3
            consented contacts.
          </p>
          <div className="mt-4 flex gap-2">
            <span className="rounded-md bg-[var(--lp-accent)] px-3.5 py-1.5 text-[12.5px] font-medium text-[oklch(0.16_0.03_266)]">
              Approve
            </span>
            <span className="rounded-md border border-[var(--lp-line)] px-3.5 py-1.5 text-[12.5px] text-[var(--lp-ink-dim)]">
              Reject
            </span>
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="absolute -bottom-8 -left-4 hidden w-[62%] rounded-lg border border-[var(--lp-line)] bg-[var(--lp-bg-raised)] p-4 shadow-[0_24px_60px_-24px_oklch(0.08_0.03_262_/_0.9)] sm:block"
      >
        <div className="flex items-center justify-between border-b border-[var(--lp-line-soft)] pb-2.5">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--lp-ink-faint)]">
            consent record
          </span>
        </div>
        <dl className="mt-2.5 space-y-1.5 font-mono text-[11px] text-[var(--lp-ink-dim)]">
          <div className="flex justify-between"><dt>channel</dt><dd className="text-[var(--lp-ink)]">EMAIL</dd></div>
          <div className="flex justify-between"><dt>status</dt><dd className="text-[var(--lp-success)]">GRANTED</dd></div>
          <div className="flex justify-between"><dt>source</dt><dd>explicit</dd></div>
          <div className="flex justify-between"><dt>purpose</dt><dd>sales_outreach</dd></div>
          <div className="flex justify-between"><dt>granted_at</dt><dd>2026-11-14T09:12Z</dd></div>
        </dl>
      </div>
      <figcaption className="mt-12 text-[12.5px] text-[var(--lp-ink-faint)] sm:mt-16">
        Product surfaces: the approval inbox and a per-channel consent record.
      </figcaption>
    </figure>
  );
}

function ControlsSection() {
  return (
    <section
      id="controls"
      className="scroll-mt-24 border-y border-[var(--lp-line-soft)] bg-[oklch(0.16_0.022_262)]"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 py-24 sm:px-8 sm:py-32 lg:grid-cols-[1fr_0.9fr]">
        <div className="lp-reveal">
          <h2 className="lp-display text-4xl text-[var(--lp-ink)] sm:text-[2.75rem]">
            Autonomy is a policy you write.
          </h2>
          <p className="mt-5 max-w-[56ch] text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
            Agents act on their own inside the lines you set, and stop cold outside
            them. Campaign launches, first-time outreach, and CRM mutations can each
            require a named human’s decision — recorded, timestamped, auditable.
          </p>
          <dl className="mt-10 space-y-7">
            {[
              {
                t: "Approval gates, per action",
                d: "Decide which actions pause the pipeline: campaign launches, first messages, unusual call volumes, CRM changes. Decisions carry the approver's name and a comment.",
              },
              {
                t: "Consent before contact",
                d: "Channel-specific consent records with source, purpose, and timestamps. An uncertain consent is a blocked send — never a guess.",
              },
              {
                t: "Suppression that sticks",
                d: "Opt-outs, hard bounces, and do-not-contact entries suppress across every channel immediately. There is no path around them.",
              },
              {
                t: "An audit trail that reads like a story",
                d: "Every import, score, message, call, and sync — attributed, timestamped, and inspectable from the dashboard.",
              },
            ].map((row, i) => (
              <div key={row.t} className="lp-reveal" data-reveal-delay={i * 60}>
                <dt className="text-[15.5px] font-medium text-[var(--lp-ink)]">{row.t}</dt>
                <dd className="mt-1.5 max-w-[60ch] text-[14.5px] leading-[1.6] text-[var(--lp-ink-dim)]">
                  {row.d}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="lp-reveal" data-reveal-delay="120">
          <ApprovalMock />
        </div>
      </div>
    </section>
  );
}

function AgentsSection() {
  const agents = [
    {
      name: "Lead Generation",
      line: "Finds, cleans, and scores your market.",
      detail:
        "CSV import with dedupe, transparent scoring against your ideal-customer profile, qualification with missing-field flags, and segmented lists ready for outreach.",
    },
    {
      name: "Outreach",
      line: "Starts conversations — only where it's allowed to.",
      detail:
        "Templates with variables, campaign pacing limits, reply classification into nine outcomes, follow-up sequences that respect silence, and instant suppression on opt-out.",
    },
    {
      name: "Sales Calling",
      line: "An AI voice that introduces itself as one.",
      detail:
        "Eligibility gates (consent, calling hours, retry limits), your qualification script, objection handling inside approved claims, meeting booking on confirmed slots, and human handoff on request.",
    },
    {
      name: "CRM Integration",
      line: "Keeps the pipeline honest.",
      detail:
        "Idempotent contact and deal sync with external-record mappings, conflict policies, retryable jobs, and manual resync. Works with HubSpot, Salesforce, and Pipedrive adapters.",
    },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 py-24 sm:px-8 sm:py-32">
      <div className="lp-reveal max-w-[58ch]">
        <h2 className="lp-display text-4xl text-[var(--lp-ink)] sm:text-[2.75rem]">
          Four specialists. One supervisor: you.
        </h2>
        <p className="mt-5 text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
          Each agent has one job, typed inputs and outputs, and its own audit trail.
          None of them freelance outside your policies.
        </p>
      </div>
      <div className="mt-14 divide-y divide-[var(--lp-line-soft)] border-y border-[var(--lp-line-soft)]">
        {agents.map((a, i) => (
          <div
            key={a.name}
            className="lp-reveal group grid gap-3 py-8 transition-colors hover:bg-[oklch(0.18_0.024_262_/_0.5)] sm:grid-cols-[240px_1fr] sm:gap-10 sm:px-4"
            data-reveal-delay={i * 60}
          >
            <div>
              <h3 className="lp-display text-[1.35rem] text-[var(--lp-ink)]">{a.name}</h3>
              <p className="mt-1 text-[13.5px] text-[var(--lp-accent-strong)]">{a.line}</p>
            </div>
            <p className="max-w-[68ch] self-center text-[15px] leading-[1.65] text-[var(--lp-ink-dim)]">
              {a.detail}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function IntegrationsSection() {
  const groups: { label: string; items: string[] }[] = [
    { label: "Channels", items: ["WhatsApp Business Cloud", "Resend", "Twilio SMS", "Vapi", "OmniDimension"] },
    { label: "Calendars", items: ["Google Calendar", "Microsoft Outlook"] },
    { label: "CRM", items: ["HubSpot", "Salesforce", "Pipedrive"] },
    { label: "Data & billing", items: ["Apollo.io", "Razorpay", "S3-compatible storage", "OpenAI", "Anthropic"] },
  ];
  return (
    <section id="integrations" className="scroll-mt-24 border-y border-[var(--lp-line-soft)] bg-[oklch(0.16_0.022_262)]">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8 sm:py-32">
        <div className="lp-reveal flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-[56ch]">
            <h2 className="lp-display text-4xl text-[var(--lp-ink)] sm:text-[2.75rem]">
              Plugs into the stack you already pay for.
            </h2>
            <p className="mt-5 text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
              Adapters, not lock-in: every integration is replaceable, tested against a
              sandbox first, and switched on only when its credentials pass a real
              connection check.
            </p>
          </div>
        </div>
        <div className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {groups.map((g, gi) => (
            <div key={g.label} className="lp-reveal" data-reveal-delay={gi * 70}>
              <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-ink-faint)]">
                {g.label}
              </h3>
              <ul className="mt-4 space-y-2.5 border-t border-[var(--lp-line-soft)] pt-4">
                {g.items.map((item) => (
                  <li key={item} className="text-[14.5px] text-[var(--lp-ink-dim)]">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PlansSection() {
  const plans = [
    { name: "Free", price: "₹0", tagline: "Run the real funnel in sandbox mode.", limits: ["100 leads / mo", "200 messages / mo", "10 AI calls / mo", "500 agent runs / mo", "Sandbox integrations"] },
    { name: "Starter", price: "At launch", tagline: "For a first sales hire.", limits: ["1,000 leads / mo", "2,000 messages / mo", "100 AI calls / mo", "Email + WhatsApp channels"] },
    { name: "Growth", price: "At launch", tagline: "The full four-agent funnel.", limits: ["10,000 leads / mo", "10,000 messages / mo", "1,000 AI calls / mo", "Voice + all CRM integrations"] },
    { name: "Enterprise", price: "Talk to us", tagline: "Custom limits and controls.", limits: ["Custom entitlements", "Advanced permissions", "Custom workflows", "Priority support"] },
  ];
  return (
    <section id="plans" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-24 sm:px-8 sm:py-32">
      <div className="lp-reveal max-w-[58ch]">
        <h2 className="lp-display text-4xl text-[var(--lp-ink)] sm:text-[2.75rem]">
          Start free. Scale when the funnel earns it.
        </h2>
        <p className="mt-5 text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
          Limits are enforced on the server, not the UI. Paid plans switch on with the
          first billing cycle — the free plan is the full product in sandbox mode, not a
          toy.
        </p>
      </div>
      <div className="mt-14 grid gap-px overflow-hidden rounded-lg border border-[var(--lp-line-soft)] bg-[var(--lp-line-soft)] sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p, i) => (
          <div
            key={p.name}
            className={`lp-reveal bg-[var(--lp-bg-raised)] p-6 ${i === 2 ? "sm:col-span-2 lg:col-span-1" : ""}`}
            data-reveal-delay={i * 60}
          >
            <div className="flex items-baseline justify-between">
              <h3 className="lp-display text-xl text-[var(--lp-ink)]">{p.name}</h3>
              <span className={`font-mono text-[12px] ${p.price === "₹0" ? "text-[var(--lp-success)]" : "text-[var(--lp-ink-faint)]"}`}>
                {p.price}
              </span>
            </div>
            <p className="mt-2 text-[13.5px] text-[var(--lp-ink-dim)]">{p.tagline}</p>
            <ul className="mt-5 space-y-2 border-t border-[var(--lp-line-soft)] pt-4">
              {p.limits.map((l) => (
                <li key={l} className="flex items-start gap-2 text-[13.5px] text-[var(--lp-ink-dim)]">
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="mt-[5px] shrink-0">
                    <path d="M2 6.5 L5 9 L10 3.5" fill="none" stroke="oklch(0.68 0.19 266)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {l}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 text-[13px] text-[var(--lp-ink-faint)]">
        Paid pricing is announced with the first billing cycle. The free plan needs no
        credit card.
      </p>
    </section>
  );
}

function CtaFooter() {
  return (
    <>
      <section className="border-t border-[var(--lp-line-soft)]">
        <div className="mx-auto max-w-6xl px-5 py-24 text-center sm:px-8 sm:py-32">
          <h2 className="lp-display mx-auto max-w-[24ch] text-4xl text-[var(--lp-ink)] sm:text-[3rem] sm:leading-[1.08]">
            Give the funnel a week. Read the audit trail after.
          </h2>
          <p className="mx-auto mt-5 max-w-[52ch] text-[16px] leading-[1.65] text-[var(--lp-ink-dim)]">
            Import a list, set your ideal-customer profile, and watch the pipeline
            work — every step visible, every sensitive action waiting for you.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/register"
              className="rounded-md bg-[var(--lp-accent)] px-6 py-3 text-[15px] font-medium text-[oklch(0.16_0.03_266)] transition-colors hover:bg-[var(--lp-accent-strong)]"
            >
              Start free
            </Link>
            <Link
              href="/login"
              className="text-[14.5px] text-[var(--lp-ink-dim)] transition-colors hover:text-[var(--lp-ink)]"
            >
              Sign in →
            </Link>
          </div>
        </div>
      </section>
      <footer className="border-t border-[var(--lp-line-soft)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Wordmark />
          <p className="max-w-[52ch] text-[12.5px] leading-relaxed text-[var(--lp-ink-faint)]">
            Consent records, suppression lists, and audit trails included on every plan.
            Voice agents identify themselves as AI. Demo data anywhere in the product is
            labelled.
          </p>
        </div>
      </footer>
    </>
  );
}

export function Landing() {
  useReveal();
  return (
    <div className="landing">
      <a
        href="#pipeline"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-[var(--lp-accent)] focus:px-4 focus:py-2 focus:text-sm focus:text-[oklch(0.16_0.03_266)]"
      >
        Skip to content
      </a>
      <LandingNav />
      <main>
        <Hero />
        <PipelineSection />
        <ControlsSection />
        <AgentsSection />
        <IntegrationsSection />
        <PlansSection />
        <CtaFooter />
      </main>
    </div>
  );
}
