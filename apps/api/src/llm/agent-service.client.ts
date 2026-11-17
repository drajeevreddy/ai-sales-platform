import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/**
 * Optional integration with the Python agent service (apps/agent-service).
 * When AGENT_SERVICE_URL is set, bounded LLM reasoning is delegated to it;
 * otherwise the built-in Node LLM adapter is used. All failures fall back
 * locally so the platform keeps working (sandbox-first by design).
 */
export interface AgentServiceResult<T> {
  data: T;
  source: "agent-service" | "builtin";
}

@Injectable()
export class AgentServiceClient {
  private readonly logger = new Logger(AgentServiceClient.name);
  private readonly baseUrl: string | null;

  constructor(config: ConfigService) {
    const url = config.get<string>("AGENT_SERVICE_URL");
    this.baseUrl = url && url.length > 0 ? url.replace(/\/$/, "") : null;
  }

  get enabled(): boolean {
    return this.baseUrl !== null;
  }

  async post<T>(path: string, body: unknown): Promise<T | null> {
    if (!this.baseUrl) return null;
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        this.logger.warn(`agent-service ${path} -> HTTP ${res.status}; falling back to builtin`);
        return null;
      }
      const json = (await res.json()) as T;
      return json;
    } catch (err) {
      this.logger.warn(`agent-service ${path} unreachable (${err instanceof Error ? err.message : err}); falling back to builtin`);
      return null;
    }
  }
}
