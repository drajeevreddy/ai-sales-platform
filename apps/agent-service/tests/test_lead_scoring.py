"""Lead scoring tests: weight math, ICP rules, size parsing, thresholds."""

import pytest
from pydantic import ValidationError

from agent_service.agents.lead_generation import parse_company_size, score_lead
from agent_service.schemas.lead_generation import ICPDefinition, LeadProfile, RecommendedAction
from conftest import ICP, LEAD


def make_icp(**overrides: object) -> ICPDefinition:
    payload = {**ICP, **overrides}
    return ICPDefinition.model_validate(payload)


def make_lead(**overrides: object) -> LeadProfile:
    payload = {**LEAD, **overrides}
    return LeadProfile.model_validate(payload)


def test_expected_baseline_score_with_mock_provider(provider: object) -> None:
    # industry=100, location=100, size=100, businessFit=35 (1 keyword match),
    # engagement=0, dataQuality=100 -> weighted avg 78.75 -> 79.
    result = score_lead(make_lead(), make_icp(), provider)  # type: ignore[arg-type]
    assert result.score == 79
    assert result.breakdown.business_fit == 35
    assert result.icp_match is True
    assert result.recommended_action is RecommendedAction.PROCEED_TO_OUTREACH
    assert result.missing_fields == []


@pytest.mark.parametrize(
    ("weights", "expected"),
    [
        ({"industry": 100, "location": 0, "size": 0, "businessFit": 0, "engagement": 0, "dataQuality": 0}, 100),
        ({"industry": 0, "location": 100, "size": 0, "businessFit": 0, "engagement": 0, "dataQuality": 0}, 100),
        ({"industry": 0, "location": 0, "size": 100, "businessFit": 0, "engagement": 0, "dataQuality": 0}, 100),
        ({"industry": 0, "location": 0, "size": 0, "businessFit": 100, "engagement": 0, "dataQuality": 0}, 35),
        ({"industry": 0, "location": 0, "size": 0, "businessFit": 0, "engagement": 100, "dataQuality": 0}, 0),
        ({"industry": 0, "location": 0, "size": 0, "businessFit": 0, "engagement": 0, "dataQuality": 100}, 100),
    ],
)
def test_weights_are_respected(provider: object, weights: dict[str, int], expected: int) -> None:
    """Concentrating the weight on one category yields that category's sub-score."""
    icp = make_icp(scoringWeights=weights)
    result = score_lead(make_lead(), icp, provider)  # type: ignore[arg-type]
    assert result.score == expected


def test_half_weights_average(provider: object) -> None:
    weights = {"industry": 50, "location": 50, "size": 0, "businessFit": 0, "engagement": 0, "dataQuality": 0}
    result = score_lead(make_lead(), make_icp(scoringWeights=weights), provider)  # type: ignore[arg-type]
    assert result.score == 100  # industry and location both 100.


def test_min_score_threshold_nurtures(provider: object) -> None:
    result = score_lead(make_lead(), make_icp(minScore=80), provider)  # type: ignore[arg-type]
    assert result.score == 79
    assert result.icp_match is True
    assert result.recommended_action is RecommendedAction.NURTURE


def test_score_ok_but_icp_mismatch_goes_to_manual_review(provider: object) -> None:
    icp = make_icp(industries=["Aviation"], locations=["Japan"], minScore=0)
    result = score_lead(make_lead(), icp, provider)  # type: ignore[arg-type]
    assert result.icp_match is False
    assert result.recommended_action is RecommendedAction.MANUAL_REVIEW


def test_exclusion_keyword_disqualifies(provider: object) -> None:
    lead = make_lead(companyName="Acme Marketing Agency")
    result = score_lead(lead, make_icp(), provider)  # type: ignore[arg-type]
    assert result.breakdown.industry == 0
    assert result.icp_match is False
    assert result.recommended_action is RecommendedAction.DISQUALIFY


def test_missing_fields_reported(provider: object) -> None:
    lead = make_lead(email=None, jobTitle=None)
    result = score_lead(lead, make_icp(), provider)  # type: ignore[arg-type]
    assert sorted(result.missing_fields) == ["email", "jobTitle"]
    assert result.breakdown.data_quality == 56  # 100 - 30 (email) - 14 (jobTitle)


def test_size_out_of_bounds_breaks_icp_match(provider: object) -> None:
    result = score_lead(make_lead(companySize=5000), make_icp(), provider)  # type: ignore[arg-type]
    assert result.breakdown.size == 0
    assert result.icp_match is False


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (250, 250),
        ("250", 250),
        ("11-50", 30),
        ("500+", 500),
        ("1,000", 1000),
        ("Around 80 people", 80),
        (None, None),
        ("unknown", None),
    ],
)
def test_parse_company_size(raw: object, expected: int | None) -> None:
    assert parse_company_size(raw) is None or isinstance(parse_company_size(raw), int)
    assert parse_company_size(raw) == expected


def test_invalid_size_range_rejected() -> None:
    with pytest.raises(ValidationError):
        make_icp(companySizeMin=100, companySizeMax=10)


def test_zero_total_weights_rejected() -> None:
    with pytest.raises(ValidationError):
        make_icp(
            scoringWeights={
                "industry": 0, "location": 0, "size": 0,
                "businessFit": 0, "engagement": 0, "dataQuality": 0,
            }
        )


def test_scoring_is_deterministic(provider: object) -> None:
    first = score_lead(make_lead(), make_icp(), provider)  # type: ignore[arg-type]
    second = score_lead(make_lead(), make_icp(), provider)  # type: ignore[arg-type]
    assert first.model_dump(by_alias=True) == second.model_dump(by_alias=True)
