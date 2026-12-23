import json
import os
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.db_models import (
    AcademicRule,
    ChatMessage,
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
    StudentSkillEvidence,
)


def index_rag_if_configured(db: Session, force_reembed: bool = False) -> dict[str, int] | None:
    if not settings.LLM_API_KEY:
        return None
    from app.services.rag_engine import RAGEngine

    return RAGEngine(db).index_knowledge_base(force_reembed=force_reembed)


def seed_diagnostic_questions(db: Session, data_dir: str | None = None) -> int:
    """Idempotently seed baseline diagnostic questions without overwriting existing rows."""
    target_dir = data_dir or settings.SEED_DATA_DIR
    path = os.path.join(target_dir, "diagnostic_questions.json")
    if not os.path.exists(path):
        return 0

    existing_skills = {row[0] for row in db.query(Skill.skill_id).all()}
    existing_ids = {row[0] for row in db.query(DiagnosticQuestion.question_id).all()}
    added = 0
    with open(path, "r", encoding="utf-8") as f:
        for q in json.load(f):
            if q["question_id"] in existing_ids or q["skill_id"] not in existing_skills:
                continue
            db.add(DiagnosticQuestion(**q))
            added += 1
    if added:
        db.commit()
    return added


def seed_practice_exercises(db: Session, data_dir: str | None = None) -> int:
    """Idempotently seed baseline practice exercises without overwriting existing rows."""
    target_dir = data_dir or settings.SEED_DATA_DIR
    path = os.path.join(target_dir, "practice_exercises.json")
    if not os.path.exists(path):
        return 0

    existing_skills = {row[0] for row in db.query(Skill.skill_id).all()}
    existing_ids = {row[0] for row in db.query(PracticeExercise.exercise_id).all()}
    added = 0
    with open(path, "r", encoding="utf-8") as f:
        for ex in json.load(f):
            if ex["exercise_id"] in existing_ids or ex["skill_id"] not in existing_skills:
                continue
            db.add(PracticeExercise(**ex))
            added += 1
    if added:
        db.commit()
    return added


def load_seed_data(db: Session, force_reset: bool = False):
    if force_reset:
        # Preserve User & RefreshToken rows so admin accounts are not locked out.
        db.query(DiagnosticResponse).delete()
        db.query(DiagnosticAttempt).delete()
        db.query(PracticeAttempt).delete()
        db.query(LearningActivity).delete()
        db.query(StudentFeedback).delete()
        db.query(SkillMasterySnapshot).delete()
        db.query(ChatMessage).delete()
        db.query(LearningPlan).delete()
        db.query(StudentSkillEvidence).delete()
        db.query(Student).delete()
        db.query(DiagnosticQuestion).delete()
        db.query(PracticeExercise).delete()
        db.query(CourseSkillMap).delete()
        db.query(CoursePrerequisite).delete()
        db.query(LearningResource).delete()
        db.query(Course).delete()
        db.query(Skill).delete()
        db.query(AcademicRule).delete()
        db.commit()

    if db.query(Course).first() is not None:
        dq_added = seed_diagnostic_questions(db)
        pe_added = seed_practice_exercises(db)
        rag_stats = index_rag_if_configured(db, force_reembed=False)
        return {
            "status": "already_seeded",
            "diagnostic_questions_added": dq_added,
            "practice_exercises_added": pe_added,
            "rag_indexing": rag_stats,
        }

    data_dir = settings.SEED_DATA_DIR

    with open(os.path.join(data_dir, "rules.json"), "r") as f:
        for r in json.load(f):
            db.add(AcademicRule(**r))

    with open(os.path.join(data_dir, "courses.json"), "r") as f:
        catalog = json.load(f)
        for s in catalog["skills"]:
            db.add(Skill(**s))
        db.flush()

        for c in catalog["courses"]:
            prereqs = c.pop("prerequisites", [])
            skills = c.pop("skills", [])
            db.add(Course(**c))
            db.flush()

            for p_code in prereqs:
                db.add(CoursePrerequisite(course_code=c["course_code"], prereq_course_code=p_code))
            for sm in skills:
                db.add(
                    CourseSkillMap(
                        course_code=c["course_code"],
                        skill_id=sm["skill_id"],
                        coverage_level=sm["coverage_level"],
                    )
                )

    with open(os.path.join(data_dir, "resources.json"), "r") as f:
        for res in json.load(f):
            db.add(LearningResource(**res))

    with open(os.path.join(data_dir, "profiles.json"), "r") as f:
        for p in json.load(f):
            evidences = p.pop("initial_evidence", [])
            db.add(Student(**p))
            db.flush()

            for ev in evidences:
                db.add(StudentSkillEvidence(student_id=p["student_id"], **ev))

    db.commit()
    dq_added = seed_diagnostic_questions(db, data_dir=data_dir)
    pe_added = seed_practice_exercises(db, data_dir=data_dir)
    rag_stats = index_rag_if_configured(db, force_reembed=force_reset)
    return {
        "status": "seeded_successfully",
        "diagnostic_questions_added": dq_added,
        "practice_exercises_added": pe_added,
        "rag_indexing": rag_stats,
    }