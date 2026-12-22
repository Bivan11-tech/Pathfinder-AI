from pathlib import Path
from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pgvector.sqlalchemy import Vector

from app.core.database import Base
from app.models.db_models import (
    Course,
    CoursePrerequisite,
    CourseSkillMap,
    DiagnosticAttempt,
    DiagnosticQuestion,
    DiagnosticResponse,
    LearningActivity,
    LearningPlan,
    LearningResource,
    PracticeAttempt,
    PracticeExercise,
    Skill,
    SkillMasterySnapshot,
    Student,
    StudentFeedback,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]

EXPECTED_TABLES = {
    "courses",
    "course_prerequisites",
    "skills",
    "course_skill_map",
    "academic_rules",
    "learning_resources",
    "users",
    "refresh_tokens",
    "students",
    "student_skill_evidence",
    "learning_plans",
    "chat_messages",
    "diagnostic_questions",
    "diagnostic_attempts",
    "diagnostic_responses",
    "learning_activities",
    "practice_exercises",
    "practice_attempts",
    "student_feedback",
    "skill_mastery_snapshots",
}


@compiles(Vector, "sqlite")
def _compile_vector_sqlite(type_, compiler, **kw):
    return "TEXT"


def _make_alembic_config(db_url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    return cfg


def test_alembic_upgrade_and_downgrade_fresh_db(tmp_path):
    db_file = tmp_path / "fresh.sqlite"
    db_url = f"sqlite:///{db_file.as_posix()}"
    cfg = _make_alembic_config(db_url)

    command.upgrade(cfg, "head")

    engine = create_engine(db_url)
    tables = set(inspect(engine).get_table_names())
    assert EXPECTED_TABLES.issubset(tables)

    plan_cols = {c["name"] for c in inspect(engine).get_columns("learning_plans")}
    assert {"status", "adaptation_metadata", "parent_version", "accepted_at", "updated_at"}.issubset(plan_cols)

    chat_cols = {c["name"] for c in inspect(engine).get_columns("chat_messages")}
    assert "session_id" in chat_cols

    student_cols = {c["name"] for c in inspect(engine).get_columns("students")}
    assert "user_id" in student_cols

    engine.dispose()

    command.downgrade(cfg, "base")

    engine = create_engine(db_url)
    tables_after = set(inspect(engine).get_table_names())
    assert "diagnostic_questions" not in tables_after
    assert "practice_exercises" not in tables_after
    assert "skill_mastery_snapshots" not in tables_after
    assert "student_feedback" not in tables_after
    assert "users" not in tables_after
    engine.dispose()


def test_alembic_upgrade_preserves_legacy_data_and_backfills(tmp_path):
    db_file = tmp_path / "legacy.sqlite"
    db_url = f"sqlite:///{db_file.as_posix()}"
    engine = create_engine(db_url)

    # Simulate pre-Phase-2 database created by original create_all()
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE courses (course_code VARCHAR(20) PRIMARY KEY, title VARCHAR(200) NOT NULL, "
            "department VARCHAR(100) NOT NULL, credits INTEGER NOT NULL, course_type VARCHAR(50) NOT NULL, "
            "mode VARCHAR(20), syllabus_text TEXT NOT NULL, embedding TEXT, semester_offered VARCHAR(20))"
        ))
        conn.execute(text(
            "CREATE TABLE course_prerequisites (id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "course_code VARCHAR(20) NOT NULL, prereq_course_code VARCHAR(20) NOT NULL, logic_group VARCHAR(10))"
        ))
        conn.execute(text(
            "CREATE TABLE skills (skill_id VARCHAR(50) PRIMARY KEY, name VARCHAR(100) NOT NULL, "
            "category VARCHAR(50) NOT NULL, description TEXT)"
        ))
        conn.execute(text(
            "CREATE TABLE course_skill_map (id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "course_code VARCHAR(20) NOT NULL, skill_id VARCHAR(50) NOT NULL, coverage_level VARCHAR(20))"
        ))
        conn.execute(text(
            "CREATE TABLE academic_rules (rule_id VARCHAR(50) PRIMARY KEY, rule_type VARCHAR(50) NOT NULL, "
            "branch_scope VARCHAR(50), threshold_value FLOAT NOT NULL, description TEXT NOT NULL)"
        ))
        conn.execute(text(
            "CREATE TABLE learning_resources (resource_id VARCHAR(50) PRIMARY KEY, skill_id VARCHAR(50) NOT NULL, "
            "title VARCHAR(200) NOT NULL, source_type VARCHAR(50) NOT NULL, url VARCHAR(300) NOT NULL, "
            "estimated_hours FLOAT, difficulty VARCHAR(20), embedding TEXT)"
        ))
        conn.execute(text(
            "CREATE TABLE students (student_id VARCHAR(50) PRIMARY KEY, name VARCHAR(100) NOT NULL, "
            "branch VARCHAR(50) NOT NULL, current_year INTEGER NOT NULL, current_semester INTEGER NOT NULL, "
            "cgpa FLOAT NOT NULL, completed_courses JSON, target_goal VARCHAR(100) NOT NULL, "
            "declared_interests JSON, weekly_hours_available FLOAT, constraints JSON, preferences JSON)"
        ))
        conn.execute(text(
            "CREATE TABLE student_skill_evidence (evidence_id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "student_id VARCHAR(50) NOT NULL, skill_id VARCHAR(50) NOT NULL, proficiency_score FLOAT NOT NULL, "
            "source_type VARCHAR(50) NOT NULL, reliability_weight FLOAT NOT NULL, updated_at DATETIME)"
        ))
        conn.execute(text(
            "CREATE TABLE learning_plans (plan_id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "student_id VARCHAR(50) NOT NULL, version INTEGER, is_active BOOLEAN, plan_payload JSON NOT NULL, "
            "created_reason VARCHAR(200) NOT NULL, created_at DATETIME)"
        ))
        conn.execute(text(
            "CREATE TABLE chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "student_id VARCHAR(50) NOT NULL, role VARCHAR(20) NOT NULL, content TEXT NOT NULL, created_at DATETIME)"
        ))

        conn.execute(text(
            "INSERT INTO students (student_id, name, branch, current_year, current_semester, cgpa, target_goal) "
            "VALUES ('S1024', 'Aarav', 'ChE', 3, 5, 7.8, 'SDE')"
        ))
        conn.execute(text(
            "INSERT INTO learning_plans (student_id, version, is_active, plan_payload, created_reason, created_at) "
            "VALUES ('S1024', 1, 0, '{\"semesters\": []}', 'Initial', '2026-01-01 00:00:00')"
        ))
        conn.execute(text(
            "INSERT INTO learning_plans (student_id, version, is_active, plan_payload, created_reason, created_at) "
            "VALUES ('S1024', 2, 1, '{\"semesters\": []}', 'Adapted', '2026-01-02 00:00:00')"
        ))
        conn.execute(text(
            "INSERT INTO chat_messages (student_id, role, content, created_at) "
            "VALUES ('S1024', 'user', 'Hello buddy', '2026-01-02 01:00:00')"
        ))
    engine.dispose()

    # Run upgrade on populated legacy DB
    cfg = _make_alembic_config(db_url)
    command.upgrade(cfg, "head")

    engine = create_engine(db_url)
    with engine.connect() as conn:
        student = conn.execute(text("SELECT student_id, name, user_id FROM students")).fetchone()
        assert student == ("S1024", "Aarav", None)

        plans = conn.execute(
            text("SELECT version, is_active, status, updated_at FROM learning_plans ORDER BY version ASC")
        ).fetchall()
        assert len(plans) == 2
        assert plans[0][0] == 1 and plans[0][2] == "superseded"
        assert plans[1][0] == 2 and plans[1][2] == "active"
        assert plans[0][3] is not None and plans[1][3] is not None

        msg = conn.execute(text("SELECT student_id, session_id, content FROM chat_messages")).fetchone()
        assert msg == ("S1024", "session_S1024", "Hello buddy")

        tables = set(inspect(engine).get_table_names())
        assert EXPECTED_TABLES.issubset(tables)
    engine.dispose()


def test_new_models_and_unique_constraints():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    db = SessionLocal()
    try:
        db.add(Skill(skill_id="dsa", name="DSA", category="Programming"))
        db.add(Course(
            course_code="CS101", title="Intro", department="CSE",
            credits=4, course_type="Core", syllabus_text="Basics",
        ))
        db.add(Course(
            course_code="CS201", title="DSA", department="CSE",
            credits=4, course_type="Minor", syllabus_text="Trees",
        ))
        db.add(LearningResource(
            resource_id="RES01", skill_id="dsa", title="Guide",
            source_type="Article", url="https://example.com",
        ))
        db.add(Student(
            student_id="S1", name="Test", branch="CSE",
            current_year=2, current_semester=3, cgpa=8.0, target_goal="SDE",
        ))
        db.add(DiagnosticQuestion(
            question_id="Q1", skill_id="dsa", question_text="What is O(log n)?",
            question_type="mcq", options=["Binary search", "Bubble sort"],
            correct_answer="Binary search", difficulty="beginner", marks=2.0,
        ))
        db.add(PracticeExercise(
            exercise_id="EX1", skill_id="dsa", title="Array check",
            description="Pick best complexity", difficulty="beginner",
            question_type="mcq", content={"options": ["O(1)", "O(n)"]},
            expected_answer="O(1)", max_score=10.0, estimated_minutes=5,
        ))
        db.flush()

        attempt = DiagnosticAttempt(student_id="S1", status="in_progress")
        db.add(attempt)
        db.flush()

        db.add(DiagnosticResponse(
            attempt_id=attempt.attempt_id, question_id="Q1",
            submitted_answer="Binary search", is_correct=True, score=2.0,
            time_taken_seconds=15,
        ))
        db.add(LearningActivity(
            student_id="S1", resource_id="RES01", activity_type="resource_opened",
            duration_minutes=20.0, completed=False, completion_percentage=50.0,
        ))
        db.add(PracticeAttempt(
            student_id="S1", exercise_id="EX1", submitted_answer="O(1)",
            score=10.0, feedback="Correct!", attempt_number=1,
        ))
        db.add(StudentFeedback(
            student_id="S1", feedback_type="learning_resource",
            reference_id="RES01", rating=5, comment="Very clear",
        ))
        db.add(SkillMasterySnapshot(
            student_id="S1", skill_id="dsa", mastery_score=72.5,
            confidence=0.8, mastery_level="proficient", evidence_count=3,
        ))
        db.add(CoursePrerequisite(course_code="CS201", prereq_course_code="CS101"))
        db.add(CourseSkillMap(course_code="CS201", skill_id="dsa", coverage_level="advanced"))
        db.add(LearningPlan(
            student_id="S1", version=1, is_active=True, status="active",
            plan_payload={"semesters": []}, created_reason="Initial",
        ))
        db.commit()

        # Verify unique constraint on (student_id, version)
        db.add(LearningPlan(
            student_id="S1", version=1, is_active=False, status="proposed",
            plan_payload={"semesters": []}, created_reason="Dup",
        ))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Verify unique constraint on (attempt_id, question_id)
        db.add(DiagnosticResponse(
            attempt_id=attempt.attempt_id, question_id="Q1",
            submitted_answer="Bubble sort", is_correct=False, score=0.0,
        ))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        # Verify unique constraint on (student_id, exercise_id, attempt_number)
        db.add(PracticeAttempt(
            student_id="S1", exercise_id="EX1", submitted_answer="O(n)",
            score=0.0, attempt_number=1,
        ))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()
        engine.dispose()
