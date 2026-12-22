from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_authorized_student, require_admin
from app.core.limiter import limiter
from app.models.db_models import Student, User
from app.models.schemas import (
    DiagnosticSubmitRequest,
    GenerateDiagnosticQuestionsRequest,
    UpdateDiagnosticQuestionRequest,
)
from app.services.diagnostic_service import DiagnosticService

router = APIRouter(prefix="/api/students", tags=["Diagnostics"])
admin_router = APIRouter(prefix="/api/admin/diagnostics", tags=["Admin - Diagnostics"])


@router.get("/{student_id}/diagnostic")
def get_diagnostic_quiz(
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=25),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return DiagnosticService(db).start_diagnostic(
        student=student,
        skill_id=skill_id,
        difficulty=difficulty,
        limit=limit,
    )


@router.post("/{student_id}/diagnostic/submit")
@limiter.limit(settings.AI_RATE_LIMIT)
def submit_diagnostic(
    request: Request,
    payload: DiagnosticSubmitRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return DiagnosticService(db).submit_diagnostic(
        student=student,
        attempt_id=payload.attempt_id,
        answers=[ans.model_dump() for ans in payload.answers],
    )


@router.get("/{student_id}/diagnostic/history")
def get_diagnostic_history(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    history = DiagnosticService(db).get_history(student=student)
    return {
        "student_id": student.student_id,
        "attempts": history,
    }


@router.get("/{student_id}/diagnostic/{attempt_id}")
def get_diagnostic_attempt_detail(
    attempt_id: str,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return DiagnosticService(db).get_attempt_detail(student=student, attempt_id=attempt_id)


# --- Admin Hybrid Question Bank Management ---

@admin_router.post("/generate")
@limiter.limit(settings.AI_RATE_LIMIT)
def generate_diagnostic_questions(
    request: Request,
    payload: GenerateDiagnosticQuestionsRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return DiagnosticService(db).generate_and_store_questions(
        skill_id=payload.skill_id,
        difficulty=payload.difficulty,
        count=payload.count,
        topic_hint=payload.topic_hint,
        activate_immediately=payload.activate_immediately,
    )


@admin_router.get("/questions")
def list_diagnostic_questions(
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return DiagnosticService(db).list_admin_questions(
        skill_id=skill_id,
        difficulty=difficulty,
        is_active=is_active,
        limit=limit,
        offset=offset,
    )


@admin_router.patch("/questions/{question_id}")
def update_diagnostic_question(
    question_id: str,
    payload: UpdateDiagnosticQuestionRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    return DiagnosticService(db).update_admin_question(question_id=question_id, updates=updates)
