import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@platform/db";
import { AppEnv } from "../config/env";

function prismaLogLevel(level: AppEnv["LOG_LEVEL"]): ("query" | "info" | "warn" | "error")[] {
  if (level === "debug") return ["query", "info", "warn", "error"];
  if (level === "info") return ["info", "warn", "error"];
  return ["warn", "error"];
}

/** Platform client (role app_owner) — ADR-0002.
 *  Only for: authentication, membership, invitations, organisation lifecycle,
 *  platform audit events, and health checks. Never for tenant business data. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<AppEnv, true>) {
    super({
      datasources: { db: { url: config.get("DATABASE_URL", { infer: true }) } },
      log: prismaLogLevel(config.get("LOG_LEVEL", { infer: true })),
    });
  }
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** Tenant client (role app_user, RLS-enforced) — ADR-0002.
 *  Always use with withTenant(organisationId, fn) from @platform/db. */
@Injectable()
export class TenantPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<AppEnv, true>) {
    super({
      datasources: { db: { url: config.get("DATABASE_TENANT_URL", { infer: true }) } },
      log: prismaLogLevel(config.get("LOG_LEVEL", { infer: true })),
    });
  }
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
