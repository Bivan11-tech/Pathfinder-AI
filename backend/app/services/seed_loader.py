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
    LearningPlan,
    LearningResource,
    Skill,
    Student,
    StudentSkillEvidence,
)


def index_rag_if_configured(db: Session, force_reembed: bool = False) -> dict[str, int] | None:
    if not settings.LLM_API_KEY:
        return None
    from app.services.rag_engine import RAGEngine

    return RAGEngine(db).index_knowledge_base(force_reembed=force_reembed)


def load_seed_data(db: Session, force_reset: bool = False):
    if force_reset:
        db.query(ChatMessage).delete()
        db.query(LearningPlan).delete()
        db.query(StudentSkillEvidence).delete()
        db.query(Student).delete()
        db.query(CourseSkillMap).delete()
        db.query(CoursePrerequisite).delete()
        db.query(LearningResource).delete()
        db.query(Course).delete()
        db.query(Skill).delete()
        db.query(AcademicRule).delete()
        db.commit()

    if db.query(Course).first() is not None:
        rag_stats = index_rag_if_configured(db, force_reembed=False)
        return {"status": "already_seeded", "rag_indexing": rag_stats}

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
    rag_stats = index_rag_if_configured(db, force_reembed=force_reset)
    return {"status": "seeded_successfully", "rag_indexing": rag_stats}