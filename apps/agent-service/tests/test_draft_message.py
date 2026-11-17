"""Draft-message tests: template rendering and the pricing guard."""

from collections.abc import Mapping
from typing import Any

from agent_service.agents.outreach import draft_message, invented_prices, render_template
from agent_service.providers.llm import LLMTask
from agent_service.schemas.lead_generation import LeadProfile
from agent_service.schemas.outreach import DraftMessageRequest, MessageTemplate
from conftest import LEAD

TEMPLATE = MessageTemplate(
    subject="Quick question for {contactName}",
    body="Hi {contactName},\n\nWe help {industry} teams like {companyName} cut coordination overhead.\n\nWorth a look?",
)
VARIABLES = {"contactName": "Priya", "industry": "logistics", "companyName": "Acme"}


def make_request(
    template: MessageTemplate | None = None, variables: dict[str, str] | None = None
) -> DraftMessageRequest:
    return DraftMessageRequest(
        lead=LeadProfile.model_validate(LEAD),
        template=template or TEMPLATE,
        business_context="We sell freight coordination software.",
        variables=variables if variables is not None else VARIABLES,
    )


class StubProvider:
    """Test double returning a fixed drafted message (replaces the LLM)."""

    name = "stub"
    model = "stub-v1"

    def __init__(self, subject: str | None, body: str) -> None:
        self._subject = subject
        self._body = body

    def complete(
        self,
        task: LLMTask,
        system: str,
        user: str,
        schema: type,
        context: Mapping[str, Any] | None = None,
    ) -> dict[str, Any]:
        return {"subject": self._subject, "body": self._body}


def test_render_template_substitutes_variables() -> None:
    assert render_template(TEMPLATE.subject or "", VARIABLES) == "Quick question for Priya"
    body = render_template(TEMPLATE.body, VARIABLES)
    assert "Hi Priya," in body
    assert "teams like Acme" in body


def test_unknown_variable_left_as_is() -> None:
    assert render_template("Hello {missingName}", VARIABLES) == "Hello {missingName}"


def test_mock_provider_draft_is_deterministic_render(provider: object) -> None:
    result = draft_message(make_request(), provider)  # type: ignore[arg-type]
    assert result.subject == "Quick question for Priya"
    assert "Hi Priya," in result.body
    assert result.pricing_guard_triggered is False


def test_template_without_subject_stays_without_subject() -> None:
    stub = StubProvider(subject="Invented Subject", body="Hello Priya")
    result = draft_message(make_request(template=MessageTemplate(subject=None, body="Hello {contactName}")), stub)  # type: ignore[arg-type]
    assert result.subject is None
    assert result.body == "Hello Priya"
    assert result.pricing_guard_triggered is False


def test_pricing_guard_refuses_invented_price() -> None:
    stub = StubProvider(
        subject=None,
        body="Hi Priya,\n\nThis is only $5,000 per month, incredible value. Want it?",
    )
    result = draft_message(make_request(), stub)  # type: ignore[arg-type]
    assert result.pricing_guard_triggered is True
    assert "$5,000" not in result.body
    # Falls back to the deterministically rendered template values.
    assert "Hi Priya," in result.body
    assert "Worth a look?" in result.body


def test_prices_from_approved_sources_are_allowed() -> None:
    stub = StubProvider(subject=None, body="Hi Priya, our approved plan is $199/month per seat.")
    result = draft_message(
        make_request(variables={**VARIABLES, "price": "$199/month per seat"}), stub
    )  # type: ignore[arg-type]
    assert result.pricing_guard_triggered is False
    assert "$199/month" in result.body


def test_invented_prices_detection() -> None:
    assert invented_prices("Only $5,000 today", "template without price") == ["$5,000"]
    assert invented_prices("50% cheaper", "template") == []
    assert invented_prices("It costs 500 USD", "approved cost is 500 USD") == []
    assert invented_prices("₹5,00,000 only", "no price here") == ["₹5,00,000"]


def test_determinism(provider: object) -> None:
    first = draft_message(make_request(), provider)  # type: ignore[arg-type]
    second = draft_message(make_request(), provider)  # type: ignore[arg-type]
    assert first == second
