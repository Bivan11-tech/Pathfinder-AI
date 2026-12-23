import types
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import (
    Course,
    CourseSkillMap,
    LearningActivity,
    LearningPlan,
    LearningResource,
    StudentSkillEvidence,
)
import app.services.llm_orchestrator as orch_module
from tests.test_orchestration_and_api import (
    _auth_headers,
    _build_test_app_and_db,
    _valid_plan_json,
)


def test_dashboard_empty_state_has_no_fabricated_metrics():
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    s2048_headers = _auth_headers("usr_s2048", "student")

    resp = client.get("/api/students/S2048/dashboard", headers=s2048_headers)
    assert resp.status_code == 200
    body = resp.json()

    assert body["student"]["student_id"] == "S2048"
    assert body["active_plan"] is None
    assert body["recent_activities"] == []
    assert body["recent_adaptations"] == []
    assert body["skill_proficiencies"] == {}

    ms = body["mastery_summary"]
    assert ms["tracked_skills_count"] == 0
    assert ms["verified_skills_count"] == 0
    assert ms["self_declared_only_skills_count"] == 0
    assert ms["average_proficiency_score"] is None
    assert ms["total_evidence_count"] == 0
    assert ms["submitted_diagnostics_count"] == 0
    assert ms["practice_attempts_count"] == 0
    assert ms["activity_count"] == 0
    assert ms["completed_activities_count"] == 0
    assert ms["total_logged_minutes"] == 0.0

    action_types = {a["action_type"] for a in body["recommended_next_actions"]}
    assert "take_diagnostic" in action_types
    assert "generate_plan" in action_types
    assert "start_learning" in action_types

    # Ownership check: S1024 cannot read S2048's dashboard
    forbidden = client.get("/api/students/S2048/dashboard", headers=_auth_headers("usr_s1024", "student"))
    assert forbidden.status_code == 403


def test_dashboard_populated_state_aggregates_real_records():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    headers = _auth_headers("usr_s1024", "student")

    db = SessionLocal()
    try:
        db.add(
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="prog_fund",
                proficiency_score=80.0,
                source_type="self_declared",
                reliability_weight=0.3,
            )
        )
        db.add(
            LearningActivity(
                student_id="S1024",
                resource_id="RES01",
                activity_type="learning_completed",
                duration_minutes=45.5,
                completed=True,
                completion_percentage=100.0,
            )
        )
        db.add(
            LearningPlan(
                student_id="S1024",
                version=1,
                is_active=False,
                status="superseded",
                plan_payload={"semesters": []},
                created_reason="Initial plan",
            )
        )
        db.add(
            LearningPlan(
                student_id="S1024",
                version=2,
                is_active=True,
                status="active",
                parent_version=1,
                adaptation_metadata={"trigger": {"type": "quiz_score"}},
                plan_payload={"semesters": []},
                created_reason="Adapted after quiz",
            )
        )
        db.commit()
    finally:
        db.close()

    resp = client.get("/api/students/S1024/dashboard", headers=headers)
    assert resp.status_code == 200
    body = resp.json()

    assert body["active_plan"]["version"] == 2
    assert len(body["recent_activities"]) == 1
    assert body["recent_activities"][0]["duration_minutes"] == 45.5
    assert len(body["recent_adaptations"]) == 1
    assert body["recent_adaptations"][0]["version"] == 2

    ms = body["mastery_summary"]
    assert ms["tracked_skills_count"] == 2
    assert ms["verified_skills_count"] == 1
    assert ms["self_declared_only_skills_count"] == 1
    assert ms["activity_count"] == 1
    assert ms["completed_activities_count"] == 1
    assert ms["total_logged_minutes"] == 45.5
    assert ms["completed_courses_count"] == 1


def test_student_profile_get_update_validation_and_replan(monkeypatch):
    limiter.reset()
    app, _ = _build_test_app_and_db()
    client = TestClient(app)
    headers = _auth_headers("usr_s1024", "student")

    get_resp = client.get("/api/students/S1024/profile", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Aarav Sharma"

    # Invalid CGPA rejected
    bad_resp = client.put("/api/students/S1024/profile", json={"cgpa": 12.5}, headers=headers)
    assert bad_resp.status_code == 422

    # Non-plan-impacting edit skips replanning
    name_edit = client.put(
        "/api/students/S1024/profile",
        json={"name": "Aarav S.", "replan": True},
        headers=headers,
    )
    assert name_edit.status_code == 200
    assert name_edit.json()["replan_status"] == "skipped_no_plan_impact"
    assert name_edit.json()["profile"]["name"] == "Aarav S."

    # Plan-impacting edit triggers controlled replanning
    def fake_completion(**kwargs):
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=_valid_plan_json()))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    goal_edit = client.put(
        "/api/students/S1024/profile",
        json={"weekly_hours_available": 12.0, "replan": True},
        headers=headers,
    )
    assert goal_edit.status_code == 200
    assert goal_edit.json()["replan_status"] == "replanned"
    assert goal_edit.json()["replanned_version"] == 1

    # Graceful LLM failure keeps profile update saved
    def failing_completion(**kwargs):
        raise RuntimeError("LLM offline")

    monkeypatch.setattr(orch_module, "completion", failing_completion)

    fallback = client.put(
        "/api/students/S1024/profile",
        json={"target_goal": "Higher_Studies", "replan": True},
        headers=headers,
    )
    assert fallback.status_code == 200
    assert fallback.json()["replan_status"] == "skipped_llm_unavailable"
    assert fallback.json()["profile"]["target_goal"] == "Higher_Studies"

    # Cross-student blocked
    assert client.get("/api/students/S2048/profile", headers=headers).status_code == 403


