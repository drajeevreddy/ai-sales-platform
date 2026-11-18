import { Body, Controller, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Public } from "../common/decorators";
import { VoiceService } from "../voice/voice.service";
import type { OmniDimWebhookPayload } from "../voice/providers/omnidim";

/**
 * OmniDimension post-call webhook.
 *
 * Unauthenticated by design: authenticity comes from the per-organisation
 * secret token in the URL path, which the VoiceService validates against the
 * stored voice-agent config, plus the org+provider+call-record check. All
 * events are stored idempotently (source "omnidim", externalId = call id + status).
 */
@ApiTags("webhooks")
@Controller("webhooks/omnidim")
export class OmniDimWebhookController {
  constructor(private readonly voice: VoiceService) {}

  @Public()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post(":orgId/:callId/:token")
  @ApiOperation({ summary: "OmniDimension post-call webhook (token-verified, idempotent)" })
  async handle(
    @Param("orgId") orgId: string,
    @Param("callId") callId: string,
    @Param("token") token: string,
    @Body() payload: OmniDimWebhookPayload,
  ) {
    return { data: await this.voice.handleOmniDimWebhook(orgId, callId, token, payload) };
  }
}
