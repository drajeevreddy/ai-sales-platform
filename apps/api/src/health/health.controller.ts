import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators";
import { PrismaService, TenantPrismaService } from "../prisma/prisma.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(
    private readonly platform: PrismaService,
    private readonly tenant: TenantPrismaService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Liveness probe" })
  live() {
    return { status: "ok" };
  }

  @Public()
  @Get("ready")
  @ApiOperation({ summary: "Readiness probe: verifies both database connections" })
  async ready() {
    try {
      await Promise.all([
        this.platform.$queryRaw`SELECT 1`,
        this.tenant.$queryRaw`SELECT 1`,
      ]);
    } catch {
      throw new ServiceUnavailableException("Database unavailable");
    }
    return { status: "ok" };
  }
}
