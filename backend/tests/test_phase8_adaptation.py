import json
import types
from fastapi.testclient import TestClient

from app.core.limiter import limiter
from app.models.db_models import (
    AcademicRule,
    Course,
    CoursePrerequisite,
    LearningPlan,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine
import app.services.llm_orchestrator as orch_module
from tests.test_orchestration_and_api import _auth_headers, _build_test_app_and_db


def _plan_json(goal_summary: str, items: list[dict], semester_label: str = "Semester 5") -> str:
    return json.dumps(
        {
            "goal_summary": goal_summary,
            "readiness_notes": "Checked prerequisites.",
            "mismatches_and_tradeoffs": [],
            "semesters": [
                {
                    "semester_label": semester_label,
                    "items": items,
                }
            ],
        }
    )


def test_deterministic_academic_constraint_violations():
    _, SessionLocal = _build_test_app_and_db()
    db = SessionLocal()
    try:
        db.add_all(
            [
                AcademicRule(
                    rule_id="R_MINOR",
                    rule_type="min_cgpa_minor",
                    branch_scope="ALL",
                    threshold_value=7.5,
                    description="Min CGPA for minor",
                ),
                AcademicRule(
                    rule_id="R_ONLINE",
                    rule_type="max_online_credits",
                    branch_scope="ALL",
                    threshold_value=3.0,
                    description="Max online credits",
                ),
                Course(
                    course_code="CS301",
                    title="Database Systems",
                    department="CSE",
                    credits=4,
                    semester_offered="Even",
                    course_type="Minor",
                    mode="Online",
                    syllabus_text="SQL",
                ),
                Course(
                    course_code="CS302",
                    title="Operating Systems",
                    department="CSE",
                    credits=4,
                    semester_offered="Odd",
                    course_type="Core",
                    mode="Offline",
                    syllabus_text="OS",
                ),
                Course(
                    course_code="CS401",
                    title="ML Capstone",
                    department="CSE",
                    credits=4,
                    semester_offered="Both",
                    course_type="Elective",
                    mode="Offline",
                    syllabus_text="ML",
                ),
                CoursePrerequisite(course_code="CS301", prereq_course_code="CS201", logic_group="AND"),
                # OR prereq: either CS201 or CS101 satisfies CS401
                CoursePrerequisite(course_code="CS401", prereq_course_code="CS201", logic_group="OR"),
                CoursePrerequisite(course_code="CS401", prereq_course_code="CS101", logic_group="OR"),
            ]
        )
        student = db.query(Student).filter_by(student_id="S1024").first()
        student.cgpa = 6.9  # below Minor threshold
        student.constraints = {"excluded_pairs": [["CS201", "CS302"]]}
        db.commit()

        engine = DeterministicEngine(db)

        # CS401 is eligible because OR prereq CS101 is already completed!
        eligible_codes = {c.course_code for c in engine.get_eligible_courses(student, ["CS101"])}
        assert "CS401" in eligible_codes
        assert "CS301" not in eligible_codes  # low CGPA + missing CS201

        res = engine.validate_plan(
            student=student,
            semester_courses={"Semester 5": ["CS101", "CS301", "CS302", "CS201", "NOPE999"]},
            semester_hours={"Semester 5": 12.0},
            semester_items={
                "Semester 5": [
                    {"code_or_id": "CS201", "skill_addressed": "prog_fund"},
                ]
            },
            mastered_skill_ids={"prog_fund"},
        )
        assert res["is_valid"] is False
        error_codes = {e["code"] for e in res["errors"]}
        assert "unknown_course" in error_codes
        assert "already_completed" in error_codes
        assert "semester_unavailable" in error_codes  # CS301 is Even in Semester 5 (Odd)
        assert "cgpa_ineligible" in error_codes  # CS301 Minor with CGPA 6.9
        assert "max_online_credits_exceeded" in error_codes  # 4 online > 3
        assert "excluded_pair_conflict" in error_codes  # CS201 + CS302 in constraints
        assert "weekly_hours_exceeded" in error_codes  # 12 > 8

        warning_codes = {w["code"] for w in res["warnings"]}
        assert "already_mastered_skill" in warning_codes
    finally:
        db.close()


def test_adaptation_history_compare_accept_reject_and_no_overwrite(monkeypatch):
    limiter.reset()
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)
    headers = _auth_headers("usr_s1024", "student")
    other_headers = _auth_headers("usr_s2048", "student")

    v1_json = _plan_json(
        "Build DSA foundations",
        [
            {
                "item_type": "institute_course",
                "code_or_id": "CS201",
                "title": "Data Structures and Algorithms",
                "credits": 4,
                "hours_per_week": 4.0,
                "skill_addressed": "dsa",
                "rationale": "Core DSA gap.",
                "prerequisites": ["CS101"],
                "expected_outcome": "Solve tree/graph problems.",
                "completion_criteria": "Pass coursework",
                "mastery_criteria": ">= 75% assessment",
            }
        ],
    )
    v2_json = _plan_json(
        "Advance beyond intro DSA",
        [
            {
                "item_type": "institute_course",
                "code_or_id": "CS201",
                "title": "Data Structures and Algorithms",
                "credits": 4,
                "hours_per_week": 2.0,
                "skill_addressed": "dsa",
                "rationale": "Focus only on advanced DP.",
            },
            {
                "item_type": "open_resource",
                "code_or_id": "RES01",
                "title": "DSA Practice Set",
                "credits": 0,
                "hours_per_week": 3.0,
                "skill_addressed": "dsa",
                "rationale": "Targeted problem solving.",
            },
        ],
    )
    v3_json = _plan_json(
        "Pivot to Higher Studies prep",
        [
            {
                "item_type": "open_resource",
                "code_or_id": "RES01",
                "title": "DSA Practice Set",
                "credits": 0,
                "hours_per_week": 4.0,
                "skill_addressed": "dsa",
                "rationale": "Maintain algorithmic readiness.",
            }
        ],
    )

    queue = [v1_json, v2_json, v3_json]

    def fake_completion(**kwargs):
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=queue.pop(0)))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    # 1. Generate v1 (first plan becomes active)
    g1 = client.post("/api/students/S1024/plan/generate?reason=Baseline", headers=headers)
    assert g1.status_code == 200
    assert g1.json()["version"] == 1
    assert g1.json()["status"] == "active"
    assert g1.json()["is_active"] is True

    # 2. High assessment score -> creates PROPOSED v2 WITHOUT overwriting active v1
    sig_high = client.post(
        "/api/students/S1024/signals",
        json={"skill_id": "dsa", "score": 90.0, "signal_type": "diagnostic_quiz", "notes": "Aced test"},
        headers=headers,
    )
    assert sig_high.status_code == 200
    adapt_v2 = sig_high.json()["adaptation"]
    assert adapt_v2["version"] == 2
    assert adapt_v2["status"] == "proposed"
    assert adapt_v2["is_active"] is False
    assert adapt_v2["parent_version"] == 1
    meta2 = adapt_v2["adaptation_metadata"]
    assert meta2["trigger"]["skill_id"] == "dsa"
    assert len(meta2["changes"]["added"]) == 1
    assert len(meta2["changes"]["modified"]) == 1
    assert len(meta2["evidence"]) == 1

    # Verify v1 is STILL active
    active_now = client.get("/api/students/S1024/plan", headers=headers)
    assert active_now.json()["version"] == 1
    assert active_now.json()["is_active"] is True

    # Cannot reject active v1
    assert client.post("/api/students/S1024/plan/1/reject", headers=headers).status_code == 409

    # 3. Compare v1 vs v2
    cmp_resp = client.get("/api/students/S1024/plan/compare/1/2", headers=headers)
    assert cmp_resp.status_code == 200
    assert cmp_resp.json()["goal_summary_changed"] is True
    assert len(cmp_resp.json()["changes"]["added"]) == 1
    assert cmp_resp.json()["changes"]["added"][0]["code_or_id"] == "RES01"
    assert len(cmp_resp.json()["changes"]["modified"]) == 1

    # 4. Accept v2 -> supersedes v1
    acc = client.post("/api/students/S1024/plan/2/accept", headers=headers)
    assert acc.status_code == 200
    assert acc.json()["status"] == "accepted"
    assert acc.json()["plan"]["accepted_at"] is not None

    # 5. Activity signal + goal change -> creates proposed v3 without fabricating mastery evidence
    db = SessionLocal()
    try:
        ev_before = db.query(StudentSkillEvidence).filter_by(student_id="S1024").count()
    finally:
        db.close()

    sig_goal = client.post(
        "/api/students/S1024/signals",
        json={
            "skill_id": "dsa",
            "score": 100.0,
            "signal_type": "resource_completion",
            "new_target_goal": "Higher_Studies",
        },
        headers=headers,
    )
    assert sig_goal.status_code == 200
    assert sig_goal.json()["adaptation"]["version"] == 3
    assert sig_goal.json()["adaptation"]["status"] == "proposed"
    assert sig_goal.json()["adaptation"]["adaptation_metadata"]["trigger"]["goal_changed"] is True
    assert sig_goal.json()["adaptation"]["adaptation_metadata"]["evidence"] == []

    db = SessionLocal()
    try:
        ev_after = db.query(StudentSkillEvidence).filter_by(student_id="S1024").count()
        assert ev_after == ev_before  # resource_completion did NOT fabricate evidence!
    finally:
        db.close()

    # 6. Reject v3 leaves v2 active, and rejected v3 cannot later be accepted
    rej = client.post(
        "/api/students/S1024/plan/3/reject",
        json={"reason": "Want to keep CS201 in plan"},
        headers=headers,
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    assert rej.json()["plan"]["adaptation_metadata"]["rejection_reason"] == "Want to keep CS201 in plan"
    assert client.post("/api/students/S1024/plan/3/accept", headers=headers).status_code == 409

    # 7. History contains all 3 versions with proper statuses
    hist = client.get("/api/students/S1024/plan/history", headers=headers)
    assert hist.status_code == 200
    status_by_v = {v["version"]: v["status"] for v in hist.json()["versions"]}
    assert status_by_v == {1: "superseded", 2: "active", 3: "rejected"}

    # Missing version comparison returns 404
    assert client.get("/api/students/S1024/plan/compare/1/99", headers=headers).status_code == 404

    # Cross-student blocked
    assert client.get("/api/students/S1024/plan/history", headers=other_headers).status_code == 403
    assert client.post("/api/students/S2048/plan/2/accept", headers=headers).status_code == 403
