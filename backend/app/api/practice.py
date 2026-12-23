from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_authorized_student, require_admin
from app.core.limiter import limiter
from app.models.db_models import Student, User
from app.models.schemas import (
    GeneratePracticeExercisesRequest,
    PracticeSubmitRequest,
    UpdatePracticeExerciseRequest,
)
from app.services.practice_service import PracticeService

router = APIRouter(prefix="/api", tags=["Practice"])
admin_router = APIRouter(prefix="/api/admin/practice", tags=["Admin - Practice"])


@router.get("/students/{student_id}/practice/history")
def get_practice_history(
    skill_id: str | None = Query(default=None),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return PracticeService(db).get_history(student=student, skill_id=skill_id)


@router.get("/students/{student_id}/practice")
def list_student_practice_exercises(
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    question_type: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return PracticeService(db).list_for_student(
        student=student,
        skill_id=skill_id,
        difficulty=difficulty,
        question_type=question_type,
        limit=limit,
        offset=offset,
    )


@router.get("/practice/{exercise_id}")
def get_practice_exercise(
    exercise_id: str,
    db: Session = Depends(get_db),
):
    return PracticeService(db).get_public_exercise(exercise_id=exercise_id)


@router.post("/students/{student_id}/practice/{exercise_id}/submit")
@limiter.limit(settings.AI_RATE_LIMIT)
def submit_practice_exercise(
    request: Request,
    exercise_id: str,
    payload: PracticeSubmitRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return PracticeService(db).submit_attempt(
        student=student,
        exercise_id=exercise_id,
        submitted_answer=payload.submitted_answer,
    )


# --- Admin Hybrid Practice Exercise Bank Management ---

@admin_router.post("/generate")
@limiter.limit(settings.AI_RATE_LIMIT)
def generate_practice_exercises(
    request: Request,
    payload: GeneratePracticeExercisesRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return PracticeService(db).generate_and_store_exercises(
        skill_id=payload.skill_id,
        difficulty=payload.difficulty,
        question_type=payload.question_type,
        count=payload.count,
        topic_hint=payload.topic_hint,
        activate_immediately=payload.activate_immediately,
    )


@admin_router.get("/exercises")
def list_admin_practice_exercises(
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    question_type: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return PracticeService(db).list_admin_exercises(
        skill_id=skill_id,
        difficulty=difficulty,
        question_type=question_type,
        is_active=is_active,
        limit=limit,
        offset=offset,
    )


@admin_router.patch("/exercises/{exercise_id}")
def update_admin_practice_exercise(
    exercise_id: str,
    payload: UpdatePracticeExerciseRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    return PracticeService(db).update_admin_exercise(exercise_id=exercise_id, updates=updates)
