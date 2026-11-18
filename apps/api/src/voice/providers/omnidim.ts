import { createHash, randomBytes } from "node:crypto";

/**
 * OmniDimension voice provider adapter (docs.omnidim.io).
 *
 * Dispatch: POST /calls/dispatch with Bearer API key; the call runs asynchronously
 * and completes via the post-call webhook registered with `__post_call_actions`.
 * OmniDimension does not sign its webhooks, so authenticity is enforced with a
 * per-organisation secret token embedded in the webhook URL path (and every
 * webhook is additionally validated against the call record it claims).
 */
export const OMNIDIM_BASE_URL = "https://omnidim.io/api/v1";

export interface OmniDimDispatchInput {
  apiKey: string;
  agentId: number;
  toNumber: string;
  fromNumberId?: number | null;
  webhookUrl?: string | null;
  context: Record<string, string>;
  metadata: Record<string, string>;
}

export interface OmniDimDispatchResult {
  requestId: number;
  status: string;
  webhookApplied: boolean;
  warnings: string[];
}

export async function dispatchOmniDimCall(input: OmniDimDispatchInput): Promise<OmniDimDispatchResult> {
  const body: Record<string, unknown> = {
    agent_id: input.agentId,
    to_number: input.toNumber,
    call_context: input.context,
    metadata: input.metadata,
    __post_call_actions: {
      webhook: {
        enabled: true,
        url: input.webhookUrl,
        include: ["summary", "extracted_variables", "fullConversation", "sentiment"],
        trigger_call_statuses: ["completed", "voicemail_detected", "failed", "no-answer", "busy", "canceled"],
      },
    },
  };
  if (input.fromNumberId) body.from_number_id = input.fromNumberId;
  if (!input.webhookUrl) {
    // Without a reachable webhook the call still dispatches; the platform will
    // surface results only via /calls/logs polling (documented limitation).
    delete body.__post_call_actions;
  }

  const res = await fetch(`${OMNIDIM_BASE_URL}/calls/dispatch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`omnidim_dispatch_failed_${res.status}: ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as {
    success?: boolean;
    status?: string;
    requestId?: number;
    post_call_actions_applied?: string[];
  };
  if (!json.requestId) throw new Error("omnidim_dispatch_missing_request_id");
  return {
    requestId: json.requestId,
    status: json.status ?? "dispatched",
    webhookApplied: (json.post_call_actions_applied ?? []).includes("webhook"),
    warnings:
      json.post_call_actions_applied && !json.post_call_actions_applied.includes("webhook")
        ? ["Webhook post-call action was not applied by the provider; results must be polled from /calls/logs."]
        : [],
  };
}

/** Call status payload sent by OmniDimension's post-call webhook. */
export interface OmniDimWebhookPayload {
  call_request_id?: number | string;
  status?: string; // completed | voicemail_detected | failed | no-answer | busy | canceled
  summary?: string;
  fullConversation?: unknown;
  sentiment?: unknown;
  extracted_variables?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export function normaliseConversation(payload: OmniDimWebhookPayload): string {
  const conv = payload.fullConversation;
  if (typeof conv === "string") return conv.slice(0, 20_000);
  if (Array.isArray(conv)) {
    return conv
      .map((turn) => {
        const t = turn as { role?: string; content?: string; text?: string };
        const who = (t.role ?? "turn").toUpperCase();
        const text = t.content ?? t.text ?? "";
        return typeof text === "string" ? `${who}: ${text}` : "";
      })
      .filter(Boolean)
      .join("\n")
      .slice(0, 20_000);
  }
  return "";
}

export function newWebhookToken(): string {
  return randomBytes(24).toString("base64url");
}

export function webhookTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
