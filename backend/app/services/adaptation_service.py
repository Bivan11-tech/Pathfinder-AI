from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.db_models import LearningPlan, Student, StudentSkillEvidence
from app.services.llm_orchestrator import LLMOrchestrator
from app.services.mastery_service import MasteryService, SOURCE_RELIABILITY_DEFAULTS


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _flatten_plan_items(payload: dict[str, Any] | None) -> dict[tuple[str, str, str], dict[str, Any]]:
    items: dict[tuple[str, str, str], dict[str, Any]] = {}
    if not payload:
        return items
    for sem in payload.get("semesters") or []:
        sem_label = str(sem.get("semester_label") or "")
        for it in sem.get("items") or []:
            key = (sem_label, str(it.get("item_type") or ""), str(it.get("code_or_id") or ""))
            items[key] = {
                "semester_label": sem_label,
                **it,
            }
    return items


def compute_plan_diff(
    payload_a: dict[str, Any] | None,
    payload_b: dict[str, Any] | None,
) -> dict[str, list[dict[str, Any]]]:
    """Compare two plan payloads into structured added, removed, and modified lists."""
    map_a = _flatten_plan_items(payload_a)
    map_b = _flatten_plan_items(payload_b)

    added = [map_b[k] for k in sorted(map_b.keys()) if k not in map_a]
    removed = [map_a[k] for k in sorted(map_a.keys()) if k not in map_b]
    modified: list[dict[str, Any]] = []

    compare_fields = (
        "title",
        "credits",
        "hours_per_week",
        "skill_addressed",
        "rationale",
        "expected_outcome",
        "completion_criteria",
        "mastery_criteria",
    )
    for k in sorted(set(map_a.keys()) & set(map_b.keys())):
        item_a = map_a[k]
        item_b = map_b[k]
        changed: dict[str, dict[str, Any]] = {}
        for field in compare_fields:
            if item_a.get(field) != item_b.get(field):
                changed[field] = {"from": item_a.get(field), "to": item_b.get(field)}
        if changed:
            modified.append(
                {
                    "semester_label": k[0],
                    "item_type": k[1],
                    "code_or_id": k[2],
                    "changes": changed,
                }
            )

    return {
        "added": added,
        "removed": removed,
        "modified": modified,
    }


def _serialize_plan_summary(plan: LearningPlan) -> dict[str, Any]:
    return {
        "plan_id": plan.plan_id,
        "version": plan.version,
        "status": plan.status,
        "is_active": bool(plan.is_active),
        "parent_version": plan.parent_version,
        "created_reason": plan.created_reason,
        "adaptation_metadata": plan.adaptation_metadata,
        "accepted_at": plan.accepted_at.isoformat() if plan.accepted_at else None,
        "created_at": plan.created_at.isoformat() if plan.created_at else None,
        "updated_at": plan.updated_at.isoformat() if plan.updated_at else None,
    }


