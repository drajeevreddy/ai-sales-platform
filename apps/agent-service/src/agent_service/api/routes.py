"""HTTP contract for the four agents (called by the NestJS backend)."""

from fastapi import APIRouter, Request

from agent_service.agents.crm import summarize_activity
from agent_service.agents.lead_generation import score_lead
from agent_service.agents.outreach import classify_reply, draft_message
from agent_service.agents.sales_calling import summarize_call
from agent_service.providers.llm import LLMProvider
from agent_service.schemas.crm import SummarizeActivityRequest, SummarizeActivityResult
from agent_service.schemas.lead_generation import LeadScoreRequest, LeadScoreResult
from agent_service.schemas.outreach import (
    ClassifyReplyRequest,
    ClassifyReplyResult,
    DraftMessageRequest,
    DraftMessageResult,
)
from agent_service.schemas.sales_calling import SummarizeCallRequest, SummarizeCallResult

router = APIRouter()


def _provider(request: Request) -> LLMProvider:
    """Single provider instance, created once in ``main.create_app`` from the env."""
    provider: LLMProvider = request.app.state.provider
    return provider


@router.post("/agents/lead-generation/score-lead", response_model=LeadScoreResult)
def score_lead_endpoint(request: Request, payload: LeadScoreRequest) -> LeadScoreResult:
    return score_lead(payload.lead, payload.icp, _provider(request))


@router.post("/agents/outreach/classify-reply", response_model=ClassifyReplyResult)
def classify_reply_endpoint(request: Request, payload: ClassifyReplyRequest) -> ClassifyReplyResult:
    return classify_reply(payload, _provider(request))


@router.post("/agents/outreach/draft-message", response_model=DraftMessageResult)
def draft_message_endpoint(request: Request, payload: DraftMessageRequest) -> DraftMessageResult:
    return draft_message(payload, _provider(request))


@router.post("/agents/sales-calling/summarize-call", response_model=SummarizeCallResult)
def summarize_call_endpoint(request: Request, payload: SummarizeCallRequest) -> SummarizeCallResult:
    return summarize_call(payload, _provider(request))


@router.post("/agents/crm/summarize-activity", response_model=SummarizeActivityResult)
def summarize_activity_endpoint(
    request: Request, payload: SummarizeActivityRequest
) -> SummarizeActivityResult:
    return summarize_activity(payload, _provider(request))
