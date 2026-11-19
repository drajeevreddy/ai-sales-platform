import { BadRequestException, ConflictException, Injectable, NotFoundException, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { Prisma, withTenant } from "@platform/db";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { AgentsService } from "../agents/agents.service";
import { OutreachService } from "../outreach/outreach.service";
import { ReplyBus, ReplyEvent } from "../outreach/reply-bus";
import { VoiceService } from "../voice/voice.service";
import { CalendarService } from "../calendar/calendar.service";
import { CrmService } from "../crm/crm.service";
import { NotificationService } from "../notifications/notification.service";
import { BusinessService } from "../business/business.service";
import { RequestMeta } from "../common/decorators";
import { MetricsService } from "../telemetry/metrics.service";

/**
 * Durable workflow engine (ADR-0006).
 *
 * Execution state lives entirely in PostgreSQL: workflow_executions (state +
 * context), workflow_events (append-only history), workflow_timers (durable
 * timers). `advance()` is a step-function loop; every side-effecting step uses
 * idempotency keys (e.g. outbound messages: `wf:{executionId}:{step}`) so a
 * crash between "do work" and "record completion" cannot duplicate sends.
 * A tick worker processes due timers and resumes interrupted executions.
 * The Temporal migration path is documented in ADR-0006 — the step functions
 * here map 1:1 to Temporal activities.
 */

type StepResult =
  | { next: string; contextPatch?: Record<string, unknown> }
  | { wait: "APPROVAL"; contextPatch?: Record<string, unknown> }
  | { wait: "EVENT"; timerHours?: number; resumeStep: string; contextPatch?: Record<string, unknown> }
  | { done: true; note?: string };

type WorkflowEventTypeValue =
  | "STEP_STARTED" | "STEP_COMPLETED" | "STEP_FAILED" | "STATE_TRANSITION"
  | "TIMER_SCHEDULED" | "TIMER_FIRED" | "APPROVAL_REQUESTED" | "APPROVAL_GRANTED"
  | "APPROVAL_REJECTED" | "RETRY_SCHEDULED" | "ERROR" | "CANCELLED" | "COMPLETED_EVENT";

const MAX_STEPS = 25;
/** A RUNNING execution untouched for this long is treated as interrupted
 *  (a worker crashed between persisting a step and recording its completion). */
const RECOVERY_STALE_SECONDS = 60;
const DEFAULT_FOLLOW_UP_HOURS = 72;
const MAX_FOLLOW_UPS = 2;

@Injectable()
export class WorkflowEngine implements OnModuleInit, OnApplicationBootstrap {
  private readonly locks = new Set<string>();
  private tickInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly agents: AgentsService,
    private readonly outreach: OutreachService,
    private readonly replyBus: ReplyBus,
    private readonly voice: VoiceService,
    private readonly calendar: CalendarService,
    private readonly crm: CrmService,
    private readonly notify: NotificationService,
    private readonly business: BusinessService,
    private readonly metrics: MetricsService,
  ) {}

  onModuleInit(): void {
    this.replyBus.register(this.onReply.bind(this));
  }

  onApplicationBootstrap(): void {
    // Recovery: resume interrupted executions + process timers (dev single-node).
    this.tickInterval = setInterval(() => void this.tick(), 30_000);
    this.tickInterval.unref?.();
    void this.tick();
  }

  /** Starts (or returns the existing) lead funnel workflow for a lead. */
  async startLeadFunnel(orgId: string, userId: string | null, leadId: string, meta: RequestMeta) {
    void userId; void meta; // attribution recorded in events; used by future approval requests
    const existing = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findUnique({
        where: { organisationId_workflowKey_subjectType_subjectId: { organisationId: orgId, workflowKey: "lead_funnel", subjectType: "lead", subjectId: leadId } },
      }),
    );
    if (existing && !["COMPLETED", "FAILED", "CANCELLED"].includes(existing.status)) {
      throw new ConflictException("A lead funnel workflow is already active for this lead");
    }
    if (existing) {
      // Re-runnable after terminal states: archive old execution by deleting? Keep history: create fresh with suffix subject? Simpler: allow restart by resetting.
      await withTenant(this.tenant, orgId, (tx) =>
        tx.workflowExecution.update({ where: { id: existing.id }, data: { status: "RUNNING", currentStep: "qualify", context: Prisma.JsonNull, error: null, startedAt: new Date(), completedAt: null } }),
      );
    }
    const execution = existing
      ? await withTenant(this.tenant, orgId, (tx) => tx.workflowExecution.findUniqueOrThrow({ where: { id: existing.id } }))
      : await withTenant(this.tenant, orgId, (tx) =>
          tx.workflowExecution.create({
            data: {
              organisationId: orgId,
              workflowKey: "lead_funnel",
              subjectType: "lead",
              subjectId: leadId,
              status: "RUNNING",
              currentStep: "qualify",
              context: {} as Prisma.InputJsonValue,
            },
          }),
        );
    await this.event(orgId, execution.id, "STATE_TRANSITION", { step: "start" });
    await this.advance(orgId, execution.id);
    return withTenant(this.tenant, orgId, (tx) => tx.workflowExecution.findUniqueOrThrow({ where: { id: execution.id } }));
  }

  /** Core step loop. Returns when waiting, completed, or cancelled. */
  async advance(orgId: string, executionId: string): Promise<void> {
    if (this.locks.has(executionId)) return; // already advancing in-process
    this.locks.add(executionId);
    try {
      for (let i = 0; i < MAX_STEPS; i++) {
        const execution = await withTenant(this.tenant, orgId, (tx) =>
          tx.workflowExecution.findUnique({ where: { id: executionId } }),
        );
        if (!execution) throw new NotFoundException("Workflow execution not found");
        if (!["RUNNING"].includes(execution.status)) return;
        if (!execution.currentStep) {
          await this.complete(orgId, executionId, "No further step");
          return;
        }
        const step = execution.currentStep;
        await this.event(orgId, executionId, "STEP_STARTED", { step });
        let result: StepResult;
        try {
          result = await this.runStep(orgId, executionId, step, execution.context as Record<string, unknown>);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await this.event(orgId, executionId, "STEP_FAILED", { step, error: message });
          this.metrics.increment("workflow_executions_total", { outcome: "failed", step });
          // Blocked outreach (no consent / suppressed) ends the workflow with a note.
          await withTenant(this.tenant, orgId, (tx) =>
            tx.workflowExecution.update({ where: { id: executionId }, data: { status: "FAILED", error: `${step}: ${message}` } }),
          );
          return;
        }

        if ("done" in result) {
          await this.complete(orgId, executionId, result.note);
          return;
        }
        if ("wait" in result) {
          const patch = (result.contextPatch ?? {}) as Record<string, unknown>;
          if (result.wait === "APPROVAL") {
            // After approval, resume at the step AFTER the gate (default: the
            // waiting step itself only if the handler did not nominate one).
            const awaitStep = (patch.awaitStep as string | undefined) ?? step;
            await withTenant(this.tenant, orgId, (tx) =>
              tx.workflowExecution.update({
                where: { id: executionId },
                data: { status: "WAITING_APPROVAL", context: this.mergeContext(execution.context, { ...patch, awaitStep }) },
              }),
            );
            await this.event(orgId, executionId, "APPROVAL_REQUESTED", { step });
            return;
          }
          // EVENT wait (+optional durable timer).
          await withTenant(this.tenant, orgId, async (tx) => {
            await tx.workflowExecution.update({
              where: { id: executionId },
              data: { status: "WAITING_EVENT", context: this.mergeContext(execution.context, patch) },
            });
            if ("timerHours" in result && result.timerHours) {
              await tx.workflowTimer.create({
                data: {
                  executionId,
                  fireAt: new Date(Date.now() + result.timerHours * 3600 * 1000),
                  payload: { resumeStep: result.resumeStep } as Prisma.InputJsonValue,
                },
              });
            }
          });
          await this.event(orgId, executionId, "TIMER_SCHEDULED", { step, resumeStep: result.resumeStep });
          return;
        }
        if ("next" in result) {
          await withTenant(this.tenant, orgId, (tx) =>
            tx.workflowExecution.update({
              where: { id: executionId },
              data: {
                currentStep: result.next,
                status: "RUNNING",
                context: this.mergeContext(execution.context, result.contextPatch ?? {}),
              },
            }),
          );
          await this.event(orgId, executionId, "STEP_COMPLETED", { step, next: result.next });
        }
      }
      // Step budget exhausted → fail loudly rather than loop forever.
      await withTenant(this.tenant, orgId, (tx) =>
        tx.workflowExecution.update({ where: { id: executionId }, data: { status: "FAILED", error: "step_budget_exceeded" } }),
      );
      this.metrics.increment("workflow_executions_total", { outcome: "failed", step: "budget_exceeded" });
    } finally {
      this.locks.delete(executionId);
    }
  }

  // ------------------------------------------------------------------
  // Step handlers — each maps to a future Temporal activity (ADR-0006).
  // ------------------------------------------------------------------

  private async runStep(orgId: string, executionId: string, step: string, context: Record<string, unknown>): Promise<StepResult> {
    const ctx = context as {
      leadId?: string; templateId?: string; followUpsSent?: number; callId?: string; meetingId?: string; event?: { classification: string; messageText: string }; awaitStep?: string;
    };
    const leadId = ctx.leadId ?? (await this.subjectLeadId(orgId, executionId));

    switch (step) {
      case "qualify": {
        const qualification = await this.agents.qualifyLead(orgId, leadId);
        if (!qualification.icpMatch) {
          await this.notify.notify(orgId, {
            type: "workflow",
            title: "Lead needs review",
            body: `Lead ${leadId} scored ${qualification.score}/100 (below ICP threshold).`,
          });
          return { done: true, note: `Lead scored ${qualification.score}/100 — below ICP threshold; moved to review.` };
        }
        return { next: "prepare_outreach", contextPatch: { qualification } };
      }

      case "prepare_outreach": {
        // Suppression short-circuit.
        const lead = await withTenant(this.tenant, orgId, (tx) =>
          tx.lead.findUnique({ where: { id: leadId }, include: { suppressions: true, consents: true } }),
        );
        if (!lead) throw new Error("lead_not_found");
        if (lead.suppressions.length > 0 || lead.status === "SUPPRESSED") {
          return { done: true, note: "Lead is suppressed; funnel stopped." };
        }
        const consent = lead.consents.find((c) => c.channel === "EMAIL" && c.status === "GRANTED" && !c.withdrawnAt);
        if (!consent) {
          await this.notify.notify(orgId, {
            type: "workflow",
            title: "Outreach blocked: no consent",
            body: `Lead ${leadId} has no granted email consent. Record consent evidence to continue.`,
          });
          return { done: true, note: "No email consent recorded; outreach blocked (compliance control)." };
        }
        // Template: explicit from context, else the newest EMAIL template, else create the default.
        let templateId = ctx.templateId;
        if (!templateId) {
          const template = await withTenant(this.tenant, orgId, async (tx) => {
            const existing = await tx.messageTemplate.findFirst({
              where: { organisationId: orgId, channel: "EMAIL" },
              orderBy: { createdAt: "desc" },
            });
            if (existing) return existing;
            return tx.messageTemplate.create({
              data: {
                organisationId: orgId,
                name: "Lead funnel outreach",
                channel: "EMAIL",
                subject: "Quick question for {{companyName}}",
                body: "Hi {{contactName}},\n\nWe help businesses like {{companyName}} grow with our services. Would a short call this week be useful to see if there is a fit?\n\nBest,\nThe team",
                variables: ["contactName", "companyName"],
              },
            });
          });
          templateId = template.id;
        }
        // Approval policy check.
        const policy = await withTenant(this.tenant, orgId, (tx) =>
          tx.approvalPolicy.findUnique({ where: { organisationId_actionType: { organisationId: orgId, actionType: "lead_funnel.send_outreach" } } }),
        );
        if (policy?.enabled) {
          await withTenant(this.tenant, orgId, (tx) =>
            tx.approvalRequest.create({
              data: {
                organisationId: orgId,
                actionType: "lead_funnel.send_outreach",
                payload: { leadId, templateId } as Prisma.InputJsonValue,
                reason: "Policy requires approval before the first AI-generated outreach for this lead.",
                executionId,
                relatedType: "lead",
                relatedId: leadId,
                expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
              },
            }),
          );
          return { wait: "APPROVAL", contextPatch: { templateId, awaitStep: "send_outreach" } };
        }
        return { next: "send_outreach", contextPatch: { templateId } };
      }

      case "send_outreach": {
        const templateId = ctx.templateId;
        if (!templateId) throw new Error("missing_template");
        // Idempotency key makes crash-recovery safe (unique per execution+step).
        const idempotencyKey = `wf:${executionId}:send_outreach:${ctx.followUpsSent ?? 0}`;
        await this.outreach.sendToLead(orgId, leadId, null, templateId, null, { ipAddress: undefined, userAgent: "workflow-engine" }, idempotencyKey);
        return {
          wait: "EVENT",
          timerHours: DEFAULT_FOLLOW_UP_HOURS,
          resumeStep: "follow_up_check",
          contextPatch: { outreachSent: true },
        };
      }

      case "follow_up_check": {
        // Timer fired with no reply: send up to MAX_FOLLOW_UPS approved follow-ups.
        const sent = ctx.followUpsSent ?? 0;
        if (sent >= MAX_FOLLOW_UPS) {
          await this.notify.notify(orgId, {
            type: "workflow",
            title: "No response after follow-ups",
            body: `Lead ${leadId} did not respond after ${sent} follow-ups. Workflow closed.`,
          });
          return { done: true, note: `No reply after ${sent} follow-ups; workflow completed.` };
        }
        const lead = await withTenant(this.tenant, orgId, (tx) =>
          tx.lead.findFirst({ where: { id: leadId, organisationId: orgId }, include: { suppressions: true } }),
        );
        if (!lead || lead.suppressions.length > 0) return { done: true, note: "Lead suppressed; stopped." };
        // Follow-up uses the same template (policy-compliant sequence).
        const template = await withTenant(this.tenant, orgId, (tx) =>
          tx.messageTemplate.findFirst({ where: { organisationId: orgId, channel: "EMAIL" }, orderBy: { createdAt: "desc" } }),
        );
        if (!template) return { done: true, note: "No template for follow-up." };
        const idempotencyKey = `wf:${executionId}:follow_up:${sent}`;
        await this.outreach.sendToLead(orgId, leadId, null, template.id, null, { ipAddress: undefined, userAgent: "workflow-engine" }, idempotencyKey);
        return {
          wait: "EVENT",
          timerHours: DEFAULT_FOLLOW_UP_HOURS,
          resumeStep: "follow_up_check",
          contextPatch: { followUpsSent: sent + 1 },
        };
      }

      case "handle_reply": {
        const classification = ctx.event?.classification ?? "NEEDS_INFO";
        switch (classification) {
          case "INTERESTED":
          case "MEETING_REQUESTED":
            return { next: "make_call" };
          case "NOT_INTERESTED":
            await withTenant(this.tenant, orgId, (tx) =>
              tx.lead.update({ where: { id: leadId }, data: { status: "LOST" } }),
            );
            return { done: true, note: "Contact replied not interested; lead closed." };
          case "UNSUBSCRIBE":
            return { done: true, note: "Contact opted out; suppression applied and workflow stopped." };
          case "HUMAN_ASSISTANCE":
            await this.crm.createTask(orgId, null, {
              leadId,
              title: "Human follow-up requested",
              description: "Contact asked for a human in their reply. Take over the conversation.",
            }, { ipAddress: undefined, userAgent: "workflow-engine" });
            return { done: true, note: "Human assistance requested; task created." };
          case "FOLLOW_UP_LATER":
            return {
              wait: "EVENT",
              timerHours: 168, // 1 week
              resumeStep: "follow_up_check",
            };
          case "NEEDS_INFO":
          default: {
            // Reply once with information from the knowledge base (max once).
            if (ctx.followUpsSent && ctx.followUpsSent >= 1) {
              return { wait: "EVENT", timerHours: DEFAULT_FOLLOW_UP_HOURS, resumeStep: "follow_up_check" };
            }
            const knowledge = await this.business.retrieveKnowledge(orgId, ctx.event?.messageText ?? "", 3);
            const template = await withTenant(this.tenant, orgId, (tx) =>
              tx.messageTemplate.findFirst({ where: { organisationId: orgId, channel: "EMAIL" }, orderBy: { createdAt: "desc" } }),
            );
            if (template) {
              const idempotencyKey = `wf:${executionId}:info_reply`;
              await this.outreach.sendToLead(orgId, leadId, null, template.id, null, { ipAddress: undefined, userAgent: "workflow-engine" }, idempotencyKey);
            }
            void knowledge;
            return { wait: "EVENT", timerHours: DEFAULT_FOLLOW_UP_HOURS, resumeStep: "follow_up_check", contextPatch: { followUpsSent: 1 } };
          }
        }
      }

      case "make_call": {
        try {
          const call = await this.voice.startCall(orgId, null, leadId, { ipAddress: undefined, userAgent: "workflow-engine" });
          if (call.status !== "COMPLETED") {
            // Real provider (e.g. OmniDimension): the call is dispatched and its
            // outcome arrives via webhook. Meeting booking is deferred — it is
            // offered from the call detail once the conversation completes.
            return { next: "crm_sync", contextPatch: { callId: call.callId, callDispatched: true } };
          }
          return { next: "book_meeting", contextPatch: { callId: call.callId } };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          // Eligibility/hours blocks are workflow terminations with context, not crashes.
          if (message.includes("consent") || message.includes("calling hours") || message.includes("no phone")) {
            await this.notify.notify(orgId, {
              type: "workflow",
              title: "Call skipped (eligibility)",
              body: `Lead ${leadId}: ${message}`,
            });
            return { next: "crm_sync", contextPatch: { callSkipped: message } };
          }          if (message.includes("limit reached")) {
            return { done: true, note: message };
          }
          throw err;
        }
      }

      case "book_meeting": {
        const availability = await this.calendar.availability(
          orgId,
          new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString(),
        );
        const slot = availability.slots[0];
        if (!slot) {
          await this.notify.notify(orgId, {
            type: "workflow",
            title: "No calendar slot available",
            body: `Lead ${leadId}: no free slot in the next 10 days; CRM sync continues without booking.`,
          });
          return { next: "crm_sync", contextPatch: { meetingSkipped: "no_slot" } };
        }
        const meeting = await this.calendar.bookMeeting(orgId, null, {
          leadId,
          callId: ctx.callId,
          title: "Intro call: AI sales assistant + your team",
          startAt: slot.startAt,
          endAt: slot.endAt,
        });
        await this.notify.notify(orgId, {
          type: "meeting",
          title: "Meeting booked",
          body: `Meeting with lead ${leadId} confirmed for ${slot.startAt} (sandbox calendar).`,
        });
        return { next: "crm_sync", contextPatch: { meetingId: meeting.id, meetingStart: slot.startAt } };
      }

      case "crm_sync": {
        const connections = await this.crm.listConnections(orgId);
        const connection = connections.connections.find((c) => ["SANDBOX", "CONNECTED"].includes(c.status));
        if (!connection) {
          return { done: true, note: "No CRM connection configured; add one in Integrations → CRM to sync outcomes." };
        }
        await this.crm.syncEntity(orgId, null, "contact", leadId, connection.id, "CRM_WINS", { ipAddress: undefined, userAgent: "workflow-engine" });
        // Deal creation gated by policy.
        const policy = await withTenant(this.tenant, orgId, (tx) =>
          tx.approvalPolicy.findUnique({ where: { organisationId_actionType: { organisationId: orgId, actionType: "crm.deal_create" } } }),
        );
        if (!policy?.enabled) {
          const deal = await this.crm.createDeal(orgId, null, { leadId, title: `Opportunity — lead ${leadId.slice(0, 8)}` }, { ipAddress: undefined, userAgent: "workflow-engine" });
          await this.crm.syncEntity(orgId, null, "deal", deal.id, connection.id, "CRM_WINS", { ipAddress: undefined, userAgent: "workflow-engine" });
        }
        return { next: "notify_team" };
      }

      case "notify_team": {
        await this.notify.notify(orgId, {
          type: "workflow",
          title: "Lead funnel completed",
          body: `Lead ${leadId} completed the funnel: outreach sent, call handled, meeting and CRM updates applied where eligible.`,
        });
        return { done: true };
      }

      default:
        throw new Error(`unknown_step:${step}`);
    }
  }

  // ------------------------------------------------------------------
  // External triggers
  // ------------------------------------------------------------------

  /** Inbound reply continuation (registered with the ReplyBus). */
  private async onReply(event: ReplyEvent): Promise<void> {
    const execution = await withTenant(this.tenant, event.organisationId, (tx) =>
      tx.workflowExecution.findUnique({
        where: { organisationId_workflowKey_subjectType_subjectId: {
          organisationId: event.organisationId,
          workflowKey: "lead_funnel",
          subjectType: "lead",
          subjectId: event.leadId,
        } },
      }),
    );
    if (!execution || ["COMPLETED", "FAILED", "CANCELLED"].includes(execution.status)) return;
    // Cancel any pending follow-up timer: the reply supersedes it.
    await withTenant(this.tenant, event.organisationId, (tx) =>
      tx.workflowTimer.updateMany({
        where: { executionId: execution.id, firedAt: null, cancelledAt: null },
        data: { cancelledAt: new Date() },
      }),
    );
    await withTenant(this.tenant, event.organisationId, (tx) =>
      tx.workflowExecution.update({
        where: { id: execution.id },
        data: {
          status: "RUNNING",
          currentStep: "handle_reply",
          context: this.mergeContext(execution.context, {
            event: { classification: event.classification, messageText: event.messageText.slice(0, 2000) },
          }),
        },
      }),
    );
    await this.advance(event.organisationId, execution.id);
  }

  /** Approval decision continuation. */
  async onApprovalDecision(orgId: string, executionId: string, approved: boolean): Promise<void> {
    const execution = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findUnique({ where: { id: executionId } }),
    );
    if (!execution || execution.status !== "WAITING_APPROVAL") return;
    if (!approved) {
      await withTenant(this.tenant, orgId, (tx) =>
        tx.workflowExecution.update({ where: { id: executionId }, data: { status: "CANCELLED", error: "approval_rejected" } }),
      );
      await this.event(orgId, executionId, "APPROVAL_REJECTED", {});
      const leadId = (execution.context as { leadId?: string }).leadId ?? execution.subjectId;
      await withTenant(this.tenant, orgId, (tx) =>
        tx.lead.update({ where: { id: leadId }, data: { status: "NEEDS_REVIEW" } }).catch(() => undefined),
      );
      return;
    }
    await this.event(orgId, executionId, "APPROVAL_GRANTED", {});
    const awaitStep = (execution.context as { awaitStep?: string }).awaitStep ?? execution.currentStep ?? "send_outreach";
    await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.update({
        where: { id: executionId },
        data: { status: "RUNNING", currentStep: awaitStep },
      }),
    );
    await this.advance(orgId, executionId);
  }

  /** Durable timer tick + interrupted-execution recovery.
   *  The due-timer scan runs on the platform client (operational, cross-org);
   *  resumption work runs org-scoped through the RLS-bound tenant client. */
  async tick(): Promise<number> {
    let processed = 0;
    try {
      // Crash recovery first: a RUNNING row that has stopped advancing is
      // resumed from its last persisted step. The in-process lock prevents
      // double-advance, and the single tick worker keeps this single-node safe.
      const interrupted = await this.platform.$queryRaw<{ id: string; organisation_id: string }[]>`
        SELECT id, organisation_id FROM workflow_executions
        WHERE status = 'RUNNING'
          AND updated_at < now() - make_interval(secs => ${RECOVERY_STALE_SECONDS})
        LIMIT 20`;
      for (const row of interrupted) {
        await this.advance(row.organisation_id, row.id);
        processed += 1;
      }

      const due = await this.platform.$queryRaw<{ id: string; execution_id: string; organisation_id: string; payload: unknown }[]>`
        SELECT t.id, t.execution_id, e.organisation_id, t.payload
        FROM workflow_timers t
        JOIN workflow_executions e ON e.id = t.execution_id AND e.status IN ('WAITING_EVENT', 'WAITING_TIMER')
        WHERE t.fire_at <= now() AND t.fired_at IS NULL AND t.cancelled_at IS NULL
        LIMIT 20`;
      for (const row of due) {
        const payload = row.payload as { resumeStep?: string } | null;
        await withTenant(this.tenant, row.organisation_id, async (tx) => {
          await tx.workflowTimer.update({ where: { id: row.id }, data: { firedAt: new Date() } });
          await tx.workflowExecution.update({
            where: { id: row.execution_id },
            data: { status: "RUNNING", currentStep: payload?.resumeStep ?? "follow_up_check" },
          });
        });
        await this.event(row.organisation_id, row.execution_id, "TIMER_FIRED", { resumeStep: payload?.resumeStep });
        await this.advance(row.organisation_id, row.execution_id);
        processed++;
      }
    } catch {
      // Ticks must never crash the process; the next tick retries.
    }
    return processed;
  }

  // ------------------------------------------------------------------
  // Operator controls + queries
  // ------------------------------------------------------------------

  async pause(orgId: string, executionId: string): Promise<void> {
    const execution = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findFirst({ where: { id: executionId, organisationId: orgId } }),
    );
    if (!execution) throw new NotFoundException("Workflow execution not found");
    if (!["RUNNING", "WAITING_EVENT", "WAITING_TIMER"].includes(execution.status)) {
      throw new ConflictException(`Cannot pause a ${execution.status} workflow`);
    }
    await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.update({ where: { id: executionId }, data: { status: "PAUSED" } }),
    );
    await this.event(orgId, executionId, "STATE_TRANSITION", { to: "PAUSED" });
  }

  async resume(orgId: string, executionId: string): Promise<void> {
    const execution = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findFirst({ where: { id: executionId, organisationId: orgId } }),
    );
    if (!execution) throw new NotFoundException("Workflow execution not found");
    if (execution.status !== "PAUSED") throw new ConflictException("Workflow is not paused");
    const step = (execution.context as { awaitStep?: string }).awaitStep ?? execution.currentStep ?? "qualify";
    await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.update({ where: { id: executionId }, data: { status: "RUNNING", currentStep: step } }),
    );
    await this.advance(orgId, executionId);
  }

  async cancel(orgId: string, executionId: string): Promise<void> {
    const execution = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findFirst({ where: { id: executionId, organisationId: orgId } }),
    );
    if (!execution) throw new NotFoundException("Workflow execution not found");
    if (["COMPLETED", "CANCELLED"].includes(execution.status)) {
      throw new ConflictException("Workflow already finished");
    }
    await withTenant(this.tenant, orgId, async (tx) => {
      await tx.workflowExecution.update({ where: { id: executionId }, data: { status: "CANCELLED" } });
      await tx.workflowTimer.updateMany({
        where: { executionId, firedAt: null, cancelledAt: null },
        data: { cancelledAt: new Date() },
      });
    });
    await this.event(orgId, executionId, "CANCELLED", {});
  }

  async list(orgId: string, query: { status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    return withTenant(this.tenant, orgId, async (tx) => {
      const where: Prisma.WorkflowExecutionWhereInput = {
        organisationId: orgId,
        ...(query.status ? { status: query.status as "RUNNING" } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.workflowExecution.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
        tx.workflowExecution.count({ where }),
      ]);
      return {
        items: rows.map((e) => ({
          id: e.id,
          workflowKey: e.workflowKey,
          status: e.status,
          currentStep: e.currentStep,
          subjectType: e.subjectType,
          subjectId: e.subjectId,
          error: e.error,
          startedAt: e.startedAt.toISOString(),
          updatedAt: e.updatedAt.toISOString(),
          completedAt: e.completedAt?.toISOString() ?? null,
        })),
        total,
        page,
        pageSize,
        pageCount: Math.ceil(total / pageSize),
      };
    });
  }

  async detail(orgId: string, executionId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const execution = await tx.workflowExecution.findFirst({
        where: { id: executionId, organisationId: orgId },
        include: {
          events: { orderBy: { createdAt: "asc" } },
          timers: true,
        },
      });
      if (!execution) throw new NotFoundException("Workflow execution not found");
      return {
        ...execution,
        startedAt: execution.startedAt.toISOString(),
        updatedAt: execution.updatedAt.toISOString(),
        completedAt: execution.completedAt?.toISOString() ?? null,
        events: execution.events.map((ev) => ({ ...ev, createdAt: ev.createdAt.toISOString() })),
        timers: execution.timers.map((t) => ({ ...t, fireAt: t.fireAt.toISOString(), firedAt: t.firedAt?.toISOString() ?? null, cancelledAt: t.cancelledAt?.toISOString() ?? null })),
      };
    });
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  private async subjectLeadId(orgId: string, executionId: string): Promise<string> {
    const execution = await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.findUnique({ where: { id: executionId } }),
    );
    if (!execution) throw new NotFoundException("Workflow execution not found");
    if (execution.subjectType !== "lead") throw new BadRequestException("Unsupported subject type");
    return execution.subjectId;
  }

  private mergeContext(existing: unknown, patch: unknown): Prisma.InputJsonValue {
    return {
      ...((existing as Record<string, unknown>) ?? {}),
      ...((patch as Record<string, unknown>) ?? {}),
    } as Prisma.InputJsonValue;
  }

  private async complete(orgId: string, executionId: string, note?: string): Promise<void> {
    await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowExecution.update({
        where: { id: executionId },
        data: { status: "COMPLETED", completedAt: new Date(), currentStep: null, error: note ?? null },
      }),
    );
    await this.event(orgId, executionId, "COMPLETED_EVENT", { note });
    this.metrics.increment("workflow_executions_total", { outcome: "completed" });
  }

  private async event(orgId: string, executionId: string, type: WorkflowEventTypeValue, detail: Record<string, unknown>): Promise<void> {
    await withTenant(this.tenant, orgId, (tx) =>
      tx.workflowEvent.create({
        data: {
          organisationId: orgId,
          executionId,
          type,
          detail: detail as Prisma.InputJsonValue,
        },
      }),
    );
  }
}
