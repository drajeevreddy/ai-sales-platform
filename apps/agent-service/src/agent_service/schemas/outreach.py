"""Schemas for the Outreach Agent (classify-reply, draft-message operations)."""

from enum import StrEnum

from pydantic import Field

from agent_service.schemas.base import CamelModel
from agent_service.schemas.lead_generation import LeadProfile


class ReplyClassification(StrEnum):
    INTERESTED = "INTERESTED"
    NOT_INTERESTED = "NOT_INTERESTED"
    NEEDS_INFO = "NEEDS_INFO"
    FOLLOW_UP_LATER = "FOLLOW_UP_LATER"
    MEETING_REQUESTED = "MEETING_REQUESTED"
    UNAVAILABLE = "UNAVAILABLE"
    WRONG_CONTACT = "WRONG_CONTACT"
    UNSUBSCRIBE = "UNSUBSCRIBE"
    HUMAN_ASSISTANCE = "HUMAN_ASSISTANCE"


class ClassifyReplyRequest(CamelModel):
    message: str = Field(min_length=1, max_length=20000)
    conversation_history: list[str] = Field(default_factory=list, max_length=100)
    business_context: str | None = Field(default=None, max_length=5000)


class ClassifyReplyResult(CamelModel):
    classification: ReplyClassification
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str = Field(min_length=1, max_length=2000)
    suggested_reply: str | None = Field(default=None, max_length=4000)


class MessageTemplate(CamelModel):
    """Tenant-approved template. Placeholders use {variableName} syntax."""

    subject: str | None = Field(default=None, max_length=200)
    body: str = Field(min_length=1, max_length=10000)


class DraftMessageRequest(CamelModel):
    lead: LeadProfile
    template: MessageTemplate
    business_context: str | None = Field(default=None, max_length=5000)
    variables: dict[str, str] = Field(default_factory=dict, max_length=100)


class DraftedMessage(CamelModel):
    """LLM output before the pricing guard is applied."""

    subject: str | None = None
    body: str = Field(min_length=1, max_length=10000)


class DraftMessageResult(CamelModel):
    subject: str | None
    body: str
    pricing_guard_triggered: bool = False
