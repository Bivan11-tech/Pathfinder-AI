import json
import types
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pgvector.sqlalchemy import Vector

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.courses import router as courses_router
from app.api.dashboard import router as dashboard_router
from app.api.diagnostics import (
    admin_router as admin_diagnostics_router,
    router as diagnostics_router,
)
from app.api.feedback import router as feedback_router
from app.api.learning import router as learning_router
from app.api.mastery import router as mastery_router
from app.api.plans import router as plans_router
from app.api.practice import (
    admin_router as admin_practice_router,
    router as practice_router,
)
from app.api.resources import router as resources_router
from app.api.routes import router as api_router
from app.core.database import Base, get_db
from app.core.limiter import limiter
from app.core.security import create_access_token, hash_password
from app.models.db_models import (
    AcademicRule,
    Course,
    CoursePrerequisite,
    CourseSkillMap,
    DiagnosticQuestion,
    LearningPlan,
    LearningResource,
    Skill,
    Student,
    StudentSkillEvidence,
    User,
)
from app.services.llm_orchestrator import LLMOrchestrator
import app.services.llm_orchestrator as orch_module
from fastapi import FastAPI
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded


@compiles(Vector, "sqlite")
def _compile_vector_sqlite(type_, compiler, **kw):
    return "TEXT"


def _build_test_app_and_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    seed_db = SessionLocal()
    seed_db.add_all(
        [
            AcademicRule(
                rule_id="R01",
                rule_type="max_credits_per_sem",
                branch_scope="ALL",
                threshold_value=24,
                description="Max credits per semester",
            ),
            Skill(skill_id="prog_fund", name="Programming Fundamentals", category="Programming"),
            Skill(skill_id="dsa", name="Data Structures & Algorithms", category="Programming"),
            Skill(skill_id="databases", name="Database Management Systems", category="Systems"),
            Skill(skill_id="os", name="Operating Systems", category="Systems"),
            DiagnosticQuestion(
                question_id="q_dsa_1",
                skill_id="dsa",
                question_text="What is the worst-case time complexity of binary search?",
                question_type="mcq",
                options=["O(log n)", "O(n)", "O(n^2)", "O(1)"],
                correct_answer="O(log n)",
                explanation="Binary search halves the search space each iteration.",
                difficulty="beginner",
                marks=2.0,
                is_active=True,
            ),
            DiagnosticQuestion(
                question_id="q_db_1",
                skill_id="databases",
                question_text="Which SQL clause filters grouped rows after GROUP BY?",
                question_type="mcq",
                options=["HAVING", "WHERE", "SELECT", "ORDER BY"],
                correct_answer="HAVING",
                explanation="HAVING filters groups post-aggregation.",
                difficulty="beginner",
                marks=2.0,
                is_active=True,
            ),
            DiagnosticQuestion(
                question_id="q_os_1",
                skill_id="os",
                question_text="Which condition is NOT required for deadlock?",
                question_type="mcq",
                options=["Preemption", "Mutual exclusion", "Hold and wait", "Circular wait"],
                correct_answer="Preemption",
                explanation="Deadlock requires no preemption.",
                difficulty="intermediate",
                marks=3.0,
                is_active=True,
            ),
            Course(
                course_code="CS101",
                title="Intro to Programming",
                department="CSE",
                credits=4,
                semester_offered="Both",
                course_type="Core",
                mode="Offline",
                syllabus_text="Programming basics",
            ),
            Course(
                course_code="CS201",
                title="Data Structures and Algorithms",
                department="CSE",
                credits=4,
                semester_offered="Both",
                course_type="Minor",
                mode="Offline",
                syllabus_text="Trees, graphs, DP",
            ),
            CoursePrerequisite(course_code="CS201", prereq_course_code="CS101", logic_group="AND"),
            CourseSkillMap(course_code="CS201", skill_id="dsa", coverage_level="advanced"),
            LearningResource(
                resource_id="RES01",
                skill_id="dsa",
                title="DSA Practice Set",
                source_type="Practice_Set",
                url="https://example.com/res01",
                estimated_hours=6.0,
                difficulty="intermediate",
            ),
            User(
                user_id="usr_s1024",
                email="s1024@example.edu",
                password_hash=hash_password("StrongPass123!"),
                role="student",
                is_active=True,
            ),
            User(
                user_id="usr_s2048",
                email="s2048@example.edu",
                password_hash=hash_password("StrongPass123!"),
                role="student",
                is_active=True,
            ),
            User(
                user_id="usr_admin",
                email="admin@example.edu",
                password_hash=hash_password("AdminPass123!"),
                role="admin",
                is_active=True,
            ),
            Student(
                student_id="S1024",
                user_id="usr_s1024",
                name="Aarav Sharma",
                branch="Chemical Engineering",
                current_year=3,
                current_semester=5,
                cgpa=7.8,
                completed_courses=[{"code": "CS101", "grade": "B"}],
                target_goal="Software engineering role after graduation",
                declared_interests=["machine learning"],
                weekly_hours_available=8.0,
                constraints={"open_electives_remaining": 2, "credit_headroom_next_sem": 6},
                preferences={"formats": ["hands-on coding problems"]},
            ),
            Student(
                student_id="S2048",
                user_id="usr_s2048",
                name="Diya Verma",
                branch="CSE",
                current_year=2,
                current_semester=4,
                cgpa=8.5,
                completed_courses=[{"code": "CS101", "grade": "A"}],
                target_goal="SDE",
                declared_interests=["systems"],
                weekly_hours_available=10.0,
                constraints={},
                preferences={},
            ),
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="dsa",
                proficiency_score=35.0,
                source_type="diagnostic_quiz",
                reliability_weight=1.0,
            ),
        ]
    )
    seed_db.commit()
    seed_db.close()

    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.include_router(auth_router)
    app.include_router(chat_router)
    app.include_router(dashboard_router)
    app.include_router(diagnostics_router)
    app.include_router(admin_diagnostics_router)
    app.include_router(courses_router)
    app.include_router(resources_router)
    app.include_router(learning_router)
    app.include_router(mastery_router)
    app.include_router(plans_router)
    app.include_router(practice_router)
    app.include_router(admin_practice_router)
    app.include_router(feedback_router)
    app.include_router(api_router)

    def override_get_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    return app, SessionLocal


