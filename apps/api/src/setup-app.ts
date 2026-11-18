import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppEnv } from "./config/env";
import { TelemetryMiddleware } from "./telemetry/telemetry.middleware";

/** Shared application configuration used by main.ts and the test harness. */
export function setupApp(app: INestApplication, opts: { docs?: boolean } = {}): void {
  const config = app.get(ConfigService<AppEnv, true>);

  const telemetry = app.get(TelemetryMiddleware);
  app.use(telemetry.use.bind(telemetry));
  app.use(helmet());
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const origins = config
    .get("WEB_APP_ORIGIN", { infer: true })
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });

  app.setGlobalPrefix("api/v1");

  if (opts.docs !== false) {
    const doc = new DocumentBuilder()
      .setTitle("AI Sales Platform API")
      .setDescription("Multi-tenant AI Sales Automation SaaS — REST API v1")
      .setVersion("0.1.0")
      .addBearerAuth()
      .build();
    SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, doc));
  }
}
