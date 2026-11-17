import { Module } from "@nestjs/common";
import { CrmService } from "./crm.service";
import { CrmController } from "./crm.controller";
import { AuditService } from "../audit/audit.service";

@Module({
  controllers: [CrmController],
  providers: [CrmService, AuditService],
  exports: [CrmService],
})
export class CrmModule {}
