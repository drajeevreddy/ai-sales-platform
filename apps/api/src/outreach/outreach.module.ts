import { Module } from "@nestjs/common";
import { OutreachService } from "./outreach.service";
import { OutreachController, WebhooksController } from "./outreach.controller";
import { ReplyBus } from "./reply-bus";
import { AuditService } from "../audit/audit.service";
import { AgentsModule } from "../agents/agents.module";

@Module({
  imports: [AgentsModule],
  controllers: [OutreachController, WebhooksController],
  providers: [OutreachService, ReplyBus, AuditService],
  exports: [OutreachService, ReplyBus],
})
export class OutreachModule {}
