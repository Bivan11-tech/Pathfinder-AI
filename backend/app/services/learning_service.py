from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.db_models import LearningActivity, LearningResource, Student

ALLOWED_ACTIVITY_TYPES = {
    "resource_opened",
    "learning_started",
    "learning_completed",
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_activity(activity: LearningActivity) -> dict[str, Any]:
    return {
        "activity_id": activity.activity_id,
        "student_id": activity.student_id,
        "resource_id": activity.resource_id,
        "activity_type": activity.activity_type,
        "duration_minutes": float(activity.duration_minutes or 0.0),
        "completed": bool(activity.completed),
        "completion_percentage": float(activity.completion_percentage or 0.0),
        "created_at": activity.created_at.isoformat() if activity.created_at else None,
        "updated_at": activity.updated_at.isoformat() if activity.updated_at else None,
    }


class LearningService:
    def __init__(self, db: Session):
        self.db = db

    def create_activity(
        self,
        student: Student,
        resource_id: str,
        activity_type: str,
        duration_minutes: float = 0.0,
        completed: bool = False,
        completion_percentage: float = 0.0,
    ) -> dict[str, Any]:
        norm_type = activity_type.strip().lower()
        if norm_type not in ALLOWED_ACTIVITY_TYPES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid activity_type '{activity_type}'. Allowed: {', '.join(sorted(ALLOWED_ACTIVITY_TYPES))}",
            )

        resource = (
            self.db.query(LearningResource)
            .filter(LearningResource.resource_id == resource_id)
            .first()
        )
        if not resource:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Learning resource '{resource_id}' not found.",
            )

        if norm_type == "learning_completed" or completed:
            completed = True
            completion_percentage = 100.0

        now = _utc_now()
        activity = LearningActivity(
            student_id=student.student_id,
            resource_id=resource.resource_id,
            activity_type=norm_type,
            duration_minutes=round(float(duration_minutes), 2),
            completed=bool(completed),
            completion_percentage=round(float(completion_percentage), 2),
            created_at=now,
            updated_at=now,
        )
        self.db.add(activity)
        self.db.commit()
        self.db.refresh(activity)
        return _serialize_activity(activity)

    def list_activities(
        self,
        student: Student,
        resource_id: str | None = None,
        activity_type: str | None = None,
        completed: bool | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(LearningActivity).filter(
            LearningActivity.student_id == student.student_id
        )
        if resource_id:
            query = query.filter(LearningActivity.resource_id == resource_id.strip())
        if activity_type:
            query = query.filter(LearningActivity.activity_type == activity_type.strip().lower())
        if completed is not None:
            query = query.filter(LearningActivity.completed.is_(completed))

        total = query.count()
        rows = (
            query.order_by(LearningActivity.created_at.desc(), LearningActivity.activity_id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return {
            "student_id": student.student_id,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [_serialize_activity(a) for a in rows],
        }

    def update_activity(
        self,
        student: Student,
        activity_id: int,
        updates: dict[str, Any],
    ) -> dict[str, Any]:
        activity = (
            self.db.query(LearningActivity)
            .filter(
                LearningActivity.activity_id == activity_id,
                LearningActivity.student_id == student.student_id,
            )
            .first()
        )
        if not activity:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Learning activity '{activity_id}' not found for this student.",
            )

        if "activity_type" in updates and updates["activity_type"] is not None:
            norm_type = updates["activity_type"].strip().lower()
            if norm_type not in ALLOWED_ACTIVITY_TYPES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid activity_type '{updates['activity_type']}'. Allowed: {', '.join(sorted(ALLOWED_ACTIVITY_TYPES))}",
                )
            activity.activity_type = norm_type
            if norm_type == "learning_completed":
                activity.completed = True
                activity.completion_percentage = 100.0

        if "duration_minutes" in updates and updates["duration_minutes"] is not None:
            activity.duration_minutes = round(float(updates["duration_minutes"]), 2)

        if "completion_percentage" in updates and updates["completion_percentage"] is not None:
            activity.completion_percentage = round(float(updates["completion_percentage"]), 2)

        if "completed" in updates and updates["completed"] is not None:
            activity.completed = bool(updates["completed"])
            if activity.completed:
                activity.completion_percentage = 100.0
                activity.activity_type = "learning_completed"

        activity.updated_at = _utc_now()
        self.db.commit()
        self.db.refresh(activity)
        return _serialize_activity(activity)

    def get_progress(self, student: Student) -> dict[str, Any]:
        rows = (
            self.db.query(LearningActivity, LearningResource)
            .join(LearningResource, LearningActivity.resource_id == LearningResource.resource_id)
            .filter(LearningActivity.student_id == student.student_id)
            .all()
        )

        total_minutes = 0.0
        by_resource: dict[str, dict[str, Any]] = {}
        by_skill: dict[str, dict[str, Any]] = defaultdict(
            lambda: {
                "skill_id": "",
                "activity_count": 0,
                "total_minutes": 0.0,
                "completed_resources": set(),
                "touched_resources": set(),
            }
        )

        for act, res in rows:
            mins = float(act.duration_minutes or 0.0)
            total_minutes += mins

            r_entry = by_resource.setdefault(
                res.resource_id,
                {
                    "resource_id": res.resource_id,
                    "title": res.title,
                    "skill_id": res.skill_id,
                    "total_minutes": 0.0,
                    "max_completion_percentage": 0.0,
                    "completed": False,
                    "activity_count": 0,
                },
            )
            r_entry["total_minutes"] = round(r_entry["total_minutes"] + mins, 2)
            r_entry["max_completion_percentage"] = max(
                r_entry["max_completion_percentage"],
                float(act.completion_percentage or 0.0),
            )
            r_entry["completed"] = r_entry["completed"] or bool(act.completed)
            r_entry["activity_count"] += 1

            s_entry = by_skill[res.skill_id]
            s_entry["skill_id"] = res.skill_id
            s_entry["activity_count"] += 1
            s_entry["total_minutes"] = round(s_entry["total_minutes"] + mins, 2)
            s_entry["touched_resources"].add(res.resource_id)
            if act.completed:
                s_entry["completed_resources"].add(res.resource_id)

        skill_breakdown = [
            {
                "skill_id": vals["skill_id"],
                "activity_count": vals["activity_count"],
                "total_minutes": vals["total_minutes"],
                "touched_resources_count": len(vals["touched_resources"]),
                "completed_resources_count": len(vals["completed_resources"]),
            }
            for vals in by_skill.values()
        ]
        completed_resources_count = sum(1 for r in by_resource.values() if r["completed"])

        return {
            "student_id": student.student_id,
            "activity_count": len(rows),
            "distinct_resources_count": len(by_resource),
            "completed_resources_count": completed_resources_count,
            "total_logged_minutes": round(total_minutes, 2),
            "total_logged_hours": round(total_minutes / 60.0, 2),
            "by_skill": skill_breakdown,
            "by_resource": list(by_resource.values()),
            "note": "Activity tracking reflects study effort only and does not represent verified skill mastery.",
        }
