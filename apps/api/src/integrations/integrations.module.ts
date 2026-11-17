import { Module } from "@nestjs/common";
import { IntegrationsService, CredentialVault } from "./integrations.service";
import { IntegrationsController } from "./integrations.controller";
import { AuditService } from "../audit/audit.service";

@Module({
  controllers: [IntegrationsController],
  providers: [IntegrationsService, CredentialVault, AuditService],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
