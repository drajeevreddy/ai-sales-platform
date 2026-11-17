// Demo identity + demo data seeder (clearly labelled per AGENTS.md).
// Idempotent: recreates the demo organisation from scratch on each run.
//
//   node scripts/seed-demo.mjs
//
// Creates: demo@aisales.test / Demo!Passphrase42 (printed at the end).
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Load .env (symlinked to the repo root).
const here = dirname(fileURLToPath(import.meta.url));
try {
  for (const line of readFileSync(join(here, "../.env"), "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch { /* .env optional */ }

const DEMO_EMAIL = "demo@aisales.test";
const DEMO_PASSWORD = "Demo!Passphrase42";
const DEMO_ORG_SLUG = "demo-growth-labs";

// @node-rs/argon2 is available through apps/api's node_modules; resolve manually.
let hashPassword;
try {
  const argon2 = await import("../../../apps/api/node_modules/@node-rs/argon2/index.js").catch(
    () => import("@node-rs/argon2"),
  );
  hashPassword = (pwd) => argon2.hash(pwd, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
} catch {
  hashPassword = null;
}

const platform = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_URL ?? "postgresql://app_owner:app_owner@localhost:5432/ai_sales_platform?schema=public" } },
});
const tenant = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_TENANT_URL ?? "postgresql://app_user:app_user@localhost:5432/ai_sales_platform?schema=public" } },
});

const daysAgo = (n) => new Date(Date.now() - n * 24 * 3600 * 1000);
const hoursFromNow = (n) => new Date(Date.now() + n * 3600 * 1000);
const tomorrowAt = (h, m = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(h, m, 0, 0);
  return d;
};

