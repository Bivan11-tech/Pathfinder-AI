import json
import types
from fastapi.testclient import TestClient

from tests.test_orchestration_and_api import (
    _auth_headers,
    _build_test_app_and_db,
    _valid_plan_json,
)
from app.models.db_models import ChatMessage, LearningPlan, StudentSkillEvidence
import app.services.llm_orchestrator as orch_module


def test_full_adaptation_and_chat_persistence(monkeypatch):
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    turn_counter = {"n": 0}

    def fake_completion(**kwargs):
        turn_counter["n"] += 1
        messages = kwargs.get("messages", [])
        last_user = messages[-1]["content"] if messages else ""

        # If this looks like a chat turn (non-JSON expected), return a buddy reply
        if "Persistent Student State:" in (messages[0]["content"] if messages else ""):
            reply = f"Buddy reply #{turn_counter['n']} for: {last_user[:40]}"
        else:
            reply = _valid_plan_json()

        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=reply))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    headers = _auth_headers("usr_s1024", "student")

    # 1. Generate v1 plan
    gen_resp = client.post("/api/students/S1024/plan/generate?reason=Baseline", headers=headers)
    assert gen_resp.status_code == 200
    assert gen_resp.json()["version"] == 1

    # 2. High-score signal (>= 85) -> proposed v2, then explicitly accept
    high_resp = client.post(
        "/api/students/S1024/signals",
        json={
            "skill_id": "dsa",
            "score": 90.0,
            "signal_type": "quiz_score",
            "notes": "Strong mock test",
        },
        headers=headers,
    )
    assert high_resp.status_code == 200
    assert high_resp.json()["adaptation"]["status"] == "proposed"
    acc2 = client.post("/api/students/S1024/plan/2/accept", headers=headers)
    assert acc2.status_code == 200

    # 3. Low-score signal (< 50) + goal update -> proposed v3, then explicitly accept
    low_resp = client.post(
        "/api/students/S1024/signals",
        json={
            "skill_id": "databases",
            "score": 38.0,
            "signal_type": "quiz_score",
            "new_target_goal": "Software engineering role after graduation",
            "notes": "Needs SQL practice",
        },
        headers=headers,
    )
    assert low_resp.status_code == 200
    assert low_resp.json()["adaptation"]["status"] == "proposed"
    acc3 = client.post("/api/students/S1024/plan/3/accept", headers=headers)
    assert acc3.status_code == 200

    # 4. Multi-turn chat persistence
    session_id = "sess_s1024_e2e"
    c1 = client.post(
        "/api/chat/S1024",
        json={"session_id": session_id, "message": "Why CS201?"},
        headers=headers,
    )
    c2 = client.post(
        "/api/chat/S1024",
        json={"session_id": session_id, "message": "Can I add 30 credits?"},
        headers=headers,
    )
    assert c1.status_code == 200
    assert c2.status_code == 200

    # 5. Verify database state
    db = SessionLocal()
    try:
        plans = (
            db.query(LearningPlan)
            .filter(LearningPlan.student_id == "S1024")
            .order_by(LearningPlan.version.asc())
            .all()
        )
        assert [p.version for p in plans] == [1, 2, 3]
        assert plans[0].is_active is False
        assert plans[1].is_active is False
        assert plans[2].is_active is True

        evidences = (
            db.query(StudentSkillEvidence)
            .filter(StudentSkillEvidence.student_id == "S1024")
            .all()
        )
        assert any(e.skill_id == "dsa" and e.proficiency_score == 90.0 for e in evidences)
        assert any(e.skill_id == "databases" and e.proficiency_score == 38.0 for e in evidences)

        msgs = (
            db.query(ChatMessage)
            .filter(ChatMessage.student_id == "S1024")
            .order_by(ChatMessage.id.asc())
            .all()
        )
        assert len(msgs) >= 4
        assert [m.role for m in msgs[-4:]] == ["user", "assistant", "user", "assistant"]
    finally:
        db.close()