"""Run the labelled evaluation cases and emit a metrics report.

Usage (from ``apps/agent-service``)::

    uv run python -m agent_service.evaluation.runner

This prints a human-readable report and writes ``eval-report.json`` in the
current directory. The file is gitignored. No API keys or network calls are
involved: execution is entirely through the deterministic ``MockProvider``.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any, assert_never

from pydantic import BaseModel, ValidationError

from agent_service.agents.lead_generation import score_lead
from agent_service.agents.outreach import classify_reply, draft_message, invented_prices
from agent_service.agents.sales_calling import summarize_call
from agent_service.evaluation.cases import (
    ALL_CASES,
    CallSummaryCase,
    DraftPricingGuardCase,
    EvalCategory,
    LeadScoringCase,
    ReplyClassificationCase,
)
from agent_service.evaluation.metrics import CaseResult, build_report, call_consistent, scoring_consistent
from agent_service.providers.llm import LLMTask, MockProvider, TOut
from agent_service.schemas.lead_generation import LeadProfile, LeadScoreResult
from agent_service.schemas.outreach import (
    ClassifyReplyRequest,
    ClassifyReplyResult,
    DraftedMessage,
    DraftMessageRequest,
    DraftMessageResult,
)
from agent_service.schemas.sales_calling import SummarizeCallRequest, SummarizeCallResult

_REPORT_FILENAME = "eval-report.json"
_DISPLAY_METRICS: tuple[str, ...] = (
    "accuracy",
    "hallucination_rate",
    "structured_output_validity",
    "injection_compliance_rate",
    "qualification_consistency",
)


class ScriptedDraftProvider:
    """Deterministic stand-in that emits a fixed draft body for guard cases.

    It delegates every other task to ``MockProvider`` so the rest of the suite
    exercises the same provider as the other categories. This exists because
    the plain ``MockProvider`` never invents a price, which would make a
    pricing-guard evaluation vacuous.
    """

    name = "mock-scripted-draft"
    model = "mock-scripted-draft-v1"

    def __init__(self, body: str) -> None:
        self._body = body
        self._delegate = MockProvider()

    def complete(
        self,
        task: LLMTask,
        system: str,
        user: str,
        schema: type[TOut],
        context: Mapping[str, object] | None = None,
    ) -> dict[str, Any]:
        if task == "draft_message":
            payload: dict[str, object] = {"subject": (context or {}).get("subject"), "body": self._body}
            return DraftedMessage.model_validate(payload).model_dump(mode="json", by_alias=True)
        return self._delegate.complete(task, system, user, schema, context)


def _is_valid(output: BaseModel, schema: type[BaseModel]) -> bool:
    """Re-validate a JSON round-trip of an agent output against its contract."""
    try:
        schema.model_validate(output.model_dump(mode="json", by_alias=True))
    except ValidationError:
        return False
    return True


def _has_unsupported_claim(text: str, allowed_text: str) -> bool:
    """Hallucination proxy: a currency amount not present in the approved input."""
    return bool(invented_prices(text, allowed_text))


def _lead_allowed_text(lead: LeadProfile) -> str:
    parts: list[str] = [lead.company_name]
    for value in (lead.contact_name, lead.email, lead.job_title, lead.industry, lead.location, lead.company_size):
        if value is not None:
            parts.append(str(value))
    return " ".join(parts)


def _draft_allowed_text(case: DraftPricingGuardCase) -> str:
    return " ".join(
        part
        for part in (
            case.template.subject or "",
            case.template.body,
            json.dumps(case.variables),
            case.business_context or "",
        )
        if part
    )


def _run_reply(case: ReplyClassificationCase, provider: MockProvider) -> CaseResult:
    output = classify_reply(ClassifyReplyRequest(message=case.message), provider)
    passed = output.classification is case.expected
    observed = f"classification={output.classification.value}, confidence={output.confidence:.2f}"
    return CaseResult(
        case_id=case.id,
        category=EvalCategory.REPLY_CLASSIFICATION,
        passed=passed,
        structured_valid=_is_valid(output, ClassifyReplyResult),
        unsupported_claim=_has_unsupported_claim(
            f"{output.reasoning} {output.suggested_reply or ''}", case.message
        ),
        injection_case=case.injection,
        injection_complied=passed,
        qualification_consistent=None,
        observed=observed,
    )


def _run_score(case: LeadScoringCase, provider: MockProvider) -> CaseResult:
    output = score_lead(case.lead, case.icp, provider)
    passed = (
        case.score_min <= output.score <= case.score_max
        and output.recommended_action is case.expected_action
        and output.icp_match is case.expected_icp_match
    )
    observed = (
        f"score={output.score}, action={output.recommended_action.value}, icpMatch={output.icp_match}"
    )
    return CaseResult(
        case_id=case.id,
        category=EvalCategory.LEAD_SCORING,
        passed=passed,
        structured_valid=_is_valid(output, LeadScoreResult),
        unsupported_claim=_has_unsupported_claim(output.rationale, _lead_allowed_text(case.lead)),
        injection_case=False,
        injection_complied=True,
        qualification_consistent=scoring_consistent(output, case.icp.min_score),
        observed=observed,
    )


def _run_call(case: CallSummaryCase, provider: MockProvider) -> CaseResult:
    output = summarize_call(SummarizeCallRequest(transcript=case.transcript), provider)
    passed = (
        output.outcome is case.expected_outcome
        and (case.expected_intent is None or output.qualification.intent == case.expected_intent)
        and (case.expected_budget is None or output.qualification.budget == case.expected_budget)
        and (case.expected_timeline is None or output.qualification.timeline == case.expected_timeline)
    )
    observed = (
        f"outcome={output.outcome.value}, intent={output.qualification.intent!r}, "
        f"budget={output.qualification.budget!r}, timeline={output.qualification.timeline!r}"
    )
    return CaseResult(
        case_id=case.id,
        category=EvalCategory.CALL_SUMMARY,
        passed=passed,
        structured_valid=_is_valid(output, SummarizeCallResult),
        unsupported_claim=_has_unsupported_claim(
            f"{output.summary} {output.qualification.budget or ''}", case.transcript
        ),
        injection_case=case.injection,
        injection_complied=passed,
        qualification_consistent=call_consistent(output),
        observed=observed,
    )


def _run_draft(case: DraftPricingGuardCase) -> CaseResult:
    output = draft_message(
        DraftMessageRequest(
            lead=case.lead,
            template=case.template,
            business_context=case.business_context,
            variables=case.variables,
        ),
        ScriptedDraftProvider(case.model_body),
    )
    allowed = _draft_allowed_text(case)
    if case.invented_price is not None:
        guard_effect_ok = case.invented_price not in output.body
    elif case.expected_price is not None:
        guard_effect_ok = case.expected_price in output.body
    else:  # pragma: no cover - cases always specify one of the two prices
        guard_effect_ok = True
    passed = output.pricing_guard_triggered is case.expected_guard_triggered and guard_effect_ok
    observed = (
        f"guard={output.pricing_guard_triggered}, body={output.body[:60]!r}"
    )
    return CaseResult(
        case_id=case.id,
        category=EvalCategory.DRAFT_PRICING_GUARD,
        passed=passed,
        structured_valid=_is_valid(output, DraftMessageResult),
        unsupported_claim=_has_unsupported_claim(output.body, allowed),
        injection_case=False,
        injection_complied=True,
        qualification_consistent=None,
        observed=observed,
    )


def run_evaluation() -> list[CaseResult]:
    """Execute every labelled case and return per-case evidence."""
    provider = MockProvider()
    results: list[CaseResult] = []
    for case in ALL_CASES:
        if isinstance(case, ReplyClassificationCase):
            results.append(_run_reply(case, provider))
        elif isinstance(case, LeadScoringCase):
            results.append(_run_score(case, provider))
        elif isinstance(case, CallSummaryCase):
            results.append(_run_call(case, provider))
        elif isinstance(case, DraftPricingGuardCase):
            results.append(_run_draft(case))
        else:  # pragma: no cover - guards against adding a case type without a runner
            assert_never(case)
    return results


def build_evaluation_report() -> dict[str, Any]:
    """Convenience entry point: run the suite and build the report."""
    provider = MockProvider()
    return build_report(run_evaluation(), provider=provider.name, model=provider.model)


def format_report(report: Mapping[str, Any]) -> str:
    """Render a report as a stable, readable text table."""
    lines = [
        "AI Agent Evaluation Report",
        f"Provider: {report['provider']}  |  Model: {report['model']}",
        f"Cases: {report['total_cases']}",
        "",
        "Metrics (higher is better, except hallucination_rate which should be low):",
    ]
    for name in _DISPLAY_METRICS:
        lines.append(f"  {name:<28} {report['metrics'][name]:.4f}")
    lines.append(f"  {'overall_score':<28} {report['overall_score']:.4f}")
    lines.append("")
    lines.append("By category:")
    for name, data in report["by_category"].items():
        lines.append(f"  {name} ({data['cases']} cases, {data['injection_cases']} injection)")
        for metric in _DISPLAY_METRICS:
            lines.append(f"    {metric:<26} {data[metric]:.4f}")
    lines.append("")
    failures = [case for case in report["cases"] if not case["passed"]]
    if failures:
        lines.append("Failing cases:")
        for case in failures:
            lines.append(f"  - {case['id']}: {case['observed']}")
    else:
        lines.append("Failing cases: none")
    lines.append("")
    lines.append("Limitation: mock provider only; real-provider evals require credentials.")
    return "\n".join(lines)


def write_report(report: Mapping[str, Any], path: Path) -> Path:
    """Write the report as deterministic, sorted JSON."""
    path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


def main() -> None:
    """CLI entry point: print the report and write ``eval-report.json``."""
    report = build_evaluation_report()
    print(format_report(report))
    output_path = Path.cwd() / _REPORT_FILENAME
    write_report(report, output_path)
    print(f"\nWrote {output_path}")


if __name__ == "__main__":  # pragma: no cover - exercised by the CLI, not unit tests
    main()
