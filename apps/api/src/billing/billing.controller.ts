import { Body, Controller, Get, Post, Req } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { IsIn } from "class-validator";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  Public,
  RequirePermissions,
  RequestMeta,
  extractRequestMeta,
} from "../common/decorators";
import { BillingService } from "./billing.service";

class CheckoutDto {
  @IsIn(["FREE", "STARTER", "GROWTH", "ENTERPRISE"]) plan!: "FREE" | "STARTER" | "GROWTH" | "ENTERPRISE";
}

@ApiTags("billing")
@Controller()
@OrganisationScoped()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get("billing/subscription")
  @RequirePermissions("org:read")
  async subscription(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.billing.subscription(m.organisationId) };
  }

  @Post("billing/checkout")
  @RequirePermissions("billing:manage")
  @ApiOperation({ summary: "SANDBOX plan activation (real payments require Razorpay credentials)" })
  async checkout(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Body() dto: CheckoutDto,
    @Req() req: Request,
  ) {
    const meta: RequestMeta = extractRequestMeta(req);
    return { data: await this.billing.sandboxCheckout(m.organisationId, user.id, dto.plan, meta) };
  }
}

@ApiTags("webhooks")
@Controller("webhooks")
export class PaymentWebhookController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  @Post("razorpay")
  async razorpay(@Req() req: Request & { rawBody?: string }) {
    const signature = req.headers["x-razorpay-signature"] as string | undefined;
    return { data: await this.billing.handleRazorpayWebhook(req.rawBody ?? JSON.stringify(req.body), signature) };
  }
}