def _auth_headers(user_id: str = "usr_s1024", role: str = "student") -> dict[str, str]:
    token, _ = create_access_token(subject=user_id, role=role)
    return {"Authorization": f"Bearer {token}"}


def _valid_plan_json() -> str:
    return json.dumps(
        {
            "goal_summary": "Build DSA and backend foundations within weekly hours.",
            "readiness_notes": "CS101 completed; ready for CS201.",
            "mismatches_and_tradeoffs": ["Balanced weekly hours against core semester load."],
            "semesters": [
                {
                    "semester_label": "Semester 5",
                    "items": [
                        {
                            "item_type": "institute_course",
                            "code_or_id": "CS201",
                            "title": "Data Structures and Algorithms",
                            "credits": 4,
                            "hours_per_week": 4.0,
                            "rationale": "Addresses DSA skill gap.",
                        },
                        {
                            "item_type": "open_resource",
                            "code_or_id": "RES01",
                            "title": "DSA Practice Set",
                            "credits": 0,
                            "hours_per_week": 3.0,
                            "rationale": "Hands-on practice for weak areas.",
                        },
                    ],
                }
            ],
        }
    )


def test_health_and_plan_generation(monkeypatch):
    app, SessionLocal = _build_test_app_and_db()
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    def fake_completion(**kwargs):
        return types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=_valid_plan_json()))]
        )

    monkeypatch.setattr(orch_module, "completion", fake_completion)

    db = SessionLocal()
    try:
        student = db.query(Student).filter(Student.student_id == "S1024").first()
        orch = LLMOrchestrator(db)
        plan = orch.generate_validated_plan(student=student, reason="Initial plan test")
        assert plan is not None

        saved = db.query(LearningPlan).filter(LearningPlan.student_id == "S1024").all()
        assert len(saved) == 1
        assert saved[0].version == 1
        assert saved[0].is_active is True
    finally:
        db.close()