import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { TokenService } from "./token.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { OrganisationGuard } from "./organisation.guard";
import { PermissionsGuard } from "./permissions.guard";
import { AuditService } from "../audit/audit.service";
import { AppEnv } from "../config/env";

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        secret: config.get("JWT_ACCESS_SECRET", { infer: true }),
        signOptions: { expiresIn: config.get("ACCESS_TOKEN_TTL_SECONDS", { infer: true }) },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TokenService, AuditService, JwtAuthGuard, OrganisationGuard, PermissionsGuard],
  exports: [AuthService, TokenService],
})
export class AuthModule {}
