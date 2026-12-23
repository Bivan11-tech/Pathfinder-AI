import logging
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.core.limiter import limiter
from app.models.db_models import Student
from app.models.schemas import StudentProfileUpdateRequest
from app.services.dashboard_service import DashboardService, serialize_student_profile
from app.services.llm_orchestrator import LLMOrchestrator

logger = logging.getLogger("pathfinder.profile")

router = APIRouter(prefix="/api/students", tags=["Dashboard & Profile"])

_PLAN_IMPACTING_FIELDS = {
    "branch",
    "current_year",
    "current_semester",
    "cgpa",
    "completed_courses",
    "target_goal",
    "weekly_hours_available",
    "constraints",
    "preferences",
}


@router.get("/{student_id}/dashboard")
def get_student_dashboard(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return DashboardService(db).build_dashboard(student=student)


@router.get("/{student_id}/profile")
def get_student_profile(
    student: Student = Depends(get_authorized_student),
):
    return serialize_student_profile(student)


@router.put("/{student_id}/profile")
@limiter.limit(settings.AI_RATE_LIMIT)
def update_student_profile(
    request: Request,
    payload: StudentProfileUpdateRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    update_data = payload.model_dump(exclude_unset=True, exclude={"replan"})
    plan_impacting_changes = [k for k in update_data.keys() if k in _PLAN_IMPACTING_FIELDS]

    for field, value in update_data.items():
        setattr(student, field, value)
    db.commit()
    db.refresh(student)

    replan_status = "not_requested"
    replanned_version: int | None = None
    if payload.replan:
        if not plan_impacting_changes:
            replan_status = "skipped_no_plan_impact"
        else:
            try:
                plan = LLMOrchestrator(db).generate_validated_plan(
                    student=student,
                    reason=f"Profile updated ({', '.join(sorted(plan_impacting_changes))})",
                )
                replan_status = "replanned"
                replanned_version = plan["version"]
            except Exception as exc:
                logger.warning("Profile replan skipped for %s: %s", student.student_id, exc)
                replan_status = "skipped_llm_unavailable"

    return {
        "profile": serialize_student_profile(student),
        "updated_fields": sorted(update_data.keys()),
        "replan_status": replan_status,
        "replanned_version": replanned_version,
    }
