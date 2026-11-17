import { Injectable } from "@nestjs/common";

export interface ReplyEvent {
  organisationId: string;
  conversationId: string;
  leadId: string;
  channel: string;
  messageText: string;
  classification: string;
  confidence: number;
  messageId: string;
}

/**
 * Decouples Outreach from Workflows: the workflow engine registers a handler
 * for processed replies; the outreach module emits events after classification.
 * (Avoids Nest module cycles while keeping the flow wired.)
 */
@Injectable()
export class ReplyBus {
  private handler: ((event: ReplyEvent) => Promise<void>) | null = null;

  register(handler: (event: ReplyEvent) => Promise<void>): void {
    this.handler = handler;
  }

  async emit(event: ReplyEvent): Promise<void> {
    if (this.handler) {
      // Workflow continuation must not break webhook processing.
      await this.handler(event).catch(() => undefined);
    }
  }
}
