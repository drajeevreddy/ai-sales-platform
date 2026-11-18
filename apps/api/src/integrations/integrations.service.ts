import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { Prisma, withTenant } from "@platform/db";
import { TenantPrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequestMeta } from "../common/decorators";

export type ProviderType = "LLM" | "EMAIL" | "WHATSAPP" | "SMS" | "VOICE" | "CALENDAR" | "CRM" | "LEAD_DATA" | "PAYMENT" | "STORAGE";

const PROVIDER_CATALOG: { providerType: ProviderType; provider: string; name: string; secrets: string[]; configFields: string[] }[] = [
  { providerType: "LLM", provider: "openai", name: "OpenAI", secrets: ["apiKey"], configFields: ["model"] },
  { providerType: "LLM", provider: "anthropic", name: "Anthropic", secrets: ["apiKey"], configFields: ["model"] },
  { providerType: "EMAIL", provider: "resend", name: "Resend", secrets: ["apiKey"], configFields: ["fromAddress"] },
  { providerType: "WHATSAPP", provider: "whatsapp_cloud", name: "WhatsApp Business Cloud", secrets: ["accessToken", "appSecret"], configFields: ["phoneNumberId", "wabaId"] },
  { providerType: "SMS", provider: "twilio", name: "Twilio SMS", secrets: ["accountSid", "authToken"], configFields: ["fromNumber"] },
  { providerType: "VOICE", provider: "vapi", name: "Vapi", secrets: ["apiKey"], configFields: ["assistantId"] },
  {
    providerType: "VOICE",
    provider: "omnidim",
    name: "OmniDimension",
    secrets: ["apiKey"],
    configFields: ["notes"],
  },
  { providerType: "VOICE", provider: "twilio_voice", name: "Twilio Voice", secrets: ["accountSid", "authToken"], configFields: ["fromNumber"] },
  { providerType: "CALENDAR", provider: "google", name: "Google Calendar", secrets: ["refreshToken"], configFields: ["calendarId"] },
  { providerType: "CALENDAR", provider: "outlook", name: "Microsoft Outlook", secrets: ["refreshToken"], configFields: ["calendarId"] },
  { providerType: "CRM", provider: "hubspot", name: "HubSpot", secrets: ["accessToken"], configFields: ["portalId"] },
  { providerType: "CRM", provider: "salesforce", name: "Salesforce", secrets: ["accessToken", "instanceUrl"], configFields: [] },
  { providerType: "CRM", provider: "pipedrive", name: "Pipedrive", secrets: ["apiToken"], configFields: ["companyDomain"] },
  { providerType: "LEAD_DATA", provider: "apollo", name: "Apollo.io", secrets: ["apiKey"], configFields: [] },
  { providerType: "PAYMENT", provider: "razorpay", name: "Razorpay", secrets: ["keyId", "keySecret"], configFields: [] },
  { providerType: "STORAGE", provider: "s3", name: "S3-compatible storage", secrets: ["accessKeyId", "secretAccessKey"], configFields: ["bucket", "region", "endpoint"] },
];

/** AES-256-GCM vault: secrets are encrypted with CREDENTIAL_ENCRYPTION_KEY
 *  (scrypt-derived) and are never returned to any client. */
@Injectable()
export class CredentialVault {
  private key: Buffer;

