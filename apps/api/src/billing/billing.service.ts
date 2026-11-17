import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import { withTenant } from "@platform/db";
import { PLAN_LIMITS } from "@platform/config";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { UsageService } from "../usage/usage.service";
import { RequestMeta } from "../common/decorators";

/**
 * PaymentProvider seam (ARCHITECTURE.md §11/§13). Razorpay is the initial
 * India-focused provider; without RAZORPAY_KEY_ID/SECRET the checkout webhook
 * fails closed (503) and the sandbox checkout path is the only way to change
 * plans — every plan change is audited and clearly labelled sandbox.
 */
@Injectable()
export class BillingService {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly usage: UsageService,
  ) {}

  async subscription(orgId: string) {
    const snapshot = await this.usage.usageSnapshot(orgId);
    const subscription = await this.platform.subscription.findFirst({
      where: { organisationId: orgId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });
    const history = await withTenant(this.tenant, orgId, (tx) =>
      tx.subscription.findMany({ where: { organisationId: orgId }, orderBy: { createdAt: "desc" }, take: 20 }),
    );
    return {
      plan: snapshot.plan,
      limits: PLAN_LIMITS[(snapshot.plan as keyof typeof PLAN_LIMITS) ?? "FREE"],
      usage: snapshot.usage,
      paymentProviderConfigured: Boolean(process.env["RAZORPAY_KEY_ID"] && process.env["RAZORPAY_KEY_SECRET"]),
      subscription: subscription
        ? { ...subscription, currentPeriodStart: subscription.currentPeriodStart.toISOString(), currentPeriodEnd: subscription.currentPeriodEnd.toISOString(), createdAt: subscription.createdAt.toISOString() }
        : null,
      history: history.map((h) => ({ id: h.id, plan: h.plan, status: h.status, createdAt: h.createdAt.toISOString() })),
    };
  }

  /** SANDBOX checkout: activates the plan immediately without payment.
   *  Real Razorpay flow activates only on a signature-verified webhook. */
  async sandboxCheckout(orgId: string, userId: string, plan: "FREE" | "STARTER" | "GROWTH" | "ENTERPRISE", meta: RequestMeta) {
    const previous = await this.platform.subscription.findFirst({
      where: { organisationId: orgId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });
    await this.platform.subscription.updateMany({
      where: { organisationId: orgId, status: "ACTIVE" },
      data: { status: "SUPERSEDED" },
    });
    const subscription = await this.platform.subscription.create({
      data: {
        organisationId: orgId,
        plan,
        status: "ACTIVE",
        limits: { activatedVia: "sandbox_checkout" },
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
        paymentProvider: "sandbox",
      },
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER",
      actorUserId: userId,
      action: "billing.plan_changed",
      resourceType: "subscription",
      resourceId: subscription.id,
      metadata: { from: previous?.plan ?? "FREE", to: plan, mode: "sandbox" } as Record<string, unknown>,
    }, meta);
    return { id: subscription.id, plan, mode: "sandbox" };
  }

  /** Razorpay webhook with HMAC-SHA256 signature verification (fails closed). */
  verifyRazorpayWebhook(rawBody: string, signature: string | undefined): boolean {
    const secret = process.env["RAZORPAY_WEBHOOK_SECRET"];
    if (!secret || !signature) return false;
    const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async handleRazorpayWebhook(rawBody: string, signature: string | undefined): Promise<{ handled: boolean }> {
    if (!this.verifyRazorpayWebhook(rawBody, signature)) {
      throw new ServiceUnavailableException("Payment webhook not configured or signature invalid");
    }
    const event = JSON.parse(rawBody) as { event?: string; payload?: { subscription?: { entity?: { id?: string; notes?: { organisationId?: string } } } } };
    const orgId = event.payload?.subscription?.entity?.notes?.organisationId;
    const externalId = event.payload?.subscription?.entity?.id;
    if (event.event === "subscription.activated" && orgId && externalId) {
      await this.platform.subscription.updateMany({
        where: { organisationId: orgId, status: "ACTIVE" },
        data: { status: "SUPERSEDED" },
      });
      await this.platform.subscription.create({
        data: {
          organisationId: orgId,
          plan: "GROWTH",
          status: "ACTIVE",
          limits: { activatedVia: "razorpay_webhook" },
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
          paymentProvider: "razorpay",
          externalId,
        },
      });
      return { handled: true };
    }
    if (event.event === "subscription.cancelled" && orgId) {
      await this.platform.subscription.updateMany({
        where: { organisationId: orgId, paymentProvider: "razorpay", status: "ACTIVE" },
        data: { status: "CANCELLED" },
      });
      return { handled: true };
    }
    throw new BadRequestException("Unhandled payment webhook event");
  }
}
