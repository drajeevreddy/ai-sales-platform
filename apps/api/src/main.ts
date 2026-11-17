import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { AppModule } from "./app.module";
import { setupApp } from "./setup-app";
import { type AppEnv } from "./config/env";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  const port = app.get(ConfigService<AppEnv, true>).get("PORT", { infer: true });
  await app.listen(port);
   
  console.log(`API ready: http://localhost:${port}/api/v1 (Swagger: /docs)`);
}

void bootstrap();
