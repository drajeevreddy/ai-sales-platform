import { Module } from "@nestjs/common";
import { WorkflowEngine } from "./workflow.engine";
import { ApprovalsService } from "./approvals.service";
import { WorkflowsController } from "./workflows.controller";
import { AuditService } from "../audit/audit.service";
import { AgentsModule } from "../agents/agents.module";
import { OutreachModule } from "../outreach/outreach.module";
import { VoiceModule } from "../voice/voice.module";
import { CrmModule } from "../crm/crm.module";
import { BusinessModule } from "../business/business.module";

@Module({
  imports: [AgentsModule, OutreachModule, VoiceModule, CrmModule, BusinessModule],
  controllers: [WorkflowsController],
  providers: [WorkflowEngine, ApprovalsService, AuditService],
  exports: [WorkflowEngine, ApprovalsService],
})
export class WorkflowsModule {}
