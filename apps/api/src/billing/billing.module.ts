import { Module } from "@nestjs/common";
import { BillingService } from "./billing.service";
import { BillingController, PaymentWebhookController } from "./billing.controller";
import { AuditService } from "../audit/audit.service";

@Module({
  controllers: [BillingController, PaymentWebhookController],
  providers: [BillingService, AuditService],
})
export class BillingModule {}
