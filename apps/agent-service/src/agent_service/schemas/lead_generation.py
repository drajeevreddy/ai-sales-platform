"""Schemas for the Lead Generation Agent (score-lead operation)."""

from enum import StrEnum
from typing import Self

from pydantic import EmailStr, Field, model_validator

from agent_service.schemas.base import CamelModel


class RecommendedAction(StrEnum):
    """Next step the backend workflow should take for this lead."""

    PROCEED_TO_OUTREACH = "PROCEED_TO_OUTREACH"
    MANUAL_REVIEW = "MANUAL_REVIEW"
    NURTURE = "NURTURE"
    DISQUALIFY = "DISQUALIFY"


class LeadProfile(CamelModel):
    """The lead record being scored. All optional fields may be absent."""

    company_name: str = Field(min_length=1, max_length=200)
    contact_name: str | None = Field(default=None, max_length=200)
    email: EmailStr | None = None
    job_title: str | None = Field(default=None, max_length=200)
    industry: str | None = Field(default=None, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    # Accepts 250, "250", "11-50" (midpoint), "500+" (floor), "1,000".
    company_size: int | str | None = None


class ScoringWeights(CamelModel):
    """Tenant-configured category weights. Must contain at least one positive value."""

    industry: float = Field(default=1.0, ge=0)
    location: float = Field(default=1.0, ge=0)
    size: float = Field(default=1.0, ge=0)
    business_fit: float = Field(default=1.0, ge=0)
    engagement: float = Field(default=1.0, ge=0)
    data_quality: float = Field(default=1.0, ge=0)

    def total_weight(self) -> float:
        return (
            self.industry
            + self.location
            + self.size
            + self.business_fit
            + self.engagement
            + self.data_quality
        )

    @model_validator(mode="after")
    def weights_must_sum_positive(self) -> Self:
        if self.total_weight() <= 0:
            raise ValueError("scoringWeights must include at least one weight greater than 0")
        return self


class ICPDefinition(CamelModel):
    """Tenant-configured Ideal Customer Profile used for qualification."""

    industries: list[str] = Field(default_factory=list, max_length=50)
    locations: list[str] = Field(default_factory=list, max_length=50)
    company_size_min: int | None = Field(default=None, ge=0)
    company_size_max: int | None = Field(default=None, ge=1)
    keywords: list[str] = Field(default_factory=list, max_length=100)
    exclusions: list[str] = Field(default_factory=list, max_length=100)
    scoring_weights: ScoringWeights = Field(default_factory=ScoringWeights)
    min_score: int = Field(default=0, ge=0, le=100)

    @model_validator(mode="after")
    def size_range_must_be_valid(self) -> Self:
        if (
            self.company_size_min is not None
            and self.company_size_max is not None
            and self.company_size_min > self.company_size_max
        ):
            raise ValueError("companySizeMin must be <= companySizeMax")
        return self


class ScoreBreakdown(CamelModel):
    """Per-category sub-scores, each 0-100."""

    industry: int = Field(ge=0, le=100)
    location: int = Field(ge=0, le=100)
    size: int = Field(ge=0, le=100)
    business_fit: int = Field(ge=0, le=100)
    engagement: int = Field(ge=0, le=100)
    data_quality: int = Field(ge=0, le=100)


class RationaleOutput(CamelModel):
    """The only part of lead scoring delegated to the LLM."""

    business_fit: int = Field(ge=0, le=100)
    rationale: str = Field(min_length=1, max_length=2000)


class LeadScoreRequest(CamelModel):
    lead: LeadProfile
    icp: ICPDefinition


class LeadScoreResult(CamelModel):
    score: int = Field(ge=0, le=100)
    breakdown: ScoreBreakdown
    icp_match: bool
    missing_fields: list[str]
    recommended_action: RecommendedAction
    rationale: str
