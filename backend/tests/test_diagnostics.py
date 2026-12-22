import json
import types
from pathlib import Path
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import (
    DiagnosticAttempt,
    DiagnosticQuestion,
    DiagnosticResponse,
    Skill,
    StudentSkillEvidence,
)
import app.services.llm_orchestrator as orch_module
from app.services.seed_loader import seed_diagnostic_questions
from tests.test_orchestration_and_api import (
    _auth_headers,
    _build_test_app_and_db,
    _valid_plan_json,
)

DATA_DIR = Path(__file__).resolve().parents[1] / "data"


def test_seed_question_bank_integrity_and_idempotency():
    with open(DATA_DIR / "courses.json", "r", encoding="utf-8") as f:
        valid_skills = {s["skill_id"] for s in json.load(f)["skills"]}
    with open(DATA_DIR / "diagnostic_questions.json", "r", encoding="utf-8") as f:
        questions = json.load(f)

    assert len(questions) >= 21
    seen_ids = set()
    for q in questions:
        assert q["question_id"] not in seen_ids
        seen_ids.add(q["question_id"])
        assert q["skill_id"] in valid_skills
        assert q["difficulty"] in {"beginner", "intermediate", "advanced"}
        assert len(q["options"]) >= 2
        assert len(q["options"]) == len(set(q["options"]))
        assert q["correct_answer"] in q["options"]

    _, SessionLocal = _build_test_app_and_db()
    db = SessionLocal()
    try:
        for sid in valid_skills:
            if not db.query(Skill).filter(Skill.skill_id == sid).first():
                db.add(Skill(skill_id=sid, name=sid, category="General"))
        db.commit()

        added_first = seed_diagnostic_questions(db, data_dir=str(DATA_DIR))
        assert added_first == len(questions)
        added_second = seed_diagnostic_questions(db, data_dir=str(DATA_DIR))
        assert added_second == 0
    finally:
        db.close()


def test_diagnostic_retrieval_hides_answers_and_filters():
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    headers = _auth_headers("usr_s1024", "student")

    resp = client.get("/api/students/S1024/diagnostic?limit=2", headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["attempt_id"].startswith("diag_")
    assert body["question_count"] == 2
    assert len(body["questions"]) == 2
    for q in body["questions"]:
        assert "correct_answer" not in q
        assert "explanation" not in q

    # Filter by skill_id and alias ("dbms" -> "databases")
    db_resp = client.get("/api/students/S1024/diagnostic?skill_id=dbms", headers=headers)
    assert db_resp.status_code == 200
    assert all(q["skill_id"] == "databases" for q in db_resp.json()["questions"])

    # Filter by difficulty
    diff_resp = client.get("/api/students/S1024/diagnostic?difficulty=intermediate", headers=headers)
    assert diff_resp.status_code == 200
    assert len(diff_resp.json()["questions"]) == 1
    assert diff_resp.json()["questions"][0]["difficulty"] == "intermediate"

    # Missing match returns 404
    empty_resp = client.get("/api/students/S1024/diagnostic?skill_id=unknown_skill", headers=headers)
    assert empty_resp.status_code == 404


def test_diagnostic_server_side_scoring_evidence_history_and_plan(monkeypatch):
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    headers = _auth_headers("usr_s1024", "student")

    def fake_completion(**kwargs):
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=_valid_plan_json()))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    start = client.get("/api/students/S1024/diagnostic", headers=headers)
    assert start.status_code == 200
    attempt_id = start.json()["attempt_id"]

    # Include a forged client "score" field — backend must ignore it and compute from correct_answer
    submit = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [
                {"question_id": "q_dsa_1", "submitted_answer": "o(log n)", "time_taken_seconds": 12, "score": 0},
                {"question_id": "q_db_1", "submitted_answer": "WHERE", "time_taken_seconds": 20, "score": 100},
            ],
        },
        headers=headers,
    )
    assert submit.status_code == 200
    data = submit.json()
    assert data["status"] == "submitted"
    assert data["earned_marks"] == 2.0
    assert data["total_marks"] == 4.0
    assert data["total_score"] == 50.0
    assert data["skill_summary"]["dsa"]["score_percentage"] == 100.0
    assert data["skill_summary"]["databases"]["score_percentage"] == 0.0
    assert data["plan_status"] == "generated"
    assert data["plan_version"] == 1
    assert data["plan"] is not None

    # Double submit rejected with 409
    dup_submit = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [{"question_id": "q_dsa_1", "submitted_answer": "O(log n)"}],
        },
        headers=headers,
    )
    assert dup_submit.status_code == 409

    # History & detail include explanations after submission
    hist = client.get("/api/students/S1024/diagnostic/history", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()["attempts"]) == 1
    assert hist.json()["attempts"][0]["total_score"] == 50.0

    detail = client.get(f"/api/students/S1024/diagnostic/{attempt_id}", headers=headers)
    assert detail.status_code == 200
    assert all("correct_answer" in r for r in detail.json()["responses"])

    # Verify DB persistence & evidence rows
    db = SessionLocal()
    try:
        att = db.query(DiagnosticAttempt).filter_by(attempt_id=attempt_id).first()
        assert att.status == "submitted" and att.total_score == 50.0
        assert db.query(DiagnosticResponse).filter_by(attempt_id=attempt_id).count() == 2
        ev = (
            db.query(StudentSkillEvidence)
            .filter_by(student_id="S1024", source_type="diagnostic_quiz")
            .all()
        )
        assert any(e.skill_id == "dsa" and e.proficiency_score == 100.0 and e.reliability_weight == 1.0 for e in ev)
        assert any(e.skill_id == "databases" and e.proficiency_score == 0.0 and e.reliability_weight == 1.0 for e in ev)
    finally:
        db.close()


