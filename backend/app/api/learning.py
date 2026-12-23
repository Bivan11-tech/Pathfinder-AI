from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.models.db_models import Student
from app.models.schemas import (
    CreateLearningActivityRequest,
    UpdateLearningActivityRequest,
)
from app.services.learning_service import LearningService

router = APIRouter(prefix="/api/students", tags=["Learning Activities"])


@router.post("/{student_id}/activities", status_code=status.HTTP_201_CREATED)
def create_learning_activity(
    payload: CreateLearningActivityRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return LearningService(db).create_activity(
        student=student,
        resource_id=payload.resource_id,
        activity_type=payload.activity_type,
        duration_minutes=payload.duration_minutes,
        completed=payload.completed,
        completion_percentage=payload.completion_percentage,
    )


@router.get("/{student_id}/activities")
def list_learning_activities(
    resource_id: str | None = Query(default=None),
    activity_type: str | None = Query(default=None),
    completed: bool | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return LearningService(db).list_activities(
        student=student,
        resource_id=resource_id,
        activity_type=activity_type,
        completed=completed,
        limit=limit,
        offset=offset,
    )


@router.put("/{student_id}/activities/{activity_id}")
def update_learning_activity(
    activity_id: int,
    payload: UpdateLearningActivityRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    return LearningService(db).update_activity(
        student=student,
        activity_id=activity_id,
        updates=updates,
    )


@router.get("/{student_id}/progress")
def get_learning_progress(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return LearningService(db).get_progress(student=student)
