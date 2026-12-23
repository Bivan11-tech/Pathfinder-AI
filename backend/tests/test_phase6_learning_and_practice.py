import json
import types
from pathlib import Path
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import (
    LearningResource,
    PracticeExercise,
    Skill,
    StudentSkillEvidence,
)
import app.services.llm_orchestrator as orch_module
from app.services.seed_loader import seed_practice_exercises
from tests.test_orchestration_and_api import _auth_headers, _build_test_app_and_db

DATA_DIR = Path(__file__).resolve().parents[1] / "data"


def test_practice_seed_integrity_and_idempotency():
    with open(DATA_DIR / "courses.json", "r", encoding="utf-8") as f:
        valid_skills = {s["skill_id"] for s in json.load(f)["skills"]}
    with open(DATA_DIR / "practice_exercises.json", "r", encoding="utf-8") as f:
        exercises = json.load(f)

    assert len(exercises) >= 14
    seen = set()
    for ex in exercises:
        assert ex["exercise_id"] not in seen
        seen.add(ex["exercise_id"])
        assert ex["skill_id"] in valid_skills
        assert ex["difficulty"] in {"beginner", "intermediate", "advanced"}
        assert ex["question_type"] in {"mcq", "objective"}
        assert str(ex["content"].get("prompt") or "").strip()
        if ex["question_type"] == "mcq":
            opts = ex["content"]["options"]
            assert len(opts) >= 2 and len(opts) == len(set(opts))
            assert ex["expected_answer"] in opts

    _, SessionLocal = _build_test_app_and_db()
    db = SessionLocal()
    try:
        for sid in valid_skills:
            if not db.query(Skill).filter(Skill.skill_id == sid).first():
                db.add(Skill(skill_id=sid, name=sid, category="General"))
        db.commit()

        added_first = seed_practice_exercises(db, data_dir=str(DATA_DIR))
        assert added_first == len(exercises)
        added_second = seed_practice_exercises(db, data_dir=str(DATA_DIR))
        assert added_second == 0
    finally:
        db.close()


def test_learning_activities_validation_ownership_and_no_false_mastery():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")
    s2048 = _auth_headers("usr_s2048", "student")

    db = SessionLocal()
    try:
        db.add(
            LearningResource(
                resource_id="RES_DB",
                skill_id="databases",
                title="SQL Guide",
                source_type="Article",
                url="https://example.com/sql",
                estimated_hours=4.0,
                difficulty="beginner",
            )
        )
        initial_evidence_count = (
            db.query(StudentSkillEvidence).filter_by(student_id="S1024").count()
        )
        db.commit()
    finally:
        db.close()

    # Invalid activity_type / duration / completion_percentage / resource
    assert client.post(
        "/api/students/S1024/activities",
        json={"resource_id": "RES01", "activity_type": "invalid_type", "duration_minutes": 10},
        headers=s1024,
    ).status_code == 400
    assert client.post(
        "/api/students/S1024/activities",
        json={"resource_id": "RES01", "activity_type": "learning_started", "duration_minutes": 9999},
        headers=s1024,
    ).status_code == 422
    assert client.post(
        "/api/students/S1024/activities",
        json={"resource_id": "RES01", "activity_type": "learning_started", "completion_percentage": 150},
        headers=s1024,
    ).status_code == 422
    assert client.post(
        "/api/students/S1024/activities",
        json={"resource_id": "MISSING", "activity_type": "resource_opened", "duration_minutes": 5},
        headers=s1024,
    ).status_code == 404

    # Create valid in-progress activity and completed activity
    a1 = client.post(
        "/api/students/S1024/activities",
        json={
            "resource_id": "RES01",
            "activity_type": "learning_started",
            "duration_minutes": 30,
            "completion_percentage": 40,
        },
        headers=s1024,
    )
    assert a1.status_code == 201
    act_id = a1.json()["activity_id"]

    # Another student cannot modify S1024's activity
    assert client.put(
        f"/api/students/S2048/activities/{act_id}",
        json={"duration_minutes": 5},
        headers=s2048,
    ).status_code == 404
    assert client.put(
        f"/api/students/S1024/activities/{act_id}",
        json={"duration_minutes": 5},
        headers=s2048,
    ).status_code == 403

    # Update to completed auto-sets completion_percentage to 100
    upd = client.put(
        f"/api/students/S1024/activities/{act_id}",
        json={"duration_minutes": 60, "completed": True},
        headers=s1024,
    )
    assert upd.status_code == 200
    assert upd.json()["completed"] is True
    assert upd.json()["completion_percentage"] == 100.0

    # Second resource activity
    a2 = client.post(
        "/api/students/S1024/activities",
        json={
            "resource_id": "RES_DB",
            "activity_type": "resource_opened",
            "duration_minutes": 30,
        },
        headers=s1024,
    )
    assert a2.status_code == 201

    # Progress aggregation reflects real DB records
    prog = client.get("/api/students/S1024/progress", headers=s1024)
    assert prog.status_code == 200
    pb = prog.json()
    assert pb["activity_count"] == 2
    assert pb["distinct_resources_count"] == 2
    assert pb["completed_resources_count"] == 1
    assert pb["total_logged_minutes"] == 90.0
    assert pb["total_logged_hours"] == 1.5

    # Completing activity must NOT fabricate StudentSkillEvidence
    db = SessionLocal()
    try:
        after_evidence_count = (
            db.query(StudentSkillEvidence).filter_by(student_id="S1024").count()
        )
        assert after_evidence_count == initial_evidence_count
    finally:
        db.close()


