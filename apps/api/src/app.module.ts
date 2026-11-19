import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AppEnv, parseEnv } from "./config/env";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { OrganisationsModule } from "./organisations/organisations.module";
import { HealthModule } from "./health/health.module";
import { JwtAuthGuard } from "./auth/jwt-auth.guard";
import { OrganisationGuard } from "./auth/organisation.guard";
import { PermissionsGuard } from "./auth/permissions.guard";
import { HttpExceptionFilter } from "./common/http-exception.filter";
import { LlmModule } from "./llm/llm.module";
import { CommonModule } from "./common/common.module";
import { UsageModule } from "./usage/usage.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { AgentsModule } from "./agents/agents.module";
import { RbacModule } from "./rbac/rbac.module";
import { BusinessModule } from "./business/business.module";
import { LeadsModule } from "./leads/leads.module";
import { OutreachModule } from "./outreach/outreach.module";
import { VoiceModule } from "./voice/voice.module";
import { CrmModule } from "./crm/crm.module";
import { WorkflowsModule } from "./workflows/workflows.module";
import { AnalyticsModule } from "./analytics/analytics.module";
import { BillingModule } from "./billing/billing.module";
import { IntegrationsModule } from "./integrations/integrations.module";
import { EventsModule } from "./events/events.module";
import { TelemetryModule } from "./telemetry/telemetry.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: parseEnv,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => [
        { ttl: 60_000, limit: config.get("RATE_LIMIT_PER_MINUTE", { infer: true }) },
      ],
    }),
    // Infrastructure
    PrismaModule,
    LlmModule,
    CommonModule,
    TelemetryModule,
    EventsModule,
    UsageModule,
    NotificationsModule,
    // Domain
    AuthModule,
    OrganisationsModule,
    BusinessModule,
    AgentsModule,
    RbacModule,
    LeadsModule,
    OutreachModule,
    VoiceModule,
    CrmModule,
    WorkflowsModule,
    AnalyticsModule,
    BillingModule,
    IntegrationsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: OrganisationGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
