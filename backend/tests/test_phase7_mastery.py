from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import CourseSkillMap, PracticeExercise, StudentSkillEvidence
from tests.test_orchestration_and_api import _auth_headers, _build_test_app_and_db


def test_mastery_weighting_confidence_and_self_declared_vs_verified():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")

    db = SessionLocal()
    try:
        # Self-declared high score on os must NOT grant 'mastered'
        db.add(
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="os",
                proficiency_score=95.0,
                source_type="self_declared",
                reliability_weight=0.3,
            )
        )
        # Add self-declared 100 alongside existing diagnostic 35 (weight 1.0) on dsa
        db.add(
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="dsa",
                proficiency_score=100.0,
                source_type="self_declared",
                reliability_weight=0.3,
            )
        )
        db.commit()
    finally:
        db.close()

    os_m = client.get("/api/students/S1024/mastery/os", headers=s1024)
    assert os_m.status_code == 200
    os_body = os_m.json()
    assert os_body["proficiency_score"] == 95.0
    assert os_body["has_verified_evidence"] is False
    assert os_body["mastery_level"] == "proficient"  # NOT mastered!
    assert os_body["confidence"] < 0.3
    assert os_body["recommended_next_action"]["action_type"] == "verify_skill"

    dsa_m = client.get("/api/students/S1024/mastery/dsa", headers=s1024)
    assert dsa_m.status_code == 200
    dsa_body = dsa_m.json()
    # Weighted: (35*1.0 + 100*0.3) / 1.3 = 50.0
    assert dsa_body["proficiency_score"] == 50.0
    assert dsa_body["has_verified_evidence"] is True
    assert dsa_body["verified_evidence_count"] == 1
    assert dsa_body["self_declared_evidence_count"] == 1
    assert dsa_body["mastery_level"] == "developing"
    assert dsa_body["confidence"] > os_body["confidence"]
    assert "diagnostic_quiz" in dsa_body["source_breakdown"]
    assert "self_declared" in dsa_body["source_breakdown"]


def test_no_false_mastery_from_course_completion():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")

    db = SessionLocal()
    try:
        # S1024 has completed CS101; map CS101 -> prog_fund
        db.add(CourseSkillMap(course_code="CS101", skill_id="prog_fund", coverage_level="intermediate"))
        # Even an explicit course_completion row must carry 0 weight
        db.add(
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="prog_fund",
                proficiency_score=100.0,
                source_type="course_completion",
                reliability_weight=1.0,  # overridden to 0.0 by MasteryService
            )
        )
        db.commit()
    finally:
        db.close()

    resp = client.get("/api/students/S1024/mastery/prog_fund", headers=s1024)
    assert resp.status_code == 200
    body = resp.json()
    assert body["proficiency_score"] is None
    assert body["confidence"] == 0.0
    assert body["mastery_level"] == "unassessed"
    assert body["has_verified_evidence"] is False
    assert body["covered_by_completed_courses"] == ["CS101"]
    assert body["recommended_next_action"]["action_type"] == "take_diagnostic"

    overview = client.get("/api/students/S1024/mastery", headers=s1024)
    assert overview.status_code == 200
    assert overview.json()["summary"]["unassessed_completed_course_skills_count"] == 1


def test_historical_progression_snapshots_and_evidence_filters():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    s1024 = _auth_headers("usr_s1024", "student")

    db = SessionLocal()
    try:
        db.add(
            PracticeExercise(
                exercise_id="ex_dsa_snap",
                skill_id="dsa",
                title="Binary Search Complexity",
                description="Pick Big-O",
                difficulty="beginner",
                question_type="mcq",
                content={"prompt": "Binary search?", "options": ["O(log n)", "O(n)"]},
                expected_answer="O(log n)",
                max_score=10.0,
                estimated_minutes=5,
                is_active=True,
            )
        )
        db.commit()
    finally:
        db.close()

    # Diagnostic submit records snapshot #1 for dsa
    start = client.get("/api/students/S1024/diagnostic?skill_id=dsa", headers=s1024)
    attempt_id = start.json()["attempt_id"]
    diag_submit = client.post(
        "/api/students/S1024/diagnostic/submit",
        json={
            "attempt_id": attempt_id,
            "answers": [{"question_id": "q_dsa_1", "submitted_answer": "O(log n)"}],
        },
        headers=s1024,
    )
    assert diag_submit.status_code == 200

    # Practice submit records snapshot #2 for dsa
    prac_submit = client.post(
        "/api/students/S1024/practice/ex_dsa_snap/submit",
        json={"submitted_answer": "O(log n)"},
        headers=s1024,
    )
    assert prac_submit.status_code == 200

    dsa_m = client.get("/api/students/S1024/mastery/dsa", headers=s1024)
    assert dsa_m.status_code == 200
    prog = dsa_m.json()["historical_progression"]
    assert len(prog) == 2
    assert prog[1]["mastery_score"] >= prog[0]["mastery_score"]
    assert prog[1]["confidence"] > prog[0]["confidence"]
    assert len(dsa_m.json()["recent_assessment_results"]) >= 2

    # Evidence list with verified_only & source_type filters
    all_ev = client.get("/api/students/S1024/evidence?skill_id=dsa", headers=s1024)
    assert all_ev.status_code == 200
    assert all_ev.json()["total"] == 3

    prac_ev = client.get(
        "/api/students/S1024/evidence?skill_id=dsa&source_type=practice_exercise&verified_only=true",
        headers=s1024,
    )
    assert prac_ev.status_code == 200
    assert prac_ev.json()["total"] == 1
    assert prac_ev.json()["items"][0]["is_verified"] is True

    # Missing skill returns 404
    assert client.get("/api/students/S1024/mastery/nonexistent_skill", headers=s1024).status_code == 404

    # Cross-student blocked
    assert client.get("/api/students/S2048/mastery", headers=s1024).status_code == 403
    assert client.get("/api/students/S2048/evidence", headers=s1024).status_code == 403
