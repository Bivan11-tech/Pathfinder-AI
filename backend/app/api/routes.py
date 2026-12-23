from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import (
    get_current_user,
    require_admin,
)
from app.models.db_models import (
    Student,
    StudentSkillEvidence,
    User,
)
from app.models.schemas import (
    AdminStudentUpdateRequest,
    OnboardStudentRequest,
)
from app.services.deterministic_engine import DeterministicEngine
from app.services.llm_orchestrator import LLMOrchestrator
from app.services.rag_engine import RAGEngine
from app.services.seed_loader import load_seed_data

router = APIRouter(prefix="/api", tags=["PathfinderAI"])


def _get_student_or_404(db: Session, student_id: str) -> Student:
    student = db.query(Student).filter(Student.student_id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found")
    return student


def _extract_completed_codes(student: Student) -> list[str]:
    raw = student.completed_courses or []
    return [
        item["code"] if isinstance(item, dict) and "code" in item else str(item)
        for item in raw
    ]


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    llm_configured = bool(settings.LLM_API_KEY)
    overall = "ok" if db_ok else "degraded"
    return {
        "status": overall,
        "database_connected": db_ok,
        "llm_configured": llm_configured,
        "llm_status": "configured" if llm_configured else "not_configured",
        "model": settings.LLM_MODEL,
        "environment": settings.ENVIRONMENT,
    }


@router.post("/students/onboard", status_code=status.HTTP_201_CREATED)
def onboard_student(
    payload: OnboardStudentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "admin":
        already_linked = db.query(Student).filter(Student.user_id == current_user.user_id).first()
        if already_linked:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This account already has a student profile.",
            )

    existing = db.query(Student).filter(Student.student_id == payload.student_id).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Student '{payload.student_id}' already exists")

    student = Student(
        student_id=payload.student_id,
        user_id=current_user.user_id if current_user.role != "admin" else None,
        name=payload.name,
        branch=payload.branch,
        current_year=payload.current_year,
        current_semester=payload.current_semester,
        cgpa=payload.cgpa,
        completed_courses=payload.completed_courses,
        target_goal=payload.target_goal,
        declared_interests=payload.declared_interests,
        weekly_hours_available=payload.weekly_hours_available,
        constraints=payload.constraints,
        preferences=payload.preferences,
    )
    db.add(student)
    db.flush()

    for item in payload.initial_skills:
        # Security: students cannot self-certify verified evidence during onboarding.
        if current_user.role == "admin" and item.source_type in {
            "course_grade",
            "diagnostic_quiz",
            "project_checkpoint",
        }:
            source_type = item.source_type
            weight = 1.0
        else:
            source_type = "self_declared"
            weight = 0.3
        db.add(
            StudentSkillEvidence(
                student_id=student.student_id,
                skill_id=item.skill_id,
                proficiency_score=item.proficiency_score,
                source_type=source_type,
                reliability_weight=weight,
                updated_at=datetime.now(timezone.utc),
            )
        )

    db.commit()
    db.refresh(student)

    engine = DeterministicEngine(db)
    proficiencies = engine.compute_skill_proficiencies(student.student_id)
    gaps = engine.compute_skill_gaps(student, proficiencies)
    eligible_courses = engine.get_eligible_courses(student, _extract_completed_codes(student))

    return {
        "student_id": student.student_id,
        "target_goal": student.target_goal,
        "proficiencies": proficiencies,
        "gaps": gaps,
        "eligible_course_count": len(eligible_courses),
    }


@router.get("/admin/students/{student_id}")
def admin_get_student(
    student_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    student = _get_student_or_404(db, student_id)
    engine = DeterministicEngine(db)
    proficiencies = engine.compute_skill_proficiencies(student.student_id)
    gaps = engine.compute_skill_gaps(student, proficiencies)
    return {
        "student": {
            "student_id": student.student_id,
            "user_id": student.user_id,
            "name": student.name,
            "branch": student.branch,
            "current_year": student.current_year,
            "current_semester": student.current_semester,
            "cgpa": student.cgpa,
            "target_goal": student.target_goal,
            "weekly_hours_available": student.weekly_hours_available,
            "completed_courses": student.completed_courses,
            "preferences": student.preferences,
        },
        "proficiencies": proficiencies,
        "gaps": gaps,
    }


@router.put("/admin/students/{student_id}")
def admin_update_student(
    student_id: str,
    payload: AdminStudentUpdateRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    student = _get_student_or_404(db, student_id)
    update_data = payload.model_dump(exclude_unset=True, exclude={"replan"})
    for field, value in update_data.items():
        setattr(student, field, value)
    db.commit()
    db.refresh(student)

    plan_version = None
    if payload.replan:
        orchestrator = LLMOrchestrator(db)
        plan = orchestrator.generate_validated_plan(
            student=student,
            reason="Admin profile/constraint update",
        )
        plan_version = plan["version"]

    return {
        "student_id": student.student_id,
        "updated_fields": list(update_data.keys()),
        "replanned_version": plan_version,
    }


@router.post("/admin/reset")
def admin_reset_database(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    load_seed_data(db, force_reset=True)
    if settings.LLM_API_KEY:
        try:
            RAGEngine(db).index_knowledge_base()
        except Exception as exc:
            return {
                "status": "reset_complete_indexing_skipped",
                "detail": str(exc),
            }
    return {"status": "reset_complete"}
