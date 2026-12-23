import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.db_models import (
    AcademicRule,
    Course,
    CoursePrerequisite,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()

    session.add_all(
        [
            AcademicRule(
                rule_id="R01",
                rule_type="max_credits_per_sem",
                branch_scope="ALL",
                threshold_value=20,
                description="Max credits",
            ),
            AcademicRule(
                rule_id="R02",
                rule_type="min_cgpa_minor",
                branch_scope="ALL",
                threshold_value=7.5,
                description="Min CGPA for minor",
            ),
            Course(
                course_code="CS101",
                title="Intro to Programming",
                department="CSE",
                credits=6,
                semester_offered="Odd",
                course_type="Core",
                mode="Offline",
                syllabus_text="Variables, loops, functions, and basic programming.",
            ),
            Course(
                course_code="CS201",
                title="Data Structures & Algorithms",
                department="CSE",
                credits=8,
                semester_offered="Even",
                course_type="Minor",
                mode="Offline",
                syllabus_text="Arrays, linked lists, trees, graphs, sorting, and algorithms.",
            ),
            Course(
                course_code="CS301",
                title="Databases",
                department="CSE",
                credits=6,
                semester_offered="Odd",
                course_type="Elective",
                mode="Offline",
                syllabus_text="Relational model, SQL, normalization, and transactions.",
            ),
            CoursePrerequisite(course_code="CS201", prereq_course_code="CS101"),
            CoursePrerequisite(course_code="CS301", prereq_course_code="CS201"),
            Student(
                student_id="S1024",
                name="Test Student",
                branch="ChE",
                current_year=3,
                current_semester=5,
                cgpa=7.8,
                completed_courses=["CS101"],
                target_goal="SDE",
                weekly_hours_available=8,
                preferences={"excluded_pairs": [["CS201", "CS301"]]},
            ),
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="dsa",
                proficiency_score=32.0,
                source_type="diagnostic_quiz",
                reliability_weight=1.0,
            ),
            StudentSkillEvidence(
                student_id="S1024",
                skill_id="dsa",
                proficiency_score=90.0,
                source_type="self_declared",
                reliability_weight=0.2,
            ),
        ]
    )
    session.commit()
    try:
        yield session
    finally:
        session.close()


def test_weighted_proficiency_and_gaps(db_session):
    engine = DeterministicEngine(db_session)
    student = db_session.query(Student).filter_by(student_id="S1024").first()

    profs = engine.compute_skill_proficiencies("S1024")
    # (32*1.0 + 90*0.2) / 1.2 = 50 / 1.2 = 41.67
    assert profs["dsa"]["score"] == pytest.approx(41.67, abs=0.05)

    gaps = engine.compute_skill_gaps(student, profs)
    assert any(g["skill_id"] == "dsa" and g["gap"] > 0 for g in gaps)


def test_prerequisites_and_plan_validation(db_session):
    engine = DeterministicEngine(db_session)
    student = db_session.query(Student).filter_by(student_id="S1024").first()

    # Only CS101 completed -> CS201 eligible, CS301 blocked
    eligible_after_cs101 = engine.get_eligible_courses(student, ["CS101"], target_semester="Even")
    codes = {c.course_code for c in eligible_after_cs101}
    assert "CS201" in codes
    assert "CS301" not in codes

    # Conflicting pair check
    invalid = engine.validate_plan(student, {"Sem 5": ["CS201", "CS301"]}, estimated_hours_per_week=6)
    assert invalid["is_valid"] is False
    assert len(invalid["violations"]) >= 1

    # Valid plan check (CS101 completed and CS201 offered in Even semester Sem 6)
    valid = engine.validate_plan(student, {"Sem 6": ["CS201"]}, estimated_hours_per_week=7)
    assert valid["is_valid"] is True