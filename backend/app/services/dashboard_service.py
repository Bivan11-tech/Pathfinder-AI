from typing import Any
from sqlalchemy.orm import Session

from app.models.db_models import (
    DiagnosticAttempt,
    LearningActivity,
    LearningPlan,
    PracticeAttempt,
    Skill,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine

_SKILL_ALIASES = {
    "dbms": "databases",
    "linear_algebra": "linear_alg",
}


def serialize_student_profile(student: Student) -> dict[str, Any]:
    return {
        "student_id": student.student_id,
        "name": student.name,
        "branch": student.branch,
        "current_year": student.current_year,
        "current_semester": student.current_semester,
        "cgpa": student.cgpa,
        "completed_courses": student.completed_courses or [],
        "target_goal": student.target_goal,
        "declared_interests": student.declared_interests or [],
        "weekly_hours_available": student.weekly_hours_available,
        "constraints": student.constraints or {},
        "preferences": student.preferences or {},
    }


class DashboardService:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)

    def build_dashboard(self, student: Student) -> dict[str, Any]:
        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)

        active_plan_row = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.is_active.is_(True),
            )
            .order_by(LearningPlan.version.desc())
            .first()
        )
        active_plan = None
        if active_plan_row:
            active_plan = {
                "plan_id": active_plan_row.plan_id,
                "version": active_plan_row.version,
                "status": active_plan_row.status,
                "is_active": active_plan_row.is_active,
                "created_reason": active_plan_row.created_reason,
                "parent_version": active_plan_row.parent_version,
                "created_at": active_plan_row.created_at.isoformat() if active_plan_row.created_at else None,
                "accepted_at": active_plan_row.accepted_at.isoformat() if active_plan_row.accepted_at else None,
                "plan_payload": active_plan_row.plan_payload,
            }

        # Actual learning activities only (never fabricated)
        activities = (
            self.db.query(LearningActivity)
            .filter(LearningActivity.student_id == student.student_id)
            .order_by(LearningActivity.created_at.desc())
            .limit(10)
            .all()
        )
        recent_activities = [
            {
                "activity_id": a.activity_id,
                "resource_id": a.resource_id,
                "activity_type": a.activity_type,
                "duration_minutes": float(a.duration_minutes or 0.0),
                "completed": bool(a.completed),
                "completion_percentage": float(a.completion_percentage or 0.0),
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in activities
        ]

        all_activities = (
            self.db.query(LearningActivity)
            .filter(LearningActivity.student_id == student.student_id)
            .all()
        )
        total_logged_minutes = round(sum(float(a.duration_minutes or 0.0) for a in all_activities), 2)
        completed_activities_count = sum(1 for a in all_activities if a.completed)

        # Actual adaptations from versioned learning plans
        adaptation_rows = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id)
            .order_by(LearningPlan.version.desc())
            .all()
        )
        recent_adaptations = [
            {
                "version": p.version,
                "status": p.status,
                "is_active": p.is_active,
                "parent_version": p.parent_version,
                "created_reason": p.created_reason,
                "adaptation_metadata": p.adaptation_metadata,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in adaptation_rows
            if p.version > 1 or p.adaptation_metadata is not None
        ][:5]

        # Actual evidence and assessment counts
        total_evidence_count = (
            self.db.query(StudentSkillEvidence)
            .filter(StudentSkillEvidence.student_id == student.student_id)
            .count()
        )
        submitted_diagnostics_count = (
            self.db.query(DiagnosticAttempt)
            .filter(
                DiagnosticAttempt.student_id == student.student_id,
                DiagnosticAttempt.status == "submitted",
            )
            .count()
        )
        practice_attempts_count = (
            self.db.query(PracticeAttempt)
            .filter(PracticeAttempt.student_id == student.student_id)
            .count()
        )

        # Distinguish verified vs self-declared skills
        verified_skills = sum(1 for entry in proficiencies.values() if entry["max_reliability"] >= 0.6)
        self_declared_only_skills = len(proficiencies) - verified_skills
        average_proficiency = (
            round(sum(entry["score"] for entry in proficiencies.values()) / len(proficiencies), 2)
            if proficiencies
            else None
        )

        completed_courses_raw = student.completed_courses or []
        mastery_summary = {
            "tracked_skills_count": len(proficiencies),
            "verified_skills_count": verified_skills,
            "self_declared_only_skills_count": self_declared_only_skills,
            "average_proficiency_score": average_proficiency,
            "total_evidence_count": total_evidence_count,
            "submitted_diagnostics_count": submitted_diagnostics_count,
            "practice_attempts_count": practice_attempts_count,
            "completed_courses_count": len(completed_courses_raw),
            "activity_count": len(all_activities),
            "completed_activities_count": completed_activities_count,
            "total_logged_minutes": total_logged_minutes,
        }

        recommended_next_actions = self._build_next_actions(
            student=student,
            submitted_diagnostics_count=submitted_diagnostics_count,
            active_plan_exists=active_plan is not None,
            gaps=gaps,
            activity_count=len(all_activities),
        )

        return {
            "student": serialize_student_profile(student),
            "active_plan": active_plan,
            "skill_proficiencies": proficiencies,
            "skill_gaps": gaps,
            "mastery_summary": mastery_summary,
            "recent_activities": recent_activities,
            "recent_adaptations": recent_adaptations,
            "recommended_next_actions": recommended_next_actions,
        }

    def _build_next_actions(
        self,
        student: Student,
        submitted_diagnostics_count: int,
        active_plan_exists: bool,
        gaps: list[dict[str, Any]],
        activity_count: int,
    ) -> list[dict[str, Any]]:
        actions: list[dict[str, Any]] = []
        if submitted_diagnostics_count == 0:
            actions.append(
                {
                    "action_type": "take_diagnostic",
                    "title": "Take your diagnostic assessment",
                    "reason": "No submitted diagnostic attempts exist yet; verified evidence unlocks accurate roadmap planning.",
                    "endpoint": f"/api/students/{student.student_id}/diagnostic",
                }
            )
        if not active_plan_exists:
            actions.append(
                {
                    "action_type": "generate_plan",
                    "title": "Generate your personalised roadmap",
                    "reason": "No active learning plan exists yet for your current goal.",
                    "endpoint": f"/api/students/{student.student_id}/plan/generate",
                }
            )
        if gaps:
            top_gap = gaps[0]
            canonical_skill_id = _SKILL_ALIASES.get(top_gap["skill_id"], top_gap["skill_id"])
            skill_row = self.db.query(Skill).filter(Skill.skill_id == canonical_skill_id).first()
            skill_label = skill_row.name if skill_row else top_gap["skill_id"]
            actions.append(
                {
                    "action_type": "close_skill_gap",
                    "title": f"Focus on {skill_label}",
                    "reason": (
                        f"Current score {top_gap['current_score']} is {top_gap['gap']} points below "
                        f"target {top_gap['target_score']} for goal '{student.target_goal}'."
                    ),
                    "skill_id": canonical_skill_id,
                    "endpoint": f"/api/students/{student.student_id}/recommended-resources?skill_id={canonical_skill_id}",
                }
            )
        if activity_count == 0:
            actions.append(
                {
                    "action_type": "start_learning",
                    "title": "Start your first learning activity",
                    "reason": "No learning activities have been logged yet.",
                    "endpoint": f"/api/students/{student.student_id}/recommended-resources",
                }
            )
        return actions
