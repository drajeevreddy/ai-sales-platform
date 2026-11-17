"""Schemas for the CRM Integration Agent (summarize-activity operation)."""

from datetime import datetime

from pydantic import Field

from agent_service.schemas.base import CamelModel


class ActivityEvent(CamelModel):
    type: str = Field(min_length=1, max_length=100)
    entity: str | None = Field(default=None, max_length=200)
    summary: str | None = Field(default=None, max_length=2000)
    occurred_at: datetime | None = None


class SummarizeActivityRequest(CamelModel):
    events: list[ActivityEvent] = Field(min_length=1, max_length=1000)


class SummarizeActivityResult(CamelModel):
    summary: str = Field(min_length=1, max_length=4000)
    next_action: str = Field(min_length=1, max_length=1000)
