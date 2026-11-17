"""Lead Generation Agent: deterministic ICP scoring with a bounded LLM rationale.

Score computation is fully deterministic Python (weights x rubric). The LLM is
used only for the business-fit sub-score and the free-text rationale, and its
output is schema-validated before it can influence the final score.
"""

from __future__ import annotations

import re

from pydantic import ValidationError

from agent_service.providers.llm import LLMProvider, LLMResponseError
from agent_service.schemas.lead_generation import (
    ICPDefinition,
    LeadProfile,
    LeadScoreResult,
    RationaleOutput,
    RecommendedAction,
    ScoreBreakdown,
)

# Field weights for the data-quality sub-score (email is checked by Pydantic).
_DATA_QUALITY_FIELDS: tuple[tuple[str, int], ...] = (
    ("email", 30),
    ("contactName", 14),
    ("jobTitle", 14),
    ("industry", 14),
    ("location", 14),
    ("companySize", 14),
)

# The score-lead contract carries no engagement events, so this category is
# neutral-zero until the contract is extended with engagement signals.
_NO_ENGAGEMENT_SIGNALS = 0


def _norm(value: str) -> str:
    return re.sub(r"\s+", " ", value.strip().lower())


def _tokens(value: str) -> frozenset[str]:
    return frozenset(token for token in re.split(r"[^a-z0-9]+", value.lower()) if len(token) >= 3)


def _overlaps(a: str, b: str) -> bool:
    return bool(_tokens(a) & _tokens(b))


def _clamp(value: int) -> int:
    return max(0, min(100, value))


def parse_company_size(value: int | str | None) -> int | None:
    """Normalise ``companySize`` to an integer.

    Rules: ints pass through; ``"500+"`` -> 500 (floor); ``"11-50"`` -> midpoint
    (30); ``"1,000"`` / ``"Around 80 people"`` -> first number; no digits -> None.
    """
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    text = value.replace(",", "")
    plus = re.search(r"(\d[\d ]*)\s*\+", text)
    if plus:
        return int(plus.group(1).replace(" ", ""))
    span = re.search(r"(\d+)\s*[-\u2013]\s*(\d+)", text)
    if span:
        return (int(span.group(1)) + int(span.group(2))) // 2
    single = re.search(r"\d+", text)
    return int(single.group(0)) if single else None


def _keyword_match(keyword: str, blob: str) -> bool:
    norm = _norm(keyword)
    if not norm:
        return False
    if norm in blob:
        return True
    return len(norm) >= 3 and _overlaps(keyword, blob)


def _matching_keywords(lead: LeadProfile, icp: ICPDefinition) -> list[str]:
    blob = " ".join(
        part
        for part in (lead.company_name, lead.industry or "", lead.job_title or "")
        if part
    ).lower()
    return [keyword for keyword in icp.keywords if _keyword_match(keyword, blob)]


def _industry_subscore(lead: LeadProfile, icp: ICPDefinition) -> tuple[int, bool]:
    """Return (sub-score, excluded). Exclusions are checked first: a lead whose
    company name or industry matches a configured exclusion is disqualified."""
    company = _norm(lead.company_name)
    industry = _norm(lead.industry or "")
    excluded = any(
        (norm_exclusion := _norm(exclusion))
        and (norm_exclusion in company or (industry and norm_exclusion in industry))
        for exclusion in icp.exclusions
    )
    if excluded:
        return 0, True
    if not icp.industries:
        return 100, False  # No constraint configured -> neutral full credit.
    if industry:
        if any(_norm(target) == industry for target in icp.industries):
            return 100, False
        if any(_overlaps(industry, target) for target in icp.industries):
            return 60, False
    return 0, False


def _location_subscore(lead: LeadProfile, icp: ICPDefinition) -> int:
    if not icp.locations:
        return 100
    if lead.location and any(_overlaps(lead.location, target) for target in icp.locations):
        return 100
    return 0


def _size_subscore(parsed_size: int | None, icp: ICPDefinition) -> int:
    if parsed_size is None:
        return 0
    has_bounds = icp.company_size_min is not None or icp.company_size_max is not None
    if not has_bounds:
        return 100
    if icp.company_size_min is not None and parsed_size < icp.company_size_min:
        return 0
    if icp.company_size_max is not None and parsed_size > icp.company_size_max:
        return 0
    return 100