def test_diagnostic_validation_errors_and_llm_fallback(monkeypatch):
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    s1024_headers = _auth_headers("usr_s1024", "student")
    s2048_headers = _auth_headers("usr_s2048", "student")

    start = client.get("/api/students/S1024/diagnostic", headers=s1024_headers)
    attempt_id = start.json()["attempt_id"]

    # Another student cannot submit to S1024's attempt
    cross = client.post(
        "/api/students/S2048/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [{"question_id": "q_dsa_1", "submitted_answer": "O(log n)"}],
        },
        headers=s2048_headers,
    )
    assert cross.status_code == 404

    # Invalid question_id
    bad_q = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [{"question_id": "does_not_exist", "submitted_answer": "X"}],
        },
        headers=s1024_headers,
    )
    assert bad_q.status_code == 400

    # Duplicate question_id in one payload
    dup_q = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [
                {"question_id": "q_dsa_1", "submitted_answer": "O(log n)"},
                {"question_id": "q_dsa_1", "submitted_answer": "O(n)"},
            ],
        },
        headers=s1024_headers,
    )
    assert dup_q.status_code == 400

    # LLM failure still persists diagnostic score and returns gracefully
    def failing_completion(**kwargs):
        raise RuntimeError("Provider down")

    monkeypatch.setattr(orch_module, "completion", failing_completion)

    ok_fallback = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [{"question_id": "q_dsa_1", "submitted_answer": "O(log n)"}],
        },
        headers=s1024_headers,
    )
    assert ok_fallback.status_code == 200
    assert ok_fallback.json()["total_score"] == 100.0
    assert ok_fallback.json()["plan_status"] == "skipped_llm_unavailable"


def test_admin_hybrid_question_generation_and_curation(monkeypatch):
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    student_headers = _auth_headers("usr_s1024", "student")
    admin_headers = _auth_headers("usr_admin", "admin")

    # Students cannot invoke admin generator or curation endpoints
    assert client.post(
        "/api/admin/diagnostics/generate",
        json={"skill_id": "dsa", "difficulty": "intermediate", "count": 2},
        headers=student_headers,
    ).status_code == 403
    assert client.get("/api/admin/diagnostics/questions", headers=student_headers).status_code == 403

    fake_llm_payload = json.dumps(
        {
            "questions": [
                {
                    "question_text": "Which traversal visits a BST in strictly sorted order?",
                    "options": ["In-order", "Pre-order", "Post-order", "Level-order"],
                    "correct_answer": "In-order",
                    "explanation": "In-order visits left subtree, node, then right subtree.",
                    "difficulty": "intermediate",
                    "marks": 2,
                },
                {
                    # Invalid: correct_answer not present in options — must be discarded
                    "question_text": "Invalid generated question should be ignored by validator?",
                    "options": ["Alpha", "Beta", "Gamma"],
                    "correct_answer": "Delta",
                    "explanation": "Bad answer key.",
                    "difficulty": "intermediate",
                    "marks": 2,
                },
                {
                    # Duplicate of already-seeded q_dsa_1 — must be skipped
                    "question_text": "What is the worst-case time complexity of binary search?",
                    "options": ["O(log n)", "O(n)", "O(n^2)", "O(1)"],
                    "correct_answer": "O(log n)",
                    "explanation": "Duplicate.",
                    "difficulty": "beginner",
                    "marks": 1,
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
        "/api/admin/diagnostics/generate",
        json={
            "skill_id": "dsa",
            "difficulty": "intermediate",
            "count": 3,
            "activate_immediately": False,
        },
        headers=admin_headers,
    )
    assert gen.status_code == 200
    body = gen.json()
    assert body["generated_count"] == 1
    assert body["skipped_duplicates"] == 1
    assert body["activated"] is False
    new_qid = body["questions"][0]["question_id"]
    assert body["questions"][0]["is_active"] is False

    # Inactive generated question must NOT be served to students yet
    student_quiz = client.get("/api/students/S1024/diagnostic?skill_id=dsa", headers=student_headers)
    assert all(q["question_id"] != new_qid for q in student_quiz.json()["questions"])

    # Admin activates the reviewed question
    patch = client.patch(
        f"/api/admin/diagnostics/questions/{new_qid}",
        json={"is_active": True},
        headers=admin_headers,
    )
    assert patch.status_code == 200
    assert patch.json()["is_active"] is True

    # Invalid update where correct_answer not in options rejected
    bad_patch = client.patch(
        f"/api/admin/diagnostics/questions/{new_qid}",
        json={"correct_answer": "NotAnOption"},
        headers=admin_headers,
    )
    assert bad_patch.status_code == 400

    # Admin list sees all questions including answer key
    listing = client.get("/api/admin/diagnostics/questions?skill_id=dsa", headers=admin_headers)
    assert listing.status_code == 200
    assert any(q["question_id"] == new_qid and "correct_answer" in q for q in listing.json()["items"])

    # Now student receives the activated question
    student_quiz_after = client.get("/api/students/S1024/diagnostic?skill_id=dsa", headers=student_headers)
    assert any(q["question_id"] == new_qid for q in student_quiz_after.json()["questions"])

    db = SessionLocal()
    try:
        assert db.query(DiagnosticQuestion).filter_by(question_id=new_qid).first().is_active is True
    finally:
        db.close()
