from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.models.db_models import Student
from app.services.resource_service import ResourceService

router = APIRouter(prefix="/api", tags=["Learning Resources"])


@router.get("/resources")
def list_resources(
    q: str | None = Query(default=None),
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    source_type: str | None = Query(default=None),
    sort_by: str = Query(default="resource_id"),
    sort_order: str = Query(default="asc", pattern="^(asc|desc)$"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    return ResourceService(db).list_resources(
        q=q,
        skill_id=skill_id,
        difficulty=difficulty,
        source_type=source_type,
        sort_by=sort_by,
        sort_order=sort_order,
        limit=limit,
        offset=offset,
    )


@router.get("/resources/{resource_id}")
def get_resource(resource_id: str, db: Session = Depends(get_db)):
    return ResourceService(db).get_resource(resource_id)


@router.get("/students/{student_id}/recommended-resources")
def get_recommended_resources(
    skill_id: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    preferred_format: str | None = Query(default=None, alias="format"),
    limit: int = Query(default=10, ge=1, le=30),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return ResourceService(db).recommend_for_student(
        student=student,
        skill_id=skill_id,
        difficulty=difficulty,
        preferred_format=preferred_format,
        limit=limit,
    )
