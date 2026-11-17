import { Body, Controller, Get, Param, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  CurrentMembership,
  CurrentUser,
  OrganisationScoped,
  RequirePermissions,
} from "../common/decorators";
import { IntegrationsService, ProviderType } from "./integrations.service";
import { ConfigureIntegrationDto } from "./integrations.dto";

@ApiTags("integrations")
@Controller("integrations")
@OrganisationScoped()
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  @RequirePermissions("integrations:read")
  @ApiOperation({ summary: "Provider cards with truthful connection status" })
  async list(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.integrations.list(m.organisationId) };
  }

  @Put(":providerType/:provider")
  @RequirePermissions("integrations:manage")
  async configure(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("providerType") providerType: string,
    @Param("provider") provider: string,
    @Body() dto: ConfigureIntegrationDto,
  ) {
    await this.integrations.configure(
      m.organisationId,
      user.id,
      providerType as ProviderType,
      provider,
      { config: dto.config, secrets: dto.secrets },
      { ipAddress: undefined, userAgent: "api" },
    );
    return { data: { success: true } };
  }

  @Post(":providerType/:provider/test")
  @RequirePermissions("integrations:manage")
  async test(
    @CurrentMembership() m: { organisationId: string },
    @Param("providerType") providerType: string,
    @Param("provider") provider: string,
  ) {
    return { data: await this.integrations.test(m.organisationId, providerType as ProviderType, provider) };
  }

  @Post(":providerType/:provider/activate-sandbox")
  @RequirePermissions("integrations:manage")
  @ApiOperation({ summary: "Explicitly activate sandbox mode for a provider (audited)" })
  async activateSandbox(
    @CurrentUser() user: { id: string },
    @CurrentMembership() m: { organisationId: string },
    @Param("providerType") providerType: string,
    @Param("provider") provider: string,
  ) {
    return {
      data: await this.integrations.activateSandbox(
        m.organisationId,
        user.id,
        providerType as ProviderType,
        provider,
        { ipAddress: undefined, userAgent: "api" },
      ),
    };
  }
}
