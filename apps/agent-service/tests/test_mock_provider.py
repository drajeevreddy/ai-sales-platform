"""MockProvider determinism and factory configuration tests."""

import pytest

from agent_service.providers.llm import (
    MockProvider,
    OpenAIProvider,
    ProviderConfigurationError,
    classify_reply_deterministic,
    create_provider_from_env,
    summarize_call_deterministic,
)
from agent_service.schemas.outreach import ClassifyReplyResult


def test_classify_is_deterministic() -> None:
    first = classify_reply_deterministic("Can we book a demo next week?")
    second = classify_reply_deterministic("Can we book a demo next week?")
    assert first == second


def test_call_summary_is_deterministic() -> None:
    transcript = "AI: Hello, this is an AI assistant. Prospect: I am interested, tell me more."
    first = summarize_call_deterministic(transcript)
    second = summarize_call_deterministic(transcript)
    assert first == second


def test_provider_complete_validates_against_schema() -> None:
    provider = MockProvider()
    result = provider.complete(
        "classify_reply",
        system="s",
        user="u",
        schema=ClassifyReplyResult,
        context={"message": "Please unsubscribe me."},
    )
    assert result["classification"] == "UNSUBSCRIBE"


def test_provider_complete_rejects_bad_payload() -> None:
    """Provider output is schema-validated: a malformed draft raises LLMResponseError."""
    provider = MockProvider()
    from agent_service.schemas.outreach import DraftedMessage

    with pytest.raises(Exception, match="schema validation"):
        provider.complete(
            "draft_message", system="s", user="u", schema=DraftedMessage, context={}
        )


def test_factory_defaults_to_mock() -> None:
    provider = create_provider_from_env(env={})
    assert provider.name == "mock"


def test_factory_openai_requires_key() -> None:
    with pytest.raises(ProviderConfigurationError):
        create_provider_from_env(env={"AGENT_LLM_PROVIDER": "openai"})


def test_factory_builds_openai_with_env_config() -> None:
    provider = create_provider_from_env(
        env={
            "AGENT_LLM_PROVIDER": "openai",
            "AGENT_LLM_MODEL": "gpt-4.1-mini",
            "OPENAI_API_KEY": "env-test-key",  # fake key for factory wiring only
        }
    )
    assert isinstance(provider, OpenAIProvider)
    assert provider.model == "gpt-4.1-mini"


def test_factory_anthropic_requires_key() -> None:
    with pytest.raises(ProviderConfigurationError):
        create_provider_from_env(env={"AGENT_LLM_PROVIDER": "anthropic"})


def test_factory_rejects_unknown_provider() -> None:
    with pytest.raises(ProviderConfigurationError):
        create_provider_from_env(env={"AGENT_LLM_PROVIDER": "gemini"})
