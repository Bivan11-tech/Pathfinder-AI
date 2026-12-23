from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.models.db_models import Student
from app.services.mastery_service import MasteryService

router = APIRouter(prefix="/api/students", tags=["Mastery & Evidence"])


@router.get("/{student_id}/mastery")
def get_student_mastery(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return MasteryService(db).get_mastery_overview(student=student)


@router.get("/{student_id}/mastery/{skill_id}")
def get_student_skill_mastery(
    skill_id: str,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return MasteryService(db).get_skill_mastery(student=student, skill_id=skill_id)


@router.get("/{student_id}/evidence")
def list_student_evidence(
    skill_id: str | None = Query(default=None),
    source_type: str | None = Query(default=None),
    verified_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return MasteryService(db).list_evidence(
        student=student,
        skill_id=skill_id,
        source_type=source_type,
        verified_only=verified_only,
        limit=limit,
        offset=offset,
    )
