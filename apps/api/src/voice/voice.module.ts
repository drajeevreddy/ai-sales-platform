import { Module } from "@nestjs/common";
import { VoiceService } from "./voice.service";
import { VoiceController } from "./voice.controller";
import { OmniDimWebhookController } from "./omnidim-webhook.controller";
import { AuditService } from "../audit/audit.service";
import { AgentsModule } from "../agents/agents.module";
import { IntegrationsModule } from "../integrations/integrations.module";
import { CalendarService } from "../calendar/calendar.service";

@Module({
  imports: [AgentsModule, IntegrationsModule],
  controllers: [VoiceController, OmniDimWebhookController],
  providers: [VoiceService, AuditService, CalendarService],
  exports: [VoiceService, CalendarService],
})
export class VoiceModule {}
