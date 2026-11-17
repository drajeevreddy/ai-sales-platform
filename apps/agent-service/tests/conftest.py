"""Shared fixtures and sample payloads (camelCase, matching the HTTP contract)."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from agent_service.main import create_app
from agent_service.providers.llm import LLMProvider, MockProvider

LEAD: dict[str, object] = {
    "companyName": "Acme Logistics",
    "contactName": "Priya Sharma",
    "email": "priya@acmelogistics.com",
    "jobTitle": "Head of Operations",
    "industry": "Logistics",
    "location": "Mumbai, India",
    "companySize": 250,
}

ICP: dict[str, object] = {
    "industries": ["Logistics", "Supply Chain"],
    "locations": ["India"],
    "companySizeMin": 50,
    "companySizeMax": 1000,
    "keywords": ["freight", "logistics"],
    "exclusions": ["agency"],
    "scoringWeights": {
        "industry": 30,
        "location": 20,
        "size": 10,
        "businessFit": 25,
        "engagement": 5,
        "dataQuality": 10,
    },
    "minScore": 60,
}


@pytest.fixture()
def provider() -> MockProvider:
    return MockProvider()


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(create_app(provider=MockProvider())) as test_client:
        yield test_client


@pytest.fixture()
def app_provider() -> LLMProvider:
    return MockProvider()
