"""CRM activity summarisation tests."""

from agent_service.agents.crm import summarize_activity
from agent_service.schemas.crm import ActivityEvent, SummarizeActivityRequest


def summarize(provider: object, events: list[ActivityEvent]) -> object:
    return summarize_activity(SummarizeActivityRequest(events=events), provider)  # type: ignore[arg-type]


def test_summary_counts_events_by_type(provider: object) -> None:
    result = summarize(
        provider,
        [
            ActivityEvent(type="note_created"),
            ActivityEvent(type="note_created"),
            ActivityEvent(type="deal_stage_change", entity="Deal #42"),
        ],
    )
    assert "3 activity event(s)" in result.summary  # type: ignore[attr-defined]
    assert "deal_stage_change x1" in result.summary  # type: ignore[attr-defined]
    assert "note_created x2" in result.summary  # type: ignore[attr-defined]


def test_next_action_for_deal_changes(provider: object) -> None:
    result = summarize(provider, [ActivityEvent(type="deal_stage_change")])
    assert "deal stage" in result.next_action.lower()  # type: ignore[attr-defined]


def test_next_action_default(provider: object) -> None:
    result = summarize(provider, [ActivityEvent(type="note_created", summary="Logged a call")])
    assert result.next_action  # type: ignore[attr-defined]