async function withTenant(orgId, fn) {
  return tenant.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgId}, true)`;
      return fn(tx);
    },
    { timeout: 30_000 },
  );
}

function setConfig(tx, orgId) {
  return tx.$executeRaw`SELECT set_config('app.current_organization_id', ${orgId}, true)`;
}

async function main() {
  let passwordHash = null;
  if (hashPassword) {
    passwordHash = await hashPassword(DEMO_PASSWORD);
  } else {
    // Copy the hash from any existing demo user, else create the user via the
    // API-less path with a placeholder that must be reset through the app.
    const existing = await platform.user.findUnique({ where: { email: DEMO_EMAIL } });
    if (!existing) {
      console.error("No demo user exists and @node-rs/argon2 could not be loaded. Run once with apps/api deps installed.");
      process.exit(1);
    }
    passwordHash = existing.passwordHash;
  }

  const user = await platform.user.upsert({
    where: { email: DEMO_EMAIL },
    create: { email: DEMO_EMAIL, name: "Demo Owner", passwordHash },
    update: { passwordHash, status: "ACTIVE", deletedAt: null },
  });

  // Fresh demo org on every run (cascades tenant data).
  const existingOrg = await platform.organisation.findUnique({ where: { slug: DEMO_ORG_SLUG } });
  if (existingOrg) {
    await platform.organisation.delete({ where: { id: existingOrg.id } });
  }
  const org = await platform.organisation.create({
    data: { name: "Demo Growth Labs", slug: DEMO_ORG_SLUG, plan: "GROWTH" },
  });
  await platform.organisationMember.create({
    data: { organisationId: org.id, userId: user.id, role: "OWNER" },
  });
  await platform.auditLog.create({
    data: {
      organisationId: org.id,
      actorType: "SYSTEM",
      actorLabel: "demo-seed",
      action: "demo.seeded",
      resourceType: "organisation",
      resourceId: org.id,
      metadata: { note: "This organisation contains clearly-labelled DEMO data." },
    },
  });

  await withTenant(org.id, async (tx) => {
    await setConfig(tx, org.id);

    // Subscription + usage
    await tx.subscription.create({
      data: {
        organisationId: org.id,
        plan: "GROWTH",
        status: "ACTIVE",
        limits: { activatedVia: "demo_seed" },
        currentPeriodStart: daysAgo(5),
        currentPeriodEnd: hoursFromNow(24 * 25),
        paymentProvider: "sandbox",
      },
    });
    const periodStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const usage = [
      ["LEADS_IMPORTED", 6], ["MESSAGES_SENT", 5], ["CALLS_MADE", 3],
      ["AGENT_EXECUTIONS", 9], ["SYNC_OPERATIONS", 4], ["LLM_TOKENS", 1240],
    ];
    for (const [metric, amount] of usage) {
      await tx.usageRecord.create({
        data: { organisationId: org.id, metric, amount, periodStart, metadata: { demo: true } },
      });
    }

    // Business configuration
    await tx.businessProfile.create({
      data: {
        organisationId: org.id,
        industry: "B2B SaaS",
        website: "https://demogrowthlabs.example.com",
        description: "DEMO DATA — a fictional B2B SaaS company selling an automation platform to mid-market robotics firms.",
        products: "Sales automation platform, AI calling add-on",
        pricing: "Starter ₹15,000/mo; Growth ₹40,000/mo",
        valueProposition: "Cut manual sales work by 70% with AI agents under human approval.",
        targetCustomers: "Mid-market robotics and SaaS companies in India",
        territory: "India",
        companySizeMin: 20,
        companySizeMax: 500,
        onboardingCompletedAt: daysAgo(6),
      },
    });
    await tx.businessService.create({
      data: { organisationId: org.id, name: "Sales Automation Platform", description: "Lead-to-CRM automation with AI agents.", priceFrom: 15000, priceTo: 40000 },
    });
    await tx.businessService.create({
      data: { organisationId: org.id, name: "AI Calling Add-on", description: "Voice agent with human handoff.", priceFrom: 8000, priceTo: 20000 },
    });
    await tx.idealCustomerProfile.create({
      data: {
        organisationId: org.id,
        industries: ["robotics", "saas", "manufacturing"],
        locations: ["Bengaluru", "Mumbai", "Pune"],
        companySizeMin: 20,
        companySizeMax: 500,
        keywords: ["automation", "growth"],
        exclusions: ["agency"],
        scoringWeights: { industry: 25, location: 15, size: 15, businessFit: 20, engagement: 15, dataQuality: 10 },
        minScore: 30,
      },
    });
    await tx.salesGoal.create({
      data: { organisationId: org.id, monthlyMeetings: 12, monthlyRevenue: 800000, monthlyQualifiedLeads: 40 },
    });
    for (const p of [
      { actionType: "campaign.launch", enabled: true, conditions: { minVolume: 1 } },
      { actionType: "lead_funnel.send_outreach", enabled: false },
      { actionType: "crm.deal_create", enabled: false },
    ]) {
      await tx.approvalPolicy.create({ data: { organisationId: org.id, ...p } });
    }

    // Pipeline stages
    const stageNames = [
      ["New Lead", 1], ["Qualified", 2], ["Contacted", 3], ["Engaged", 4],
      ["Meeting Scheduled", 5], ["Proposal", 6], ["Negotiation", 7],
      ["Won", 8, "isWon"], ["Lost", 9, "isLost"],
    ];
    const stages = {};
    for (const [name, position, flag] of stageNames) {
      const s = await tx.pipelineStage.create({
        data: { organisationId: org.id, name, position, isWon: flag === "isWon", isLost: flag === "isLost" },
      });
      stages[name] = s.id;
    }

    // Companies + leads
    const companyDefs = [
      ["RoboTech Industries", "robotics", "Bengaluru", 120],
      ["Mumbai Automation Co", "manufacturing", "Mumbai", 85],
      ["Pune Robotics Labs", "robotics", "Pune", 45],
      ["CloudFlow SaaS", "saas", "Bengaluru", 60],
      ["Deccan Manufacturing", "manufacturing", "Hyderabad", 210],
      ["Nimbus Software", "saas", "Mumbai", 30],
    ];
    const companies = {};
    for (const [name, industry, location, size] of companyDefs) {
      companies[name] = await tx.company.create({
        data: { organisationId: org.id, name, industry, location, companySize: size },
      });
    }

    const leadDefs = [
      { company: "RoboTech Industries", contact: "Priya Sharma", email: "priya@robotech-demo.example", phone: "+919800000001", title: "VP Sales", status: "ENGAGED", score: 82, emailConsent: true, voiceConsent: true, days: 9 },
      { company: "Mumbai Automation Co", contact: "Rahul Mehta", email: "rahul@mumbaiautomation-demo.example", phone: "+919800000002", title: "Head of Operations", status: "MEETING_SCHEDULED", score: 74, emailConsent: true, voiceConsent: true, days: 8 },
      { company: "Pune Robotics Labs", contact: "Ananya Rao", email: "ananya@punerobotics-demo.example", phone: "+919800000003", title: "CEO", status: "CONTACTED", score: 66, emailConsent: true, voiceConsent: false, days: 7 },
      { company: "CloudFlow SaaS", contact: "Vikram Singh", email: "vikram@cloudflow-demo.example", phone: null, title: "Growth Lead", status: "QUALIFIED", score: 58, emailConsent: false, voiceConsent: false, days: 5 },
      { company: "Deccan Manufacturing", contact: "Lakshmi Iyer", email: "lakshmi@deccan-demo.example", phone: "+919800000005", title: "Procurement Head", status: "NEEDS_REVIEW", score: 31, emailConsent: false, voiceConsent: false, days: 4 },
      { company: "Nimbus Software", contact: "Arjun Patel", email: "arjun@nimbus-demo.example", phone: "+919800000006", title: "COO", status: "SUPPRESSED", score: null, emailConsent: false, voiceConsent: false, days: 3 },
    ];
    const leads = [];
    for (const def of leadDefs) {
      const company = companies[def.company];
      const lead = await tx.lead.create({
        data: {
          organisationId: org.id,
          companyId: company.id,
          contactName: def.contact,
          email: def.email,
          phone: def.phone,
          jobTitle: def.title,
          status: def.status,
          source: "demo_seed",
          score: def.score,
          icpMatch: def.score !== null && def.score >= 30,
          missingFields: def.phone ? [] : ["phone"],
          enrichedAt: daysAgo(def.days),
          qualifiedAt: def.score !== null ? daysAgo(def.days) : null,
          assignedUserId: user.id,
          lastActivityAt: daysAgo(Math.max(0, def.days - 2)),
          createdAt: daysAgo(def.days),
        },
      });
      if (def.score !== null) {
        await tx.leadScore.create({
          data: {
            leadId: lead.id,
            total: def.score,
            breakdown: { industry: 20, location: 12, size: 14, businessFit: 16, engagement: 10, dataQuality: 10 },
            createdAt: daysAgo(def.days),
          },
        });
      }
      await tx.leadActivity.create({
        data: { organisationId: org.id, leadId: lead.id, type: "imported", summary: "Imported from demo_seed (DEMO DATA)", createdAt: daysAgo(def.days) },
      });
      if (def.score !== null) {
        await tx.leadActivity.create({
          data: { organisationId: org.id, leadId: lead.id, type: "qualified", summary: `Scored ${def.score}/100 — ${def.score >= 30 ? "ICP match" : "below threshold"}`, createdAt: daysAgo(def.days) },
        });
      }
      if (def.emailConsent) {
        await tx.contactConsent.create({
          data: { organisationId: org.id, leadId: lead.id, channel: "EMAIL", status: "GRANTED", source: "demo", purpose: "sales_outreach", grantedAt: daysAgo(def.days) },
        });
      }
      if (def.voiceConsent) {
        await tx.contactConsent.create({
          data: { organisationId: org.id, leadId: lead.id, channel: "VOICE", status: "GRANTED", source: "demo", purpose: "sales_calls", grantedAt: daysAgo(def.days) },
        });
      }
      if (def.status === "SUPPRESSED") {
        await tx.suppressionRecord.create({
          data: { organisationId: org.id, leadId: lead.id, email: def.email, reason: "UNSUBSCRIBE", channel: "EMAIL", note: "DEMO DATA — simulated opt-out", createdAt: daysAgo(2) },
        });
      }
      leads.push({ lead, def });
    }

    // Lead list + campaign + template + pending approval
    const template = await tx.messageTemplate.create({
      data: {
        organisationId: org.id,
        name: "Demo intro outreach",
        channel: "EMAIL",
        subject: "Automating sales at {{companyName}}",
        body: "Hi {{contactName}},\n\nWe help robotics and SaaS teams cut manual sales work with AI agents under human approval. Worth a short call?\n\n— The Demo Growth Labs team",
        variables: ["contactName", "companyName"],
      },
    });
    const list = await tx.leadList.create({
      data: { organisationId: org.id, name: "Demo — Q4 robotics outreach", description: "DEMO DATA" },
    });
    for (const l of leads.slice(0, 3)) {
      await tx.leadListMember.create({ data: { listId: list.id, leadId: l.lead.id } });
    }
    const campaign = await tx.campaign.create({
      data: {
        organisationId: org.id,
        name: "Demo — Robotics outreach",
        channel: "EMAIL",
        status: "PENDING_APPROVAL",
        listId: list.id,
        templateId: template.id,
        dailyLimit: 50,
        createdBy: user.id,
      },
    });
    await tx.approvalRequest.create({
      data: {
        organisationId: org.id,
        actionType: "campaign.launch",
        payload: { campaignId: campaign.id, name: campaign.name, channel: "EMAIL" },
        reason: 'Policy requires approval before launching "Demo — Robotics outreach". (DEMO DATA)',
        relatedType: "campaign",
        relatedId: campaign.id,
        requestedBy: user.id,
        expiresAt: hoursFromNow(7 * 24),
        createdAt: daysAgo(1),
      },
    });

    // Conversations (lead 1: interested thread; lead 3: closed)
    const conv1 = await tx.conversation.create({
      data: { organisationId: org.id, leadId: leads[0].lead.id, channel: "EMAIL", status: "OPEN", lastMessageAt: daysAgo(2) },
    });
    await tx.conversationMessage.create({
      data: {
        organisationId: org.id, conversationId: conv1.id, direction: "OUTBOUND", channel: "EMAIL",
        subject: "Automating sales at RoboTech Industries",
        body: "Hi Priya, we help robotics teams cut manual sales work with AI agents. Worth a short call?",
        status: "DELIVERED", provider: "sandbox", createdAt: daysAgo(4),
      },
    });
    await tx.conversationMessage.create({
      data: {
        organisationId: org.id, conversationId: conv1.id, direction: "INBOUND", channel: "EMAIL",
        body: "This sounds interesting — can we book a meeting this week?",
        status: "RECEIVED", provider: "sandbox", classification: "MEETING_REQUESTED", createdAt: daysAgo(2),
      },
    });
    const conv2 = await tx.conversation.create({
      data: { organisationId: org.id, leadId: leads[2].lead.id, channel: "EMAIL", status: "CLOSED", lastMessageAt: daysAgo(5) },
    });
    await tx.conversationMessage.create({
      data: {
        organisationId: org.id, conversationId: conv2.id, direction: "OUTBOUND", channel: "EMAIL",
        subject: "Automating sales at Pune Robotics Labs",
        body: "Hi Ananya, quick question about your sales workflow.",
        status: "DELIVERED", provider: "sandbox", createdAt: daysAgo(6),
      },
    });

    // Voice calls
    const call1 = await tx.voiceCall.create({
      data: {
        organisationId: org.id, leadId: leads[0].lead.id, provider: "sandbox",
        providerCallId: "sbx_demo_call_1", status: "COMPLETED", outcome: "MEETING_BOOKED",
        durationSec: 210, humanHandoff: false,
        transcript: "AI: Hi, this is an AI assistant calling on behalf of Demo Growth Labs — this call is automated and may be recorded. Is now a good time?\nContact: Yes, go ahead.\nAI: What service are you currently looking for?\nContact: Automating our outbound sales follow-ups.\nAI: What is your expected timeline?\nContact: Within the next month.\nAI: What budget range have you allocated?\nContact: Around ₹30,000 per month.\nAI: Would you like to schedule a meeting?\nContact: Yes, book us in.",
        summary: "DEMO CALL (sandbox): Interested in automating outbound follow-ups; timeline within a month; budget ~₹30k/mo; meeting booked.",
        startedAt: daysAgo(3), endedAt: daysAgo(3), createdAt: daysAgo(3),
      },
    });
    await tx.callEvent.createMany({
      data: [
        { callId: call1.id, type: "INITIATED", occurredAt: daysAgo(3) },
        { callId: call1.id, type: "IN_PROGRESS", occurredAt: daysAgo(3) },
        { callId: call1.id, type: "COMPLETED", detail: { outcome: "MEETING_BOOKED" }, occurredAt: daysAgo(3) },
      ],
    });
    await tx.qualificationResult.create({
      data: {
        callId: call1.id,
        answers: { need: "Outbound sales automation", timeline: "Within a month", budget: "₹30,000/month", meeting: "Yes" },
        intent: "SERVICE_INQUIRY", budget: "₹30,000/month", timeline: "Within a month",
        createdAt: daysAgo(3),
      },
    });
    const call2 = await tx.voiceCall.create({
      data: {
        organisationId: org.id, leadId: leads[1].lead.id, provider: "sandbox",
        providerCallId: "sbx_demo_call_2", status: "COMPLETED", outcome: "INTERESTED",
        durationSec: 150,
        transcript: "AI: Hi, this is an AI assistant calling on behalf of Demo Growth Labs — this call is automated. Is now a good time?\nContact: Sure.\nAI: What are you looking to improve?\nContact: Lead follow-up speed.",
        summary: "DEMO CALL (sandbox): Interested in faster lead follow-up; follow-up recommendation: schedule a demo.",
        startedAt: daysAgo(2), endedAt: daysAgo(2), createdAt: daysAgo(2),
      },
    });
    await tx.callEvent.createMany({
      data: [
        { callId: call2.id, type: "INITIATED", occurredAt: daysAgo(2) },
        { callId: call2.id, type: "COMPLETED", detail: { outcome: "INTERESTED" }, occurredAt: daysAgo(2) },
      ],
    });

    // Meetings
    await tx.meeting.create({
      data: {
        organisationId: org.id, leadId: leads[0].lead.id, callId: call1.id,
        provider: "sandbox", providerEventId: "sbx_demo_meeting_1",
        title: "Demo meeting — RoboTech Industries (DEMO DATA)",
        startAt: tomorrowAt(10), endAt: tomorrowAt(10, 30), status: "CONFIRMED", createdBy: user.id,
      },
    });

    // Deals
    await tx.deal.create({
      data: {
        organisationId: org.id, leadId: leads[0].lead.id, stageId: stages["Proposal"],
        title: "RoboTech — Growth plan (DEMO DATA)", value: 480000, currency: "INR", status: "OPEN",
      },
    });
    await tx.deal.create({
      data: {
        organisationId: org.id, leadId: leads[1].lead.id, stageId: stages["Won"],
        title: "Mumbai Automation — Starter plan (DEMO DATA)", value: 180000, currency: "INR",
        status: "WON", closedAt: daysAgo(2),
      },
    });

    // Tasks
    await tx.salesTask.create({
      data: {
        organisationId: org.id, leadId: leads[0].lead.id, title: "Prepare proposal for RoboTech (DEMO DATA)",
        description: "Send the Growth plan proposal after the demo meeting.", dueAt: tomorrowAt(17),
        status: "OPEN", assignedUserId: user.id, createdBy: user.id,
      },
    });
    await tx.salesTask.create({
      data: {
        organisationId: org.id, title: "Review demo knowledge base documents (DEMO DATA)",
        status: "DONE", assignedUserId: user.id, createdBy: user.id, completedAt: daysAgo(3),
      },
    });

    // Workflow execution (completed funnel for lead 1)
    const execution = await tx.workflowExecution.create({
      data: {
        organisationId: org.id, workflowKey: "lead_funnel", subjectType: "lead", subjectId: leads[0].lead.id,
        status: "COMPLETED", currentStep: null,
        context: { outreachSent: true, meetingStart: tomorrowAt(10).toISOString() },
        startedAt: daysAgo(4), completedAt: daysAgo(2),
      },
    });
    const wfEvents = [
      ["STATE_TRANSITION", { step: "start" }, daysAgo(4)],
      ["STEP_STARTED", { step: "qualify" }, daysAgo(4)],
      ["STEP_COMPLETED", { step: "qualify", next: "prepare_outreach" }, daysAgo(4)],
      ["STEP_STARTED", { step: "send_outreach" }, daysAgo(4)],
      ["TIMER_SCHEDULED", { step: "send_outreach", resumeStep: "follow_up_check" }, daysAgo(4)],
      ["STEP_STARTED", { step: "handle_reply" }, daysAgo(2)],
      ["STEP_COMPLETED", { step: "handle_reply", next: "make_call" }, daysAgo(2)],
      ["STEP_STARTED", { step: "make_call" }, daysAgo(2)],
      ["STEP_COMPLETED", { step: "make_call", next: "book_meeting" }, daysAgo(2)],
      ["STEP_COMPLETED", { step: "book_meeting", next: "crm_sync" }, daysAgo(2)],
      ["COMPLETED_EVENT", { note: "Funnel completed; meeting booked and CRM synced (DEMO DATA)." }, daysAgo(2)],
    ];
    for (const [type, detail, createdAt] of wfEvents) {
      await tx.workflowEvent.create({
        data: { organisationId: org.id, executionId: execution.id, type, detail, createdAt },
      });
    }

    // Notifications + audit
    await tx.notification.createMany({
      data: [
        { organisationId: org.id, userId: user.id, type: "approval", title: "Campaign approval required", body: '"Demo — Robotics outreach" is waiting for your approval. (DEMO DATA)', createdAt: daysAgo(1) },
        { organisationId: org.id, userId: user.id, type: "meeting", title: "Meeting booked", body: "RoboTech Industries demo meeting confirmed for tomorrow 10:00 UTC. (DEMO DATA)", createdAt: daysAgo(2) },
      ],
    });
    await tx.auditLog.createMany({
      data: [
        { organisationId: org.id, actorType: "SYSTEM", actorLabel: "demo-seed", action: "business.onboarding_completed", resourceType: "business_profile", createdAt: daysAgo(6) },
        { organisationId: org.id, actorType: "USER", actorUserId: user.id, actorLabel: "Demo Owner", action: "leads.imported", resourceType: "lead", metadata: { imported: 6, source: "demo_seed" }, createdAt: daysAgo(9) },
        { organisationId: org.id, actorType: "USER", actorUserId: user.id, actorLabel: "Demo Owner", action: "campaigns.approval_requested", resourceType: "campaign", metadata: { name: "Demo — Robotics outreach" }, createdAt: daysAgo(1) },
      ],
    });

    // Knowledge document (DEMO labelled)
    const doc = await tx.knowledgeDocument.create({
      data: {
        organisationId: org.id, name: "Demo FAQ (DEMO DATA)", status: "READY", chunkCount: 2, mimeType: "text/plain",
      },
    });
    await tx.knowledgeChunk.createMany({
      data: [
        { documentId: doc.id, idx: 0, content: "DEMO DATA: Demo Growth Labs sells a sales automation platform from ₹15,000/month (Starter) and ₹40,000/month (Growth).", tokenCount: 20 },
        { documentId: doc.id, idx: 1, content: "DEMO DATA: Support hours are 9:00–18:00 IST, Monday to Friday. AI callers always identify themselves as AI.", tokenCount: 18 },
      ],
    });
  });

  const tokenHash = createHash("sha256").update(DEMO_PASSWORD).digest("hex").slice(0, 8);
  console.log(`Demo identity seeded:
  URL:      http://localhost:3000/login
  Email:    ${DEMO_EMAIL}
  Password: ${DEMO_PASSWORD}
  Org:      Demo Growth Labs (${DEMO_ORG_SLUG}) · plan GROWTH · org id ${org.id}
  (hash prefix ${tokenHash} — all data labelled DEMO DATA / demo_seed)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await platform.$disconnect();
    await tenant.$disconnect();
  });
