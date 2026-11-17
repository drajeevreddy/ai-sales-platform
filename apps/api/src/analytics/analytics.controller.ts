import { Controller, Get, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentMembership, OrganisationScoped, RequirePermissions } from "../common/decorators";
import { AnalyticsService } from "./analytics.service";

@ApiTags("analytics")
@Controller("analytics")
@OrganisationScoped()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get("overview")
  @RequirePermissions("org:read")
  @ApiOperation({ summary: "Funnel metrics aggregated from persisted records" })
  async overview(
    @CurrentMembership() m: { organisationId: string },
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    return { data: await this.analytics.overview(m.organisationId, from, to) };
  }

  @Get("timeseries")
  @RequirePermissions("org:read")
  async timeseries(
    @CurrentMembership() m: { organisationId: string },
    @Query("metric") metric?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    const safeMetric = metric === "messages" || metric === "calls" ? metric : "leads";
    return { data: await this.analytics.timeseries(m.organisationId, safeMetric, from, to) };
  }
}
