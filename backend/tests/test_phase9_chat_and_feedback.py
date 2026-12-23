import types
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import LearningActivity, LearningPlan
import app.services.llm_orchestrator as orch_module
from tests.test_orchestration_and_api import _auth_headers, _build_test_app_and_db


def test_chat_session_isolation_context_and_crud(monkeypatch):
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")
    s2048 = _auth_headers("usr_s2048", "student")

    db = SessionLocal()
    try:
        db.add(
            LearningPlan(
                student_id="S1024",
                version=1,
                is_active=True,
                status="active",
                plan_payload={"goal_summary": "Master DSA", "semesters": []},
                created_reason="Baseline",
            )
        )
        db.add(
            LearningActivity(
                student_id="S1024",
                resource_id="RES01",
                activity_type="learning_started",
                duration_minutes=35.0,
                completed=False,
                completion_percentage=50.0,
            )
        )
        db.commit()
    finally:
        db.close()

    captured_calls: list[list[dict[str, str]]] = []

    def fake_completion(**kwargs):
        messages = kwargs.get("messages", [])
        captured_calls.append(messages)
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content="Helpful buddy answer."))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    # Turn 1 in Session A
    a1 = client.post(
        "/api/chat/S1024",
        json={"session_id": "sess_a", "message": "Secret question in session A"},
        headers=s1024,
    )
    assert a1.status_code == 200
    assert a1.json()["session_id"] == "sess_a"
    assert len(a1.json()["recent_messages"]) == 2

    # Turn 1 in Session B must NOT see Session A history in response OR LLM prompt!
    b1 = client.post(
        "/api/chat/S1024",
        json={"session_id": "sess_b", "message": "Unrelated question in session B"},
        headers=s1024,
    )
    assert b1.status_code == 200
    assert len(b1.json()["recent_messages"]) == 2
    assert all("Secret question in session A" not in m["content"] for m in b1.json()["recent_messages"])

    b_prompt_messages = captured_calls[1]
    assert all("Secret question in session A" not in m["content"] for m in b_prompt_messages)

    # Verify enriched system context includes plan, evidence, activities, constraints, resources
    sys_content = b_prompt_messages[0]["content"]
    assert "recent_evidence" in sys_content
    assert "recent_learning_activities" in sys_content
    assert "academic_constraints" in sys_content
    assert "Master DSA" in sys_content
    assert "relevant_resources" in sys_content

    # Turn 2 in Session A sees Session A turn 1, NOT Session B
    a2 = client.post(
        "/api/chat/S1024",
        json={"session_id": "sess_a", "message": "Follow-up in session A"},
        headers=s1024,
    )
    assert a2.status_code == 200
    assert len(a2.json()["recent_messages"]) == 4
    a2_prompt_messages = captured_calls[2]
    assert any("Secret question in session A" in m["content"] for m in a2_prompt_messages[1:])
    assert all("Unrelated question in session B" not in m["content"] for m in a2_prompt_messages)

    # Omitting session_id auto-generates a fresh session ID
    auto = client.post(
        "/api/chat/S1024",
        json={"message": "Fresh conversation"},
        headers=s1024,
    )
    assert auto.status_code == 200
    assert auto.json()["session_id"].startswith("sess_")
    assert auto.json()["session_id"] not in {"sess_a", "sess_b"}

    # List sessions
    sessions = client.get("/api/chat/S1024/sessions", headers=s1024)
    assert sessions.status_code == 200
    assert sessions.json()["total"] == 3
    sess_ids = {s["session_id"] for s in sessions.json()["sessions"]}
    assert {"sess_a", "sess_b"}.issubset(sess_ids)

    # Fetch single session history
    detail = client.get("/api/chat/S1024/sessions/sess_a", headers=s1024)
    assert detail.status_code == 200
    assert detail.json()["message_count"] == 4

    # Cross-student blocked
    assert client.get("/api/chat/S1024/sessions", headers=s2048).status_code == 403
    assert client.get("/api/chat/S1024/sessions/sess_a", headers=s2048).status_code == 403
    assert client.delete("/api/chat/S1024/sessions/sess_a", headers=s2048).status_code == 403

    # Delete session A
    deleted = client.delete("/api/chat/S1024/sessions/sess_a", headers=s1024)
    assert deleted.status_code == 200
    assert deleted.json()["deleted_messages"] == 4
    assert client.get("/api/chat/S1024/sessions/sess_a", headers=s1024).status_code == 404
    assert client.delete("/api/chat/S1024/sessions/sess_a", headers=s1024).status_code == 404


def test_chat_llm_failure_handled_gracefully(monkeypatch):
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")

    def failing_completion(**kwargs):
        raise RuntimeError("secret-provider-api-key-12345")

    monkeypatch.setattr(orch_module, "completion", failing_completion)

    resp = client.post(
        "/api/chat/S1024",
        json={"session_id": "sess_fail", "message": "Help me"},
        headers=s1024,
    )
    assert resp.status_code == 503
    assert "secret-provider-api-key-12345" not in resp.text
    assert "unavailable" in resp.json()["detail"].lower()


def test_student_feedback_validation_filters_and_ownership():
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")
    s2048 = _auth_headers("usr_s2048", "student")

    # Invalid feedback_type rejected
    bad_type = client.post(
        "/api/students/S1024/feedback",
        json={"feedback_type": "invalid_type", "reference_id": "RES01", "rating": 5},
        headers=s1024,
    )
    assert bad_type.status_code == 400

    # Invalid rating rejected
    bad_rating = client.post(
        "/api/students/S1024/feedback",
        json={"feedback_type": "learning_resource", "reference_id": "RES01", "rating": 6},
        headers=s1024,
    )
    assert bad_rating.status_code == 422

    # Valid feedback across all supported types
    for fb_type, ref_id, rating in [
        ("roadmap_recommendation", "plan_v1", 5),
        ("learning_resource", "RES01", 4),
        ("ai_buddy", "sess_a", 5),
        ("practice_question", "pe_dsa_01", 3),
    ]:
        resp = client.post(
            "/api/students/S1024/feedback",
            json={
                "feedback_type": fb_type,
                "reference_id": ref_id,
                "rating": rating,
                "comment": f"Feedback for {ref_id}",
            },
            headers=s1024,
        )
        assert resp.status_code == 201

    all_fb = client.get("/api/students/S1024/feedback?limit=2&offset=0", headers=s1024)
    assert all_fb.status_code == 200
    assert all_fb.json()["total"] == 4
    assert len(all_fb.json()["items"]) == 2

    filtered = client.get(
        "/api/students/S1024/feedback?feedback_type=learning_resource&reference_id=RES01",
        headers=s1024,
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["rating"] == 4

    # Cross-student blocked
    assert client.get("/api/students/S1024/feedback", headers=s2048).status_code == 403
    assert client.post(
        "/api/students/S1024/feedback",
        json={"feedback_type": "ai_buddy", "reference_id": "x", "rating": 1},
        headers=s2048,
    ).status_code == 403
