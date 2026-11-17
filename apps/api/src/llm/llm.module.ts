import { Global, Module } from "@nestjs/common";
import { LlmService } from "./llm.service";
import { AgentServiceClient } from "./agent-service.client";

@Global()
@Module({
  providers: [LlmService, AgentServiceClient],
  exports: [LlmService, AgentServiceClient],
})
export class LlmModule {}
