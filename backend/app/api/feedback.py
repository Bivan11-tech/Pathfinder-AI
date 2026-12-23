from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.models.db_models import Student, StudentFeedback
from app.models.schemas import CreateFeedbackRequest

router = APIRouter(prefix="/api/students", tags=["Feedback"])

ALLOWED_FEEDBACK_TYPES = {
    "roadmap_recommendation",
    "learning_resource",
    "ai_buddy",
    "practice_question",
}


def _serialize_feedback(fb: StudentFeedback) -> dict:
    return {
        "feedback_id": fb.feedback_id,
        "student_id": fb.student_id,
        "feedback_type": fb.feedback_type,
        "reference_id": fb.reference_id,
        "rating": int(fb.rating),
        "comment": fb.comment,
        "created_at": fb.created_at.isoformat() if fb.created_at else None,
    }


@router.post("/{student_id}/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: CreateFeedbackRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    fb_type = payload.feedback_type.strip().lower()
    if fb_type not in ALLOWED_FEEDBACK_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid feedback_type '{payload.feedback_type}'. Allowed: {', '.join(sorted(ALLOWED_FEEDBACK_TYPES))}",
        )

    fb = StudentFeedback(
        student_id=student.student_id,
        feedback_type=fb_type,
        reference_id=payload.reference_id.strip(),
        rating=payload.rating,
        comment=payload.comment.strip() if payload.comment else None,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return _serialize_feedback(fb)


@router.get("/{student_id}/feedback")
def list_feedback(
    feedback_type: str | None = Query(default=None),
    reference_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    query = db.query(StudentFeedback).filter(StudentFeedback.student_id == student.student_id)
    if feedback_type:
        query = query.filter(StudentFeedback.feedback_type == feedback_type.strip().lower())
    if reference_id:
        query = query.filter(StudentFeedback.reference_id == reference_id.strip())

    total = query.count()
    rows = (
        query.order_by(StudentFeedback.created_at.desc(), StudentFeedback.feedback_id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return {
        "student_id": student.student_id,
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [_serialize_feedback(fb) for fb in rows],
    }
