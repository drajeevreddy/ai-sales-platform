"""Typed request/response contracts for every agent operation."""

from agent_service.schemas.base import CamelModel
from agent_service.schemas.crm import (
    ActivityEvent,
    SummarizeActivityRequest,
    SummarizeActivityResult,
)
from agent_service.schemas.lead_generation import (
    ICPDefinition,
    LeadProfile,
    LeadScoreRequest,
    LeadScoreResult,
    RationaleOutput,
    RecommendedAction,
    ScoreBreakdown,
    ScoringWeights,
)
from agent_service.schemas.outreach import (
    ClassifyReplyRequest,
    ClassifyReplyResult,
    DraftedMessage,
    DraftMessageRequest,
    DraftMessageResult,
    MessageTemplate,
    ReplyClassification,
)
from agent_service.schemas.sales_calling import (
    CallOutcome,
    QualificationData,
    SummarizeCallRequest,
    SummarizeCallResult,
)

__all__ = [
    "ActivityEvent",
    "CallOutcome",
    "CamelModel",
    "ClassifyReplyRequest",
    "ClassifyReplyResult",
    "DraftedMessage",
    "DraftMessageRequest",
    "DraftMessageResult",
    "ICPDefinition",
    "LeadProfile",
    "LeadScoreRequest",
    "LeadScoreResult",
    "MessageTemplate",
    "QualificationData",
    "RationaleOutput",
    "RecommendedAction",
    "ReplyClassification",
    "ScoreBreakdown",
    "ScoringWeights",
    "SummarizeActivityRequest",
    "SummarizeActivityResult",
    "SummarizeCallRequest",
    "SummarizeCallResult",
]
