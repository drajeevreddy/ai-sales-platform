"""Schemas for the Sales Calling Agent (summarize-call operation)."""

from enum import StrEnum

from pydantic import Field

from agent_service.schemas.base import CamelModel


class CallOutcome(StrEnum):
    INTERESTED = "INTERESTED"
    NOT_INTERESTED = "NOT_INTERESTED"
    MEETING_REQUESTED = "MEETING_REQUESTED"
    FOLLOW_UP_REQUIRED = "FOLLOW_UP_REQUIRED"
    VOICEMAIL = "VOICEMAIL"
    NO_ANSWER = "NO_ANSWER"
    HUMAN_HANDOFF = "HUMAN_HANDOFF"


class QualificationData(CamelModel):
    answers: dict[str, str] = Field(default_factory=dict, max_length=100)
    intent: str | None = Field(default=None, max_length=200)
    budget: str | None = Field(default=None, max_length=200)
    timeline: str | None = Field(default=None, max_length=200)


class SummarizeCallRequest(CamelModel):
    transcript: str = Field(min_length=1, max_length=100000)
    qualification_script: str | None = Field(default=None, max_length=20000)


class SummarizeCallResult(CamelModel):
    summary: str = Field(min_length=1, max_length=4000)
    outcome: CallOutcome
    qualification: QualificationData
    follow_up_recommendation: str = Field(min_length=1, max_length=1000)
    human_intervention_required: bool
