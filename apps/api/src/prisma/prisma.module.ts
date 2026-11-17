import { Global, Module } from "@nestjs/common";
import { PrismaService, TenantPrismaService } from "./prisma.service";

@Global()
@Module({
  providers: [PrismaService, TenantPrismaService],
  exports: [PrismaService, TenantPrismaService],
})
export class PrismaModule {}