def _data_quality_subscore(lead: LeadProfile) -> int:
    present: dict[str, bool] = {
        "email": lead.email is not None,
        "contactName": lead.contact_name is not None,
        "jobTitle": lead.job_title is not None,
        "industry": lead.industry is not None,
        "location": lead.location is not None,
        "companySize": lead.company_size is not None,
    }
    return sum(points for field, points in _DATA_QUALITY_FIELDS if present[field])


def _missing_fields(lead: LeadProfile) -> list[str]:
    optional: dict[str, object | None] = {
        "contactName": lead.contact_name,
        "email": lead.email,
        "jobTitle": lead.job_title,
        "industry": lead.industry,
        "location": lead.location,
        "companySize": lead.company_size,
    }
    return [name for name, value in optional.items() if value is None]


def _provider_rationale(
    provider: LLMProvider,
    lead: LeadProfile,
    icp: ICPDefinition,
    breakdown: ScoreBreakdown,
    excluded: bool,
    icp_match: bool,
) -> RationaleOutput:
    keyword_matches = _matching_keywords(lead, icp)
    context: dict[str, object] = {
        "companyName": lead.company_name,
        "industry": lead.industry,
        "excluded": excluded,
        "industryMatched": breakdown.industry > 0,
        "keywordMatches": keyword_matches,
        "icpMatch": icp_match,
        "breakdown": breakdown.model_dump(mode="json", by_alias=True),
    }
    raw = provider.complete(
        "lead_rationale",
        system=(
            "You are the Lead Generation Agent's business-fit evaluator. Use only the"
            " provided lead and ICP data. businessFit must reflect keyword and industry"
            " alignment. Never invent company facts."
        ),
        user=f"Assess the business fit of lead '{lead.company_name}'. Return only businessFit (0-100) and rationale.",
        schema=RationaleOutput,
        context=context,
    )
    try:
        return RationaleOutput.model_validate(raw)
    except ValidationError as exc:
        msg = f"lead_rationale provider output failed validation: {exc}"
        raise LLMResponseError(msg) from exc


def score_lead(lead: LeadProfile, icp: ICPDefinition, provider: LLMProvider) -> LeadScoreResult:
    """Compute the deterministic weighted score and attach the LLM rationale."""
    industry_score, excluded = _industry_subscore(lead, icp)
    location_score = _location_subscore(lead, icp)
    parsed_size = parse_company_size(lead.company_size)
    size_score = _size_subscore(parsed_size, icp)
    data_quality_score = _data_quality_subscore(lead)

    weights = icp.scoring_weights
    breakdown = ScoreBreakdown(
        industry=industry_score,
        location=location_score,
        size=size_score,
        business_fit=0,  # Placeholder until the provider result arrives.
        engagement=_NO_ENGAGEMENT_SIGNALS,
        data_quality=data_quality_score,
    )

    # ICP match check (used both for the flag and the provider context).
    industry_ok = (not icp.industries) or industry_score > 0
    location_ok = (not icp.locations) or location_score > 0
    has_bounds = icp.company_size_min is not None or icp.company_size_max is not None
    size_ok = (not has_bounds) or (
        parsed_size is not None
        and (icp.company_size_min is None or parsed_size >= icp.company_size_min)
        and (icp.company_size_max is None or parsed_size <= icp.company_size_max)
    )
    icp_match = industry_ok and location_ok and size_ok and not excluded

    rationale_out = _provider_rationale(provider, lead, icp, breakdown, excluded, icp_match)
    breakdown.business_fit = _clamp(rationale_out.business_fit)

    total_weight = weights.total_weight()
    weighted = (
        weights.industry * breakdown.industry
        + weights.location * breakdown.location
        + weights.size * breakdown.size
        + weights.business_fit * breakdown.business_fit
        + weights.engagement * breakdown.engagement
        + weights.data_quality * breakdown.data_quality
    )
    score = _clamp(int(round(weighted / total_weight)))

    if excluded:
        action = RecommendedAction.DISQUALIFY
    elif icp_match and score >= icp.min_score:
        action = RecommendedAction.PROCEED_TO_OUTREACH
    elif score >= icp.min_score:
        action = RecommendedAction.MANUAL_REVIEW
    else:
        action = RecommendedAction.NURTURE

    return LeadScoreResult(
        score=score,
        breakdown=breakdown,
        icp_match=icp_match,
        missing_fields=_missing_fields(lead),
        recommended_action=action,
        rationale=rationale_out.rationale,
    )
