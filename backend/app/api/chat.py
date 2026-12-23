import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.core.limiter import limiter
from app.models.db_models import ChatMessage, Student
from app.models.schemas import ChatRequest
from app.services.llm_orchestrator import LLMOrchestrator

logger = logging.getLogger("pathfinder.chat")

router = APIRouter(prefix="/api/chat", tags=["AI Learning Buddy"])


@router.post("/{student_id}")
@limiter.limit(settings.AI_RATE_LIMIT)
def chat_with_buddy(
    request: Request,
    payload: ChatRequest,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    session_id = (payload.session_id or "").strip() or f"sess_{uuid.uuid4().hex[:12]}"

    orchestrator = LLMOrchestrator(db)
    try:
        reply = orchestrator.chat_turn(
            student=student,
            session_id=session_id,
            user_message=payload.message,
        )
    except Exception as exc:
        logger.warning("Chat LLM call failed for student=%s session=%s: %s", student.student_id, session_id, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI Learning Buddy is temporarily unavailable. Please try again later.",
        )

    history = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.student_id == student.student_id,
            ChatMessage.session_id == session_id,
        )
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
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in reversed(history)
        ],
    }


@router.get("/{student_id}/sessions")
def list_chat_sessions(
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    grouped = (
        db.query(
            ChatMessage.session_id,
            func.count(ChatMessage.id).label("message_count"),
            func.min(ChatMessage.created_at).label("first_message_at"),
            func.max(ChatMessage.created_at).label("last_message_at"),
            func.max(ChatMessage.id).label("last_msg_id"),
        )
        .filter(ChatMessage.student_id == student.student_id)
        .group_by(ChatMessage.session_id)
        .order_by(func.max(ChatMessage.id).desc())
        .all()
    )

    last_ids = [row.last_msg_id for row in grouped]
    previews: dict[int, str] = {}
    if last_ids:
        for msg in db.query(ChatMessage).filter(ChatMessage.id.in_(last_ids)).all():
            previews[msg.id] = (msg.content or "")[:120]

    return {
        "student_id": student.student_id,
        "total": len(grouped),
        "sessions": [
            {
                "session_id": row.session_id,
                "message_count": int(row.message_count),
                "first_message_at": row.first_message_at.isoformat() if row.first_message_at else None,
                "last_message_at": row.last_message_at.isoformat() if row.last_message_at else None,
                "last_message_preview": previews.get(row.last_msg_id, ""),
            }
            for row in grouped
        ],
    }


@router.get("/{student_id}/sessions/{session_id}")
def get_chat_session(
    session_id: str,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    messages = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.student_id == student.student_id,
            ChatMessage.session_id == session_id,
        )
        .order_by(ChatMessage.id.asc())
        .all()
    )
    if not messages:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Chat session '{session_id}' not found for this student.",
        )

    return {
        "student_id": student.student_id,
        "session_id": session_id,
        "message_count": len(messages),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in messages
        ],
    }


@router.delete("/{student_id}/sessions/{session_id}")
def delete_chat_session(
    session_id: str,
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    deleted = (
        db.query(ChatMessage)
        .filter(
            ChatMessage.student_id == student.student_id,
            ChatMessage.session_id == session_id,
        )
        .delete(synchronize_session=False)
    )
    if deleted == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Chat session '{session_id}' not found for this student.",
        )
    db.commit()
    return {
        "status": "deleted",
        "student_id": student.student_id,
        "session_id": session_id,
        "deleted_messages": deleted,
    }