def test_practice_retrieval_scoring_history_evidence_and_no_code_exec():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")

    db = SessionLocal()
    try:
        db.add_all(
            [
                PracticeExercise(
                    exercise_id="ex_mcq",
                    skill_id="dsa",
                    title="Stack LIFO",
                    description="Pop order check",
                    difficulty="beginner",
                    question_type="mcq",
                    content={"prompt": "Second pop after push 1,2,3?", "options": ["1", "2", "3"], "explanation": "LIFO order."},
                    expected_answer="2",
                    max_score=10.0,
                    estimated_minutes=5,
                    is_active=True,
                ),
                PracticeExercise(
                    exercise_id="ex_obj",
                    skill_id="databases",
                    title="Primary Key",
                    description="Short answer",
                    difficulty="beginner",
                    question_type="objective",
                    content={"prompt": "Worst-case merge sort?", "hint": "Use Big-O"},
                    expected_answer="O(n log n)",
                    max_score=10.0,
                    estimated_minutes=6,
                    is_active=True,
                ),
                PracticeExercise(
                    exercise_id="ex_code",
                    skill_id="dsa",
                    title="Unsupported Code Exec",
                    description="Should not execute arbitrary code",
                    difficulty="advanced",
                    question_type="coding",
                    content={"prompt": "Write code"},
                    expected_answer="pass",
                    max_score=10.0,
                    estimated_minutes=15,
                    is_active=True,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    # Retrieval hides expected_answer & explanation
    listing = client.get("/api/students/S1024/practice?skill_id=dbms", headers=s1024)
    assert listing.status_code == 200
    assert len(listing.json()["items"]) == 1
    assert "expected_answer" not in listing.json()["items"][0]

    pub = client.get("/api/practice/ex_mcq")
    assert pub.status_code == 200
    assert "expected_answer" not in pub.json()
    assert "explanation" not in pub.json()["content"]
    assert client.get("/api/practice/missing").status_code == 404

    # First attempt wrong, second attempt right -> attempt_number increments
    wrong = client.post(
        "/api/students/S1024/practice/ex_mcq/submit",
        json={"submitted_answer": "3"},
        headers=s1024,
    )
    assert wrong.status_code == 200
    assert wrong.json()["is_correct"] is False
    assert wrong.json()["score"] == 0.0
    assert wrong.json()["attempt_number"] == 1

    right = client.post(
        "/api/students/S1024/practice/ex_mcq/submit",
        json={"submitted_answer": "2"},
        headers=s1024,
    )
    assert right.status_code == 200
    assert right.json()["is_correct"] is True
    assert right.json()["score"] == 10.0
    assert right.json()["attempt_number"] == 2
    assert right.json()["evidence_weight"] == 0.7

    # Objective whitespace/case normalization works
    obj = client.post(
        "/api/students/S1024/practice/ex_obj/submit",
        json={"submitted_answer": "  o(n   log n) "},
        headers=s1024,
    )
    assert obj.status_code == 200
    assert obj.json()["is_correct"] is True

    # Unsupported coding execution rejected cleanly
    code_resp = client.post(
        "/api/students/S1024/practice/ex_code/submit",
        json={"submitted_answer": "import os; os.system('echo hi')"},
        headers=s1024,
    )
    assert code_resp.status_code == 400
    assert "code execution" in code_resp.json()["detail"].lower()

    # Attempt history ordered properly
    hist = client.get("/api/students/S1024/practice/history", headers=s1024)
    assert hist.status_code == 200
    assert hist.json()["total"] == 3

    # Verify StudentSkillEvidence stored with reliability_weight=0.7
    db = SessionLocal()
    try:
        ev = (
            db.query(StudentSkillEvidence)
            .filter_by(student_id="S1024", source_type="practice_exercise")
            .all()
        )
        assert len(ev) == 3
        assert all(e.reliability_weight == 0.7 for e in ev)
    finally:
        db.close()

    # Ownership check
    assert client.get("/api/students/S2048/practice", headers=s1024).status_code == 403


def test_admin_hybrid_practice_generation_and_curation(monkeypatch):
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    student_headers = _auth_headers("usr_s1024", "student")
    admin_headers = _auth_headers("usr_admin", "admin")

    # Students blocked from admin generator/curation
    assert client.post(
        "/api/admin/practice/generate",
        json={"skill_id": "dsa", "difficulty": "intermediate", "question_type": "mcq", "count": 2},
        headers=student_headers,
    ).status_code == 403

    # Reject coding generation type
    assert client.post(
        "/api/admin/practice/generate",
        json={"skill_id": "dsa", "difficulty": "intermediate", "question_type": "coding", "count": 1},
        headers=admin_headers,
    ).status_code == 400

    fake_llm_payload = json.dumps(
        {
            "exercises": [
                {
                    "title": "Heap Extract-Min Complexity",
                    "description": "Identify binary heap pop complexity.",
                    "difficulty": "intermediate",
                    "question_type": "mcq",
                    "content": {
                        "prompt": "What is the worst-case time complexity of extract-min in a binary heap?",
                        "options": ["O(log n)", "O(1)", "O(n)", "O(n log n)"],
                        "explanation": "Re-heapifying traverses the tree height.",
                    },
                    "expected_answer": "O(log n)",
                    "max_score": 10,
                    "estimated_minutes": 6,
                },
                {
                    # Invalid MCQ answer not in options -> skipped
                    "title": "Invalid Generated Exercise",
                    "description": "Bad answer key.",
                    "difficulty": "intermediate",
                    "question_type": "mcq",
                    "content": {"prompt": "Pick a valid option?", "options": ["A", "B"]},
                    "expected_answer": "Z",
                    "max_score": 10,
                    "estimated_minutes": 5,
                },
            ]
        }
    )

    def fake_completion(**kwargs):
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=fake_llm_payload))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    gen = client.post(
        "/api/admin/practice/generate",
        json={
            "skill_id": "dsa",
            "difficulty": "intermediate",
            "question_type": "mcq",
            "count": 2,
            "activate_immediately": False,
        },
        headers=admin_headers,
    )
    assert gen.status_code == 200
    body = gen.json()
    assert body["generated_count"] == 1
    ex_id = body["exercises"][0]["exercise_id"]
    assert body["exercises"][0]["is_active"] is False

    # Not visible to student until activated
    assert client.get(f"/api/practice/{ex_id}").status_code == 404

    # Admin activates after review
    patch = client.patch(
        f"/api/admin/practice/exercises/{ex_id}",
        json={"is_active": True},
        headers=admin_headers,
    )
    assert patch.status_code == 200
    assert patch.json()["is_active"] is True

    # Now visible to student without expected_answer
    pub_after = client.get(f"/api/practice/{ex_id}")
    assert pub_after.status_code == 200
    assert "expected_answer" not in pub_after.json()

    # Admin list sees expected_answer
    admin_list = client.get("/api/admin/practice/exercises?skill_id=dsa", headers=admin_headers)
    assert admin_list.status_code == 200
    assert any(e["exercise_id"] == ex_id and e["expected_answer"] == "O(log n)" for e in admin_list.json()["items"])
