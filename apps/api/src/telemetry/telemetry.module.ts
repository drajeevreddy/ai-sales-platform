import { Global, Module } from "@nestjs/common";
import { MetricsService } from "./metrics.service";
import { MetricsController } from "./metrics.controller";
import { TelemetryMiddleware } from "./telemetry.middleware";

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, TelemetryMiddleware],
  exports: [MetricsService, TelemetryMiddleware],
})
export class TelemetryModule {}
