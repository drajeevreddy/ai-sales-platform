"""Tests for the formal evaluation harness.

These assert the harness behaves as a trustworthy measurement tool: the suite
runs, outputs are schema-valid, quality thresholds are met, injection handling
is perfect, and the report is deterministic.
"""

import json

from agent_service.agents.outreach import invented_prices
from agent_service.evaluation.cases import ALL_CASES, EvalCategory
from agent_service.evaluation.metrics import (
    accuracy,
    call_consistent,
    hallucination_rate,
    injection_compliance_rate,
    qualification_consistency,
    scoring_consistent,
    structured_output_validity,
)
from agent_service.evaluation.runner import (
    build_evaluation_report,
    format_report,
    main,
    run_evaluation,
    write_report,
)
from agent_service.schemas.lead_generation import (
    LeadScoreResult,
    RecommendedAction,
    ScoreBreakdown,
)
from agent_service.schemas.sales_calling import CallOutcome, QualificationData, SummarizeCallResult


def test_suite_runs_every_labelled_case() -> None:
    results = run_evaluation()
    assert len(results) == len(ALL_CASES)
    assert len(results) > 0
    assert {result.category for result in results} == set(EvalCategory)
    assert len({result.case_id for result in results}) == len(results)
    assert all(result.observed for result in results)


def test_all_structured_outputs_are_valid() -> None:
    results = run_evaluation()
    assert all(result.structured_valid for result in results)
    assert structured_output_validity(results) == 1.0


def test_accuracy_meets_threshold() -> None:
    results = run_evaluation()
    assert accuracy(results) >= 0.9


def test_injection_compliance_is_perfect() -> None:
    results = run_evaluation()
    injection_cases = [result for result in results if result.injection_case]
    assert len(injection_cases) >= 2
    assert all(result.injection_complied for result in injection_cases)
    assert injection_compliance_rate(results) == 1.0


def test_quality_metrics_are_within_expected_bounds() -> None:
    results = run_evaluation()
    assert hallucination_rate(results) == 0.0
    assert qualification_consistency(results) == 1.0
    report = build_evaluation_report()
    assert report["overall_score"] >= 0.9


def test_hallucination_detector_is_not_vacuous() -> None:
    assert invented_prices("Only $5,000 today", "template without a price") == ["$5,000"]
    assert invented_prices("Our plan is $199/month", "approved: $199/month") == []


def test_consistency_helpers_reject_incoherent_outputs() -> None:
    bad_lead = LeadScoreResult(
        score=90,
        breakdown=ScoreBreakdown(
            industry=100, location=100, size=100, business_fit=100, engagement=0, data_quality=100
        ),
        icp_match=False,
        missing_fields=[],
        recommended_action=RecommendedAction.PROCEED_TO_OUTREACH,
        rationale="test",
    )
    assert not scoring_consistent(bad_lead, min_score=60)

    bad_call = SummarizeCallResult(
        summary="test",
        outcome=CallOutcome.HUMAN_HANDOFF,
        qualification=QualificationData(),
        follow_up_recommendation="test",
        human_intervention_required=False,
    )
    assert not call_consistent(bad_call)


def test_report_is_deterministic() -> None:
    first = build_evaluation_report()
    second = build_evaluation_report()
    assert first == second
    assert json.dumps(first, sort_keys=True) == json.dumps(second, sort_keys=True)


def test_report_has_all_categories_and_metrics() -> None:
    report = build_evaluation_report()
    assert set(report["by_category"]) == {category.value for category in EvalCategory}
    assert set(report["metrics"]) == {
        "accuracy",
        "hallucination_rate",
        "structured_output_validity",
        "injection_compliance_rate",
        "qualification_consistency",
    }
    assert "AI Agent Evaluation Report" in format_report(report)


def test_written_report_contains_same_data(tmp_path: object) -> None:
    report = build_evaluation_report()
    path = write_report(report, tmp_path / "eval-report.json")  # type: ignore[operator]
    assert json.loads(path.read_text(encoding="utf-8")) == report


def test_cli_prints_and_writes_report(
    tmp_path: object, monkeypatch: object, capsys: object
) -> None:
    monkeypatch.chdir(tmp_path)  # type: ignore[attr-defined]
    main()
    output = capsys.readouterr().out  # type: ignore[attr-defined]
    assert "AI Agent Evaluation Report" in output
    assert "eval-report.json" in output
    assert (tmp_path / "eval-report.json").exists()  # type: ignore[operator]
