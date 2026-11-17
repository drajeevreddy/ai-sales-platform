import { Module } from "@nestjs/common";
import { LeadsService } from "./leads.service";
import { LeadsController } from "./leads.controller";
import { AuditService } from "../audit/audit.service";
import { AgentsModule } from "../agents/agents.module";

@Module({
  imports: [AgentsModule],
  controllers: [LeadsController],
  providers: [LeadsService, AuditService],
  exports: [LeadsService],
})
export class LeadsModule {}
