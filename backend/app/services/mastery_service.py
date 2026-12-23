from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.db_models import (
    CourseSkillMap,
    DiagnosticQuestion,
    DiagnosticResponse,
    DiagnosticAttempt,
    PracticeAttempt,
    PracticeExercise,
    Skill,
    SkillMasterySnapshot,
    Student,
    StudentSkillEvidence,
)

SOURCE_RELIABILITY_DEFAULTS: dict[str, float] = {
    "diagnostic_quiz": 1.0,
    "project_checkpoint": 1.0,
    "assessment_score": 1.0,
    "quiz_score": 0.9,
    "course_grade": 0.85,
    "practice_exercise": 0.7,
    "self_declared": 0.3,
    "course_completion": 0.0,
}

VERIFIED_RELIABILITY_THRESHOLD = 0.6
CONFIDENCE_FULL_WEIGHT_TARGET = 2.5

_SKILL_ALIASES = {
    "dbms": "databases",
    "linear_algebra": "linear_alg",
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_skill_id(skill_id: str) -> str:
    return _SKILL_ALIASES.get(skill_id.strip(), skill_id.strip())


def _extract_completed_codes(student: Student) -> set[str]:
    raw = student.completed_courses or []
    return {
        item["code"] if isinstance(item, dict) and "code" in item else str(item)
        for item in raw
    }


def _effective_weight(ev: StudentSkillEvidence) -> float:
    if ev.source_type == "course_completion":
        return 0.0
    if ev.reliability_weight is not None:
        return max(0.0, float(ev.reliability_weight))
    return SOURCE_RELIABILITY_DEFAULTS.get(ev.source_type, 0.5)


def compute_confidence(max_reliability: float, total_effective_weight: float) -> float:
    if total_effective_weight <= 0.0 or max_reliability <= 0.0:
        return 0.0
    volume_factor = min(1.0, total_effective_weight / CONFIDENCE_FULL_WEIGHT_TARGET)
    return round(min(1.0, 0.55 * max_reliability + 0.45 * volume_factor), 3)


def classify_mastery_level(
    proficiency_score: float | None,
    confidence: float,
    has_verified_evidence: bool,
) -> str:
    if proficiency_score is None:
        return "unassessed"
    if proficiency_score >= 80.0:
        return "mastered" if (has_verified_evidence and confidence >= 0.6) else "proficient"
    if proficiency_score >= 65.0:
        return "proficient"
    if proficiency_score >= 40.0:
        return "developing"
    return "novice"


def _recommended_action(
    student_id: str,
    skill_id: str,
    mastery_level: str,
    has_verified_evidence: bool,
    covered_by_completed_courses: list[str],
) -> dict[str, Any]:
    if mastery_level == "unassessed":
        reason = (
            f"Completed course(s) {', '.join(covered_by_completed_courses)} cover this skill, "
            "but course completion alone does not verify mastery."
            if covered_by_completed_courses
            else "No assessment evidence recorded yet for this skill."
        )
        return {
            "action_type": "take_diagnostic",
            "title": f"Verify '{skill_id}' with a diagnostic check",
            "reason": reason,
            "endpoint": f"/api/students/{student_id}/diagnostic?skill_id={skill_id}",
        }
    if not has_verified_evidence:
        return {
            "action_type": "verify_skill",
            "title": f"Verify self-declared proficiency in '{skill_id}'",
            "reason": "Current score comes only from unverified/self-declared input.",
            "endpoint": f"/api/students/{student_id}/diagnostic?skill_id={skill_id}",
        }
    if mastery_level in {"novice", "developing"}:
        return {
            "action_type": "study_and_practice",
            "title": f"Build fundamentals in '{skill_id}'",
            "reason": f"Current mastery level is '{mastery_level}'; focus on targeted resources and practice.",
            "endpoint": f"/api/students/{student_id}/recommended-resources?skill_id={skill_id}",
        }
    if mastery_level == "proficient":
        return {
            "action_type": "advance_practice",
            "title": f"Solidify mastery in '{skill_id}'",
            "reason": "You are proficient; complete higher-difficulty practice or assessments to demonstrate mastery.",
            "endpoint": f"/api/students/{student_id}/practice?skill_id={skill_id}",
        }
    return {
        "action_type": "maintain_and_progress",
        "title": f"Maintain '{skill_id}' and move to next gap",
        "reason": "Verified mastery demonstrated for this skill.",
        "endpoint": f"/api/students/{student_id}/dashboard",
    }


class MasteryService:
    def __init__(self, db: Session):
        self.db = db

    def _completed_course_skill_map(self, student: Student) -> dict[str, list[str]]:
        completed = _extract_completed_codes(student)
        if not completed:
            return {}
        rows = (
            self.db.query(CourseSkillMap)
            .filter(CourseSkillMap.course_code.in_(completed))
            .all()
        )
        mapping: dict[str, list[str]] = defaultdict(list)
        for row in rows:
            mapping[row.skill_id].append(row.course_code)
        return mapping

    def _recent_results_for_skill(self, student_id: str, skill_id: str, limit: int = 5) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []

        diag_rows = (
            self.db.query(DiagnosticResponse, DiagnosticQuestion, DiagnosticAttempt)
            .join(DiagnosticQuestion, DiagnosticResponse.question_id == DiagnosticQuestion.question_id)
            .join(DiagnosticAttempt, DiagnosticResponse.attempt_id == DiagnosticAttempt.attempt_id)
            .filter(
                DiagnosticAttempt.student_id == student_id,
                DiagnosticAttempt.status == "submitted",
                DiagnosticQuestion.skill_id == skill_id,
            )
            .order_by(DiagnosticAttempt.submitted_at.desc())
            .limit(limit)
            .all()
        )
        for resp, q, att in diag_rows:
            pct = round((float(resp.score) / float(q.marks)) * 100.0, 2) if float(q.marks) > 0 else 0.0
            results.append(
                {
                    "source": "diagnostic_quiz",
                    "reference_id": att.attempt_id,
                    "question_id": q.question_id,
                    "score_percentage": pct,
                    "is_correct": bool(resp.is_correct),
                    "timestamp": att.submitted_at.isoformat() if att.submitted_at else None,
                }
            )

        prac_rows = (
            self.db.query(PracticeAttempt, PracticeExercise)
            .join(PracticeExercise, PracticeAttempt.exercise_id == PracticeExercise.exercise_id)
            .filter(
                PracticeAttempt.student_id == student_id,
                PracticeExercise.skill_id == skill_id,
            )
            .order_by(PracticeAttempt.created_at.desc())
            .limit(limit)
            .all()
        )
        for att, ex in prac_rows:
            pct = round((float(att.score) / float(ex.max_score)) * 100.0, 2) if float(ex.max_score) > 0 else 0.0
            results.append(
                {
                    "source": "practice_exercise",
                    "reference_id": str(att.attempt_id),
                    "exercise_id": ex.exercise_id,
                    "score_percentage": pct,
                    "is_correct": float(att.score) >= float(ex.max_score),
                    "timestamp": att.created_at.isoformat() if att.created_at else None,
                }
            )

        results.sort(key=lambda r: r["timestamp"] or "", reverse=True)
        return results[:limit]

    def _compute_skill_entry(
        self,
        student: Student,
        skill_id: str,
        evidences: list[StudentSkillEvidence],
        skill_obj: Skill | None,
        covered_courses: list[str],
        include_recent_results: bool = True,
    ) -> dict[str, Any]:
        weighted_sum = 0.0
        total_weight = 0.0
        max_reliability = 0.0
        verified_count = 0
        self_declared_count = 0
        source_breakdown: dict[str, dict[str, Any]] = {}

        for ev in evidences:
            w = _effective_weight(ev)
            score = float(ev.proficiency_score)
            weighted_sum += score * w
            total_weight += w
            if w > max_reliability:
                max_reliability = w
            if w >= VERIFIED_RELIABILITY_THRESHOLD:
                verified_count += 1
            if ev.source_type == "self_declared" or (0.0 < w < VERIFIED_RELIABILITY_THRESHOLD):
                self_declared_count += 1

            sb = source_breakdown.setdefault(
                ev.source_type,
                {"count": 0, "total_weight": 0.0, "weighted_score_sum": 0.0},
            )
            sb["count"] += 1
            sb["total_weight"] = round(sb["total_weight"] + w, 3)
            sb["weighted_score_sum"] += score * w

        formatted_sources: dict[str, dict[str, Any]] = {}
        for src, vals in source_breakdown.items():
            avg_score = (
                round(vals["weighted_score_sum"] / vals["total_weight"], 2)
                if vals["total_weight"] > 0
                else None
            )
            formatted_sources[src] = {
                "count": vals["count"],
                "total_weight": vals["total_weight"],
                "weighted_average_score": avg_score,
            }

        proficiency_score = round(weighted_sum / total_weight, 2) if total_weight > 0 else None
        confidence = compute_confidence(max_reliability, total_weight)
        has_verified = verified_count > 0
        mastery_level = classify_mastery_level(proficiency_score, confidence, has_verified)

        snapshots = (
            self.db.query(SkillMasterySnapshot)
            .filter(
                SkillMasterySnapshot.student_id == student.student_id,
                SkillMasterySnapshot.skill_id == skill_id,
            )
            .order_by(SkillMasterySnapshot.created_at.asc(), SkillMasterySnapshot.snapshot_id.asc())
            .all()
        )
        historical_progression = [
            {
                "snapshot_id": s.snapshot_id,
                "mastery_score": float(s.mastery_score),
                "confidence": float(s.confidence),
                "mastery_level": s.mastery_level,
                "evidence_count": int(s.evidence_count),
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in snapshots
        ]

        entry: dict[str, Any] = {
            "skill_id": skill_id,
            "skill_name": skill_obj.name if skill_obj else skill_id,
            "category": skill_obj.category if skill_obj else None,
            "proficiency_score": proficiency_score,
            "mastery_level": mastery_level,
            "confidence": confidence,
            "evidence_count": len(evidences),
            "verified_evidence_count": verified_count,
            "self_declared_evidence_count": self_declared_count,
            "has_verified_evidence": has_verified,
            "max_reliability": round(max_reliability, 3),
            "source_breakdown": formatted_sources,
            "covered_by_completed_courses": sorted(set(covered_courses)),
            "historical_progression": historical_progression,
            "recommended_next_action": _recommended_action(
                student.student_id, skill_id, mastery_level, has_verified, sorted(set(covered_courses))
            ),
        }
        if include_recent_results:
            entry["recent_assessment_results"] = self._recent_results_for_skill(
                student.student_id, skill_id
            )
        return entry

    def get_mastery_overview(self, student: Student) -> dict[str, Any]:
        evidences = (
            self.db.query(StudentSkillEvidence)
            .filter(StudentSkillEvidence.student_id == student.student_id)
            .all()
        )
        ev_by_skill: dict[str, list[StudentSkillEvidence]] = defaultdict(list)
        for ev in evidences:
            ev_by_skill[_normalize_skill_id(ev.skill_id)].append(ev)

        completed_skill_courses = self._completed_course_skill_map(student)
        all_skill_ids = sorted(set(ev_by_skill.keys()) | set(completed_skill_courses.keys()))

        skills_map = (
            {s.skill_id: s for s in self.db.query(Skill).filter(Skill.skill_id.in_(all_skill_ids)).all()}
            if all_skill_ids
            else {}
        )

        entries = [
            self._compute_skill_entry(
                student=student,
                skill_id=sid,
                evidences=ev_by_skill.get(sid, []),
                skill_obj=skills_map.get(sid),
                covered_courses=completed_skill_courses.get(sid, []),
                include_recent_results=True,
            )
            for sid in all_skill_ids
        ]

        assessed = [e for e in entries if e["proficiency_score"] is not None]
        avg_score = (
            round(sum(e["proficiency_score"] for e in assessed) / len(assessed), 2)
            if assessed
            else None
        )
        return {
            "student_id": student.student_id,
            "summary": {
                "tracked_skills_count": len(entries),
                "assessed_skills_count": len(assessed),
                "verified_skills_count": sum(1 for e in entries if e["has_verified_evidence"]),
                "mastered_skills_count": sum(1 for e in entries if e["mastery_level"] == "mastered"),
                "unassessed_completed_course_skills_count": sum(
                    1
                    for e in entries
                    if e["mastery_level"] == "unassessed" and e["covered_by_completed_courses"]
                ),
                "average_proficiency_score": avg_score,
            },
            "config": {
                "verified_reliability_threshold": VERIFIED_RELIABILITY_THRESHOLD,
                "source_reliability_defaults": SOURCE_RELIABILITY_DEFAULTS,
                "note": "Course completion alone does not imply demonstrated skill mastery.",
            },
            "skills": entries,
        }

    def get_skill_mastery(self, student: Student, skill_id: str) -> dict[str, Any]:
        canonical = _normalize_skill_id(skill_id)
        skill_obj = self.db.query(Skill).filter(Skill.skill_id == canonical).first()
        evidences = (
            self.db.query(StudentSkillEvidence)
            .filter(
                StudentSkillEvidence.student_id == student.student_id,
                StudentSkillEvidence.skill_id.in_({skill_id, canonical}),
            )
            .order_by(StudentSkillEvidence.updated_at.desc())
            .all()
        )
        completed_courses = self._completed_course_skill_map(student).get(canonical, [])

        if not skill_obj and not evidences and not completed_courses:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Skill '{skill_id}' not found.",
            )

        entry = self._compute_skill_entry(
            student=student,
            skill_id=canonical,
            evidences=evidences,
            skill_obj=skill_obj,
            covered_courses=completed_courses,
            include_recent_results=True,
        )
        entry["evidence_records"] = [
            {
                "evidence_id": ev.evidence_id,
                "proficiency_score": float(ev.proficiency_score),
                "source_type": ev.source_type,
                "reliability_weight": _effective_weight(ev),
                "is_verified": _effective_weight(ev) >= VERIFIED_RELIABILITY_THRESHOLD,
                "updated_at": ev.updated_at.isoformat() if ev.updated_at else None,
            }
            for ev in evidences
        ]
        return entry

    def list_evidence(
        self,
        student: Student,
        skill_id: str | None = None,
        source_type: str | None = None,
        verified_only: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(StudentSkillEvidence).filter(
            StudentSkillEvidence.student_id == student.student_id
        )
        if skill_id:
            canonical = _normalize_skill_id(skill_id)
            query = query.filter(StudentSkillEvidence.skill_id.in_({skill_id.strip(), canonical}))
        if source_type:
            query = query.filter(StudentSkillEvidence.source_type == source_type.strip())

        rows = (
            query.order_by(StudentSkillEvidence.updated_at.desc(), StudentSkillEvidence.evidence_id.desc())
            .all()
        )
        if verified_only:
            rows = [ev for ev in rows if _effective_weight(ev) >= VERIFIED_RELIABILITY_THRESHOLD]

        total = len(rows)
        page = rows[offset : offset + limit]
        return {
            "student_id": student.student_id,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "evidence_id": ev.evidence_id,
                    "skill_id": _normalize_skill_id(ev.skill_id),
                    "proficiency_score": float(ev.proficiency_score),
                    "source_type": ev.source_type,
                    "reliability_weight": _effective_weight(ev),
                    "is_verified": _effective_weight(ev) >= VERIFIED_RELIABILITY_THRESHOLD,
                    "updated_at": ev.updated_at.isoformat() if ev.updated_at else None,
                }
                for ev in page
            ],
        }

    def record_snapshot(self, student: Student, skill_id: str, commit: bool = True) -> SkillMasterySnapshot | None:
        """Persist a historical SkillMasterySnapshot from current evidence for the skill."""
        canonical = _normalize_skill_id(skill_id)
        skill_obj = self.db.query(Skill).filter(Skill.skill_id == canonical).first()
        if not skill_obj:
            return None

        evidences = (
            self.db.query(StudentSkillEvidence)
            .filter(
                StudentSkillEvidence.student_id == student.student_id,
                StudentSkillEvidence.skill_id.in_({skill_id.strip(), canonical}),
            )
            .all()
        )
        completed_courses = self._completed_course_skill_map(student).get(canonical, [])
        entry = self._compute_skill_entry(
            student=student,
            skill_id=canonical,
            evidences=evidences,
            skill_obj=skill_obj,
            covered_courses=completed_courses,
            include_recent_results=False,
        )
        if entry["proficiency_score"] is None:
            return None

        snap = SkillMasterySnapshot(
            student_id=student.student_id,
            skill_id=canonical,
            mastery_score=float(entry["proficiency_score"]),
            confidence=float(entry["confidence"]),
            mastery_level=entry["mastery_level"],
            evidence_count=int(entry["evidence_count"]),
            created_at=_utc_now(),
        )
        self.db.add(snap)
        if commit:
            self.db.commit()
            self.db.refresh(snap)
        return snap
