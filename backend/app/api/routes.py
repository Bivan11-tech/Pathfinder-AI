from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import (
    get_authorized_student,
    get_current_user,
    require_admin,
)
from app.core.limiter import limiter
from app.models.db_models import (
    ChatMessage,
    LearningPlan,
    Student,
    StudentSkillEvidence,
    User,
)
from app.models.schemas import (
    AdminStudentUpdateRequest,
    ChatRequest,
    DiagnosticSubmitRequest,
    OnboardStudentRequest,
    SignalRequest,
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
        weight = 1.0 if item.source_type in {"course_grade", "diagnostic_quiz", "project_checkpoint"} else 0.3
        db.add(
            StudentSkillEvidence(
                student_id=student.student_id,
                skill_id=item.skill_id,
                proficiency_score=item.proficiency_score,
                source_type=item.source_type,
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


@router.get("/students/{student_id}/diagnostic")
def get_diagnostic_quiz(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    engine = DeterministicEngine(db)
    proficiencies = engine.compute_skill_proficiencies(student.student_id)
    gaps = engine.compute_skill_gaps(student, proficiencies)

    target_skills = [g["skill_id"] for g in gaps[:6]]
    if not target_skills:
        target_skills = ["prog_fund", "dsa", "databases", "os"]

    questions = [
        {
            "question_id": f"q_{idx + 1}",
            "skill_id": skill_id,
            "prompt": f"Diagnostic check for '{skill_id}': rate or answer mastery check #{idx + 1}.",
            "max_score": 100,
        }
        for idx, skill_id in enumerate(target_skills)
    ]

    return {
        "student_id": student.student_id,
        "target_goal": student.target_goal,
        "questions": questions,
    }


@router.post("/students/{student_id}/diagnostic/submit")
@limiter.limit(settings.AI_RATE_LIMIT)
def submit_diagnostic(
    request: Request,
    payload: DiagnosticSubmitRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    for ans in payload.answers:
        db.add(
            StudentSkillEvidence(
                student_id=student.student_id,
                skill_id=ans.skill_id,
                proficiency_score=ans.score,
                source_type="diagnostic_quiz",
                reliability_weight=1.0,
                updated_at=datetime.now(timezone.utc),
            )
        )
    db.commit()

    orchestrator = LLMOrchestrator(db)
    plan = orchestrator.generate_validated_plan(
        student=student,
        reason="Initial plan generated after diagnostic assessment",
    )
    return {
        "student_id": student.student_id,
        "plan_version": plan["version"],
        "plan": plan["payload"],
    }


@router.get("/students/{student_id}/plan")
def get_student_plan(
    version: int | None = Query(default=None),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    query = db.query(LearningPlan).filter(LearningPlan.student_id == student.student_id)
    if version is not None:
        plan = query.filter(LearningPlan.version == version).first()
    else:
        plan = query.filter(LearningPlan.is_active.is_(True)).order_by(LearningPlan.version.desc()).first()

    if not plan:
        orchestrator = LLMOrchestrator(db)
        orchestrator.generate_validated_plan(
            student=student,
            reason="On-demand baseline plan generation",
        )
        plan = query.filter(LearningPlan.is_active.is_(True)).order_by(LearningPlan.version.desc()).first()

    all_versions = [
        {
            "version": p.version,
            "is_active": p.is_active,
            "created_reason": p.created_reason,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        }
        for p in query.order_by(LearningPlan.version.desc()).all()
    ]

    return {
        "student_id": student.student_id,
        "version": plan.version,
        "is_active": plan.is_active,
        "created_reason": plan.created_reason,
        "plan_payload": plan.plan_payload,
        "versions": all_versions,
    }


@router.post("/students/{student_id}/plan/generate")
@limiter.limit(settings.AI_RATE_LIMIT)
def regenerate_student_plan(
    request: Request,
    reason: str = "Manual plan regeneration",
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    orchestrator = LLMOrchestrator(db)
    plan = orchestrator.generate_validated_plan(student=student, reason=reason)
    return {
        "student_id": student.student_id,
        "version": plan["version"],
        "created_reason": plan["created_reason"],
        "plan_payload": plan["payload"],
    }


@router.post("/students/{student_id}/signals")
@limiter.limit(settings.AI_RATE_LIMIT)
def ingest_signal(
    request: Request,
    payload: SignalRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    orchestrator = LLMOrchestrator(db)
    result = orchestrator.adapt_from_signal(
        student=student,
        skill_id=payload.skill_id,
        score=payload.score,
        signal_type=payload.signal_type,
        new_goal=payload.new_target_goal,
        notes=payload.notes or "",
    )
    return {
        "student_id": student.student_id,
        "adaptation": result,
    }


@router.post("/chat/{student_id}")
@limiter.limit(settings.AI_RATE_LIMIT)
def chat_with_buddy(
    request: Request,
    payload: ChatRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    session_id = payload.session_id or f"session_{student.student_id}"

    orchestrator = LLMOrchestrator(db)
    reply = orchestrator.chat_turn(
        student=student,
        session_id=session_id,
        user_message=payload.message,
    )

    history = (
        db.query(ChatMessage)
        .filter(ChatMessage.student_id == student.student_id)
        .order_by(ChatMessage.id.desc())
        .limit(20)
        .all()
    )

    return {
        "student_id": student.student_id,
        "session_id": session_id,
        "reply": reply,
        "recent_messages": [
            {
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in reversed(history)
        ],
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
