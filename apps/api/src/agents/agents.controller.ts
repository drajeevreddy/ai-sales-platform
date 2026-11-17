import { Controller, Get, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentMembership, OrganisationScoped, RequirePermissions } from "../common/decorators";
import { AgentsService } from "./agents.service";

@ApiTags("agents")
@Controller("agents")
@OrganisationScoped()
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  @RequirePermissions("org:read")
  @ApiOperation({ summary: "Agent cards with real execution statistics" })
  async list(@CurrentMembership() m: { organisationId: string }) {
    return { data: await this.agents.agentCards(m.organisationId) };
  }

  @Post(":type/enable")
  @RequirePermissions("settings:manage")
  async enable(@CurrentMembership() m: { organisationId: string }, @Param("type") type: string) {
    await this.agents.setAgentEnabled(m.organisationId, type as "LEAD_GENERATION", true);
    return { data: { success: true } };
  }

  @Post(":type/disable")
  @RequirePermissions("settings:manage")
  async disable(@CurrentMembership() m: { organisationId: string }, @Param("type") type: string) {
    await this.agents.setAgentEnabled(m.organisationId, type as "LEAD_GENERATION", false);
    return { data: { success: true } };
  }
}