class AdaptationService:
    def __init__(self, db: Session):
        self.db = db

    def get_plan_history(self, student: Student) -> dict[str, Any]:
        plans = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id)
            .order_by(LearningPlan.version.desc())
            .all()
        )
        return {
            "student_id": student.student_id,
            "total": len(plans),
            "versions": [_serialize_plan_summary(p) for p in plans],
        }

    def compare_versions(
        self,
        student: Student,
        version_a: int,
        version_b: int,
    ) -> dict[str, Any]:
        plan_a = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.version == version_a,
            )
            .first()
        )
        plan_b = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.version == version_b,
            )
            .first()
        )
        if not plan_a or not plan_b:
            missing = []
            if not plan_a:
                missing.append(str(version_a))
            if not plan_b:
                missing.append(str(version_b))
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Plan version(s) not found: {', '.join(missing)}",
            )

        diff = compute_plan_diff(plan_a.plan_payload, plan_b.plan_payload)
        goal_changed = (plan_a.plan_payload or {}).get("goal_summary") != (plan_b.plan_payload or {}).get(
            "goal_summary"
        )
        return {
            "student_id": student.student_id,
            "version_a": _serialize_plan_summary(plan_a),
            "version_b": _serialize_plan_summary(plan_b),
            "goal_summary_changed": goal_changed,
            "changes": diff,
            "summary": (
                f"{len(diff['added'])} added, {len(diff['removed'])} removed, "
                f"{len(diff['modified'])} modified item(s)."
            ),
        }

    def accept_plan(self, student: Student, version: int) -> dict[str, Any]:
        target = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.version == version,
            )
            .first()
        )
        if not target:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Plan version {version} not found for this student.",
            )
        if target.status == "rejected":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Plan version {version} was rejected and cannot be activated.",
            )
        if target.is_active and target.status == "active":
            return {
                "student_id": student.student_id,
                "status": "already_active",
                "plan": _serialize_plan_summary(target),
            }

        now = _utc_now()
        try:
            self.db.query(LearningPlan).filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.is_active.is_(True),
            ).update({"is_active": False, "status": "superseded", "updated_at": now})

            target.is_active = True
            target.status = "active"
            target.accepted_at = now
            target.updated_at = now
            self.db.commit()
            self.db.refresh(target)
        except Exception:
            self.db.rollback()
            raise

        return {
            "student_id": student.student_id,
            "status": "accepted",
            "plan": _serialize_plan_summary(target),
        }

    def reject_plan(
        self,
        student: Student,
        version: int,
        reason: str | None = None,
    ) -> dict[str, Any]:
        target = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.version == version,
            )
            .first()
        )
        if not target:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Plan version {version} not found for this student.",
            )
        if target.is_active and target.status == "active":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot reject the currently active plan. Accept another version first.",
            )

        now = _utc_now()
        target.status = "rejected"
        target.is_active = False
        target.updated_at = now
        meta = dict(target.adaptation_metadata or {})
        if reason:
            meta["rejection_reason"] = reason.strip()
        target.adaptation_metadata = meta or None
        self.db.commit()
        self.db.refresh(target)

        return {
            "student_id": student.student_id,
            "status": "rejected",
            "plan": _serialize_plan_summary(target),
        }

    def adapt_from_signal(
        self,
        student: Student,
        skill_id: str,
        score: float,
        signal_type: str = "quiz_score",
        new_goal: str | None = None,
        notes: str = "",
        auto_accept: bool = False,
    ) -> dict[str, Any]:
        previous_goal = student.target_goal
        goal_changed = bool(new_goal and new_goal != previous_goal)
        if goal_changed:
            student.target_goal = new_goal

        current_active = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.is_active.is_(True),
            )
            .order_by(LearningPlan.version.desc())
            .first()
        )

        # Calibrate reliability so activity signals do not create fake mastery
        non_mastery_signals = {"resource_completion", "time_spent", "repeated_errors"}
        clamped_score = max(0.0, min(100.0, float(score)))
        evidence_records: list[dict[str, Any]] = []

        if signal_type not in non_mastery_signals:
            weight = SOURCE_RELIABILITY_DEFAULTS.get(signal_type, 0.9)
            ev = StudentSkillEvidence(
                student_id=student.student_id,
                skill_id=skill_id,
                proficiency_score=clamped_score,
                source_type=signal_type,
                reliability_weight=weight,
            )
            self.db.add(ev)
            self.db.flush()
            MasteryService(self.db).record_snapshot(student=student, skill_id=skill_id, commit=False)
            evidence_records.append(
                {
                    "evidence_id": ev.evidence_id,
                    "skill_id": skill_id,
                    "proficiency_score": clamped_score,
                    "source_type": signal_type,
                    "reliability_weight": weight,
                }
            )
        self.db.commit()

        reason = f"Adapted after {signal_type} ({clamped_score}%) on {skill_id}" + (f": {notes}" if notes else "")
        if goal_changed:
            reason = f"Adapted for goal change ({previous_goal} -> {new_goal}) and {signal_type} on {skill_id}"

        extra_parts = [
            f"Signal received: skill={skill_id}, score={clamped_score}, type={signal_type}, notes={notes}."
        ]
        if goal_changed:
            extra_parts.append(f"Goal changed from '{previous_goal}' to '{new_goal}'. Re-prioritize roadmap accordingly.")
        if signal_type == "repeated_errors" or clamped_score < 50:
            extra_parts.append("Add targeted practice/open resources for weak areas and explain trade-offs.")
        elif clamped_score >= 85 and signal_type not in non_mastery_signals:
            extra_parts.append("Skip redundant introductory items for this skill and advance milestones.")

        orchestrator = LLMOrchestrator(self.db)
        should_activate = (current_active is None) or auto_accept
        generated = orchestrator.generate_validated_plan(
            student=student,
            reason=reason,
            extra_instruction=" ".join(extra_parts),
            activate=should_activate,
            parent_version=current_active.version if current_active else None,
        )

        # Compute diff against previous active plan and persist structured adaptation_metadata
        diff = compute_plan_diff(
            current_active.plan_payload if current_active else None,
            generated["payload"],
        )
        summary = (
            f"Proposed adaptation v{generated['version']}: "
            f"{len(diff['added'])} added, {len(diff['removed'])} removed, {len(diff['modified'])} modified item(s)."
            if not should_activate
            else f"Activated adaptation v{generated['version']}: "
            f"{len(diff['added'])} added, {len(diff['removed'])} removed, {len(diff['modified'])} modified item(s)."
        )
        reasoning_bits = [f"Triggered by '{signal_type}' on skill '{skill_id}' (score={clamped_score})."]
        if goal_changed:
            reasoning_bits.append(f"Target goal updated from '{previous_goal}' to '{new_goal}'.")
        if clamped_score >= 85 and signal_type not in non_mastery_signals:
            reasoning_bits.append("High verified performance indicates readiness to skip introductory items.")
        elif clamped_score < 50 or signal_type == "repeated_errors":
            reasoning_bits.append("Low score or repeated errors signal need for additional foundational practice.")
        if notes:
            reasoning_bits.append(f"Notes: {notes}")

        metadata = {
            "trigger": {
                "signal_type": signal_type,
                "skill_id": skill_id,
                "score": clamped_score,
                "goal_changed": goal_changed,
                "previous_goal": previous_goal if goal_changed else None,
                "new_goal": new_goal if goal_changed else None,
                "notes": notes or None,
            },
            "summary": summary,
            "changes": diff,
            "reasoning": " ".join(reasoning_bits),
            "evidence": evidence_records,
        }

        plan_row = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.plan_id == generated["plan_id"])
            .first()
        )
        if plan_row:
            plan_row.adaptation_metadata = metadata
            self.db.commit()
            self.db.refresh(plan_row)

        return {
            **generated,
            "adaptation_metadata": metadata,
        }