def test_course_explorer_filters_pagination_and_eligible_courses():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    db = SessionLocal()
    try:
        db.add(
            Course(
                course_code="MA201",
                title="Discrete Mathematics",
                department="MATH",
                credits=3,
                semester_offered="Odd",
                course_type="Open Elective",
                mode="Offline",
                syllabus_text="Logic, sets, combinatorics",
            )
        )
        db.add(CourseSkillMap(course_code="CS101", skill_id="prog_fund", coverage_level="intermediate"))
        db.commit()
    finally:
        db.close()

    # Search & pagination
    all_courses = client.get("/api/courses?limit=2&offset=0&sort_by=course_code&sort_order=asc")
    assert all_courses.status_code == 200
    assert all_courses.json()["total"] == 3
    assert len(all_courses.json()["items"]) == 2
    assert all_courses.json()["items"][0]["course_code"] == "CS101"

    search = client.get("/api/courses?q=Discrete")
    assert search.status_code == 200
    assert [c["course_code"] for c in search.json()["items"]] == ["MA201"]

    by_skill = client.get("/api/courses?skill_id=dsa")
    assert by_skill.status_code == 200
    assert [c["course_code"] for c in by_skill.json()["items"]] == ["CS201"]

    by_dept = client.get("/api/courses?department=CSE&course_type=Minor&credits=4")
    assert by_dept.status_code == 200
    assert [c["course_code"] for c in by_dept.json()["items"]] == ["CS201"]

    # Detail & skills
    detail = client.get("/api/courses/CS201")
    assert detail.status_code == 200
    assert detail.json()["prerequisites"][0]["prereq_course_code"] == "CS101"
    assert detail.json()["skills"][0]["skill_id"] == "dsa"

    skills = client.get("/api/courses/CS201/skills")
    assert skills.status_code == 200
    assert skills.json()["skills"][0]["name"] == "Data Structures & Algorithms"

    # Missing course returns 404
    assert client.get("/api/courses/ZZ999").status_code == 404
    assert client.get("/api/courses/ZZ999/skills").status_code == 404

    # Eligible courses respects completed CS101 and ownership
    headers = _auth_headers("usr_s1024", "student")
    elig = client.get("/api/students/S1024/eligible-courses?target_semester=Odd", headers=headers)
    assert elig.status_code == 200
    codes = {c["course_code"] for c in elig.json()["items"]}
    assert "CS201" in codes and "MA201" in codes and "CS101" not in codes

    assert client.get("/api/students/S2048/eligible-courses", headers=headers).status_code == 403


def test_learning_resources_filters_pagination_and_recommendations():
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    db = SessionLocal()
    try:
        db.add(
            LearningResource(
                resource_id="RES02",
                skill_id="databases",
                title="SQL Crash Course Video",
                source_type="Video",
                url="https://example.com/res02",
                estimated_hours=3.0,
                difficulty="beginner",
            )
        )
        db.commit()
    finally:
        db.close()

    all_res = client.get("/api/resources?limit=1&offset=0&sort_by=estimated_hours&sort_order=asc")
    assert all_res.status_code == 200
    assert all_res.json()["total"] == 2
    assert all_res.json()["items"][0]["resource_id"] == "RES02"

    # Alias filter dbms -> databases
    filtered = client.get("/api/resources?skill_id=dbms&difficulty=beginner&source_type=Video")
    assert filtered.status_code == 200
    assert [r["resource_id"] for r in filtered.json()["items"]] == ["RES02"]

    detail = client.get("/api/resources/RES01")
    assert detail.status_code == 200
    assert detail.json()["skill_name"] == "Data Structures & Algorithms"

    assert client.get("/api/resources/MISSING").status_code == 404

    # Recommended resources uses RAGEngine and attaches rationale
    headers = _auth_headers("usr_s1024", "student")
    recs = client.get("/api/students/S1024/recommended-resources?format=Video", headers=headers)
    assert recs.status_code == 200
    items = recs.json()["items"]
    assert len(items) >= 1
    assert all("rationale" in it and len(it["rationale"]) > 0 for it in items)
    assert items[0]["resource_id"] == "RES02"

    assert client.get("/api/students/S2048/recommended-resources", headers=headers).status_code == 403