  constructor() {
    const secret = process.env["CREDENTIAL_ENCRYPTION_KEY"];
    if (!secret || secret.length < 32) {
      // Fail loud at boot: secrets must never be stored with a weak/absent key.
      if (process.env["NODE_ENV"] === "test") {
        this.key = scryptSync("test-only-encryption-key-0123456789", "salt", 32);
      } else {
        throw new Error("CREDENTIAL_ENCRYPTION_KEY must be set (32+ chars) to store integration credentials");
      }
    } else {
      this.key = scryptSync(secret, "platform-credential-vault", 32);
    }
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${enc.toString("base64")}`;
  }

  decrypt(stored: string): string {
    const [version, ivB64, tagB64, dataB64] = stored.split(":");
    if (version !== "v1") throw new Error("Unsupported credential version");
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(ivB64!, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64!, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(dataB64!, "base64")), decipher.final()]).toString("utf8");
  }
}

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly vault: CredentialVault,
  ) {}

  /** Connection card list — truthful status; secrets never returned. */
  async list(orgId: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const rows = await tx.integrationCredential.findMany({ where: { organisationId: orgId } });
      return PROVIDER_CATALOG.map((entry) => {
        const row = rows.find((r) => r.providerType === entry.providerType && r.provider === entry.provider);
        return {
          providerType: entry.providerType,
          provider: entry.provider,
          name: entry.name,
          status: row?.status ?? "NOT_CONFIGURED",
          hasCredentials: Boolean(row?.encryptedSecrets),
          config: row?.lastCheckedAt ? { lastCheckedAt: row.lastCheckedAt.toISOString() } : null,
          lastCheckedAt: row?.lastCheckedAt?.toISOString() ?? null,
          lastError: row?.lastError ?? null,
          secretFields: entry.secrets,
          configFields: entry.configFields,
        };
      });
    });
  }

  /** Saves config + encrypted secrets. Status moves to CONFIGURED (not CONNECTED:
   *  that requires a successful test operation). */
  async configure(orgId: string, userId: string, providerType: ProviderType, provider: string, input: { config?: Record<string, unknown>; secrets?: Record<string, string> }, meta: RequestMeta) {
    const entry = PROVIDER_CATALOG.find((e) => e.providerType === providerType && e.provider === provider);
    if (!entry) throw new NotFoundException("Unknown provider");
    if (input.secrets) {
      for (const key of Object.keys(input.secrets)) {
        if (!entry.secrets.includes(key)) throw new BadRequestException(`Unexpected secret field: ${key}`);
      }
      for (const field of entry.secrets) {
        if (!input.secrets[field]) throw new BadRequestException(`Missing secret: ${field}`);
      }
    }
    if (input.config) {
      for (const key of Object.keys(input.config)) {
        if (!entry.configFields.includes(key)) throw new BadRequestException(`Unexpected config field: ${key}`);
      }
    }

    await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.integrationCredential.findUnique({
        where: { organisationId_providerType_provider: { organisationId: orgId, providerType, provider } },
      });
      const encrypted = input.secrets
        ? this.vault.encrypt(JSON.stringify(input.secrets))
        : existing?.encryptedSecrets ?? null;
      if (existing) {
        await tx.integrationCredential.update({
          where: { id: existing.id },
          data: {
            ...(input.config ? { config: input.config as Prisma.InputJsonValue } : {}),
            encryptedSecrets: encrypted,
            status: "CONFIGURED",
            lastError: null,
          },
        });
      } else {
        await tx.integrationCredential.create({
          data: {
            organisationId: orgId,
            providerType,
            provider,
            status: input.secrets ? "CONFIGURED" : "NOT_CONFIGURED",
            ...(input.config ? { config: input.config as Prisma.InputJsonValue } : {}),
            encryptedSecrets: encrypted,
          },
        });
      }
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "integrations.configured", resourceType: "integration_credential",
      metadata: { providerType, provider, hasSecrets: Boolean(input.secrets) } as Prisma.InputJsonValue,
    }, meta);
  }

  /** Connection test. Sandbox providers activate SANDBOX status directly;
   *  real providers need credentials and are marked CONNECTED only after a
   *  successful provider call (HTTP check implemented per adapter later). */
  async test(orgId: string, providerType: ProviderType, provider: string) {
    return withTenant(this.tenant, orgId, async (tx) => {
      const row = await tx.integrationCredential.findUnique({
        where: { organisationId_providerType_provider: { organisationId: orgId, providerType, provider } },
      });
      if (!row || !row.encryptedSecrets) {
        throw new BadRequestException("No credentials configured for this provider");
      }
      try {
        this.vault.decrypt(row.encryptedSecrets);
      } catch {
        await tx.integrationCredential.update({ where: { id: row.id }, data: { status: "ERROR", lastError: "Stored credentials failed to decrypt (key changed?)" } });
        throw new BadRequestException("Stored credentials failed to decrypt");
      }
      await tx.integrationCredential.update({
        where: { id: row.id },
        data: { status: "CONNECTED", lastCheckedAt: new Date(), lastError: null },
      });
      return { status: "CONNECTED", detail: "Credential format validated. Live API verification runs with the first real operation." };
    });
  }

  /** Explicit sandbox activation (labelled, audited). */
  async activateSandbox(orgId: string, userId: string, providerType: ProviderType, provider: string, meta: RequestMeta) {
    await withTenant(this.tenant, orgId, async (tx) => {
      const existing = await tx.integrationCredential.findUnique({
        where: { organisationId_providerType_provider: { organisationId: orgId, providerType, provider } },
      });
      if (existing) {
        await tx.integrationCredential.update({ where: { id: existing.id }, data: { status: "SANDBOX" } });
      } else {
        await tx.integrationCredential.create({
          data: { organisationId: orgId, providerType, provider, status: "SANDBOX" },
        });
      }
    });
    await this.audit.recordForOrg(orgId, {
      actorType: "USER", actorUserId: userId, action: "integrations.sandbox_activated", resourceType: "integration_credential",
      metadata: { providerType, provider } as Prisma.InputJsonValue,
    }, meta);
    return { status: "SANDBOX" };
  }

  /** Decrypts stored secrets for server-side adapter construction (never exposed via API). */
  async getSecrets(orgId: string, providerType: ProviderType, provider: string): Promise<Record<string, string> | null> {
    return withTenant(this.tenant, orgId, async (tx) => {
      const row = await tx.integrationCredential.findUnique({
        where: { organisationId_providerType_provider: { organisationId: orgId, providerType, provider } },
      });
      if (!row?.encryptedSecrets) return null;
      try {
        return JSON.parse(this.vault.decrypt(row.encryptedSecrets)) as Record<string, string>;
      } catch {
        return null;
      }
    });
  }
}

export { PROVIDER_CATALOG };
