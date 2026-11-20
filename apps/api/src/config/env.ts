import { z } from "zod";

const postgresUrl = z
  .string()
  .refine(
    (v) => v.startsWith("postgresql://") || v.startsWith("postgres://"),
    "must be a PostgreSQL connection string",
  );

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  DATABASE_URL: postgresUrl,
  DATABASE_TENANT_URL: postgresUrl,
  REDIS_URL: z.string().default("redis://localhost:6379"),

  JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
  JWT_REFRESH_SECRET: z.string().min(32, "must be at least 32 characters"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),

  WEB_APP_ORIGIN: z.string().default("http://localhost:3000"),
  /** Override the `Secure` flag on auth cookies. Defaults to true in production.
   *  Set to "false" only for an HTTP-only deployment (no TLS) — browsers will
   *  otherwise discard the cookies and every authenticated request will 401. */
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  /** Per-IP global rate limit. Raise only in controlled load-test environments. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().max(100_000).default(300),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function parseEnv(raw: Record<string, unknown>): AppEnv {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
