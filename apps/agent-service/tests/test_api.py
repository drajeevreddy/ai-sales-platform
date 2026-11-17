"""HTTP contract tests for the agent service (TestClient, mock provider).

Fixtures come from conftest.py.
"""

from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_ready_reports_mock_provider(client: TestClient) -> None:
    response = client.get("/ready")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["provider"] == "mock"


def test_score_lead_endpoint_contract(client: TestClient) -> None:
    payload = {
        "lead": {
            "companyName": "Acme Logistics",
            "contactName": "Priya Sharma",
            "email": "priya@acmelogistics.com",
            "jobTitle": "Head of Operations",
            "industry": "Logistics",
            "location": "Mumbai, India",
            "companySize": 250,
        },
        "icp": {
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
        },
    }
    response = client.post("/agents/lead-generation/score-lead", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"score", "breakdown", "icpMatch", "missingFields", "recommendedAction", "rationale"}
    assert body["score"] == 79
    assert body["icpMatch"] is True
    assert body["recommendedAction"] == "PROCEED_TO_OUTREACH"
    assert set(body["breakdown"]) == {
        "industry", "location", "size", "businessFit", "engagement", "dataQuality",
    }


def test_classify_reply_endpoint(client: TestClient) -> None:
    response = client.post(
        "/agents/outreach/classify-reply", json={"message": "Please unsubscribe me."}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["classification"] == "UNSUBSCRIBE"
    assert 0.0 <= body["confidence"] <= 1.0


def test_classify_reply_rejects_empty_message(client: TestClient) -> None:
    response = client.post("/agents/outreach/classify-reply", json={"message": ""})
    assert response.status_code == 422


def test_draft_message_endpoint(client: TestClient) -> None:
    response = client.post(
        "/agents/outreach/draft-message",
        json={
            "lead": {"companyName": "Acme Logistics", "industry": "Logistics"},
            "template": {"subject": "Hi {contactName}", "body": "Hello {companyName} team"},
            "businessContext": "We sell freight software.",
            "variables": {"contactName": "Priya", "companyName": "Acme"},
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["subject"] == "Hi Priya"
    assert body["body"] == "Hello Acme team"
    assert body["pricingGuardTriggered"] is False


def test_summarize_call_endpoint(client: TestClient) -> None:
    response = client.post(
        "/agents/sales-calling/summarize-call",
        json={"transcript": "AI: Hi, this is an AI assistant calling from Acme.\nProspect: not interested"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["outcome"] == "NOT_INTERESTED"
    assert set(body["qualification"]) == {"answers", "intent", "budget", "timeline"}


def test_summarize_activity_endpoint(client: TestClient) -> None:
    response = client.post(
        "/agents/crm/summarize-activity",
        json={"events": [{"type": "note_created"}, {"type": "deal_stage_change"}]},
    )
    assert response.status_code == 200
    body = response.json()
    assert "2 activity event(s)" in body["summary"]
    assert body["nextAction"]


def test_summarize_activity_rejects_empty_events(client: TestClient) -> None:
    response = client.post("/agents/crm/summarize-activity", json={"events": []})
    assert response.status_code == 422
