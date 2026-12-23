from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.core.limiter import limiter
from app.models.db_models import LearningPlan, Student
from app.models.schemas import PlanRejectRequest, SignalRequest
from app.services.adaptation_service import AdaptationService
from app.services.llm_orchestrator import LLMOrchestrator

router = APIRouter(prefix="/api/students", tags=["Learning Plans & Adaptation"])


@router.get("/{student_id}/plan/history")
def get_plan_history(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return AdaptationService(db).get_plan_history(student=student)


@router.get("/{student_id}/plan/compare/{version_a}/{version_b}")
def compare_plan_versions(
    version_a: int,
    version_b: int,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return AdaptationService(db).compare_versions(
        student=student,
        version_a=version_a,
        version_b=version_b,
    )


@router.post("/{student_id}/plan/{version}/accept")
def accept_plan_version(
    version: int,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return AdaptationService(db).accept_plan(student=student, version=version)


@router.post("/{student_id}/plan/{version}/reject")
def reject_plan_version(
    version: int,
    payload: PlanRejectRequest | None = None,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return AdaptationService(db).reject_plan(
        student=student,
        version=version,
        reason=payload.reason if payload else None,
    )


@router.get("/{student_id}/plan")
def get_student_plan(
    version: int | None = Query(default=None),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    query = db.query(LearningPlan).filter(LearningPlan.student_id == student.student_id)
    if version is not None:
        plan = query.filter(LearningPlan.version == version).first()
        if not plan:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Plan version {version} not found for this student.",
            )
    else:
        plan = query.filter(LearningPlan.is_active.is_(True)).order_by(LearningPlan.version.desc()).first()

    if not plan:
        LLMOrchestrator(db).generate_validated_plan(
            student=student,
            reason="On-demand baseline plan generation",
        )
        plan = query.filter(LearningPlan.is_active.is_(True)).order_by(LearningPlan.version.desc()).first()

    all_versions = [
        {
            "version": p.version,
            "status": p.status,
            "is_active": p.is_active,
            "parent_version": p.parent_version,
            "created_reason": p.created_reason,
            "adaptation_metadata": p.adaptation_metadata,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "accepted_at": p.accepted_at.isoformat() if p.accepted_at else None,
        }
        for p in query.order_by(LearningPlan.version.desc()).all()
    ]

    return {
        "student_id": student.student_id,
        "version": plan.version,
        "status": plan.status,
        "is_active": plan.is_active,
        "parent_version": plan.parent_version,
        "created_reason": plan.created_reason,
        "adaptation_metadata": plan.adaptation_metadata,
        "plan_payload": plan.plan_payload,
        "versions": all_versions,
    }


@router.post("/{student_id}/plan/generate")
@limiter.limit(settings.AI_RATE_LIMIT)
def regenerate_student_plan(
    request: Request,
    reason: str = "Manual plan regeneration",
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    plan = LLMOrchestrator(db).generate_validated_plan(student=student, reason=reason)
    return {
        "student_id": student.student_id,
        "version": plan["version"],
        "status": plan["status"],
        "is_active": plan["is_active"],
        "parent_version": plan["parent_version"],
        "created_reason": plan["created_reason"],
        "plan_payload": plan["payload"],
    }


@router.post("/{student_id}/signals")
@limiter.limit(settings.AI_RATE_LIMIT)
def ingest_signal(
    request: Request,
    payload: SignalRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    result = AdaptationService(db).adapt_from_signal(
        student=student,
        skill_id=payload.skill_id,
        score=payload.score,
        signal_type=payload.signal_type,
        new_goal=payload.new_target_goal,
        notes=payload.notes or "",
        auto_accept=payload.auto_accept,
    )
    return {
        "student_id": student.student_id,
        "adaptation": result,
    }
