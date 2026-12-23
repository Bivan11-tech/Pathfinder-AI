import logging
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.db_models import (
    DiagnosticAttempt,
    DiagnosticQuestion,
    DiagnosticResponse,
    Skill,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine
from app.services.llm_orchestrator import LLMOrchestrator
from app.services.mastery_service import MasteryService

logger = logging.getLogger("pathfinder.diagnostics")

# Bridge known legacy skill ID aliases in GOAL_TARGET_SKILLS to seeded Skill rows.
_SKILL_ALIASES = {
    "dbms": "databases",
    "linear_algebra": "linear_alg",
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_skill_id(skill_id: str) -> str:
    return _SKILL_ALIASES.get(skill_id, skill_id)


def _public_question_dict(q: DiagnosticQuestion) -> dict[str, Any]:
    """Never expose correct_answer or explanation to test-takers."""
    return {
        "question_id": q.question_id,
        "skill_id": q.skill_id,
        "question_text": q.question_text,
        "question_type": q.question_type,
        "options": q.options,
        "difficulty": q.difficulty,
        "marks": q.marks,
    }


def _admin_question_dict(q: DiagnosticQuestion) -> dict[str, Any]:
    return {
        **_public_question_dict(q),
        "correct_answer": q.correct_answer,
        "explanation": q.explanation,
        "is_active": q.is_active,
        "created_at": q.created_at.isoformat() if q.created_at else None,
    }


class DiagnosticService:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)

    def start_diagnostic(
        self,
        student: Student,
        skill_id: str | None = None,
        difficulty: str | None = None,
        limit: int = 10,
    ) -> dict[str, Any]:
        query = self.db.query(DiagnosticQuestion).filter(DiagnosticQuestion.is_active.is_(True))

        if skill_id:
            query = query.filter(DiagnosticQuestion.skill_id == _normalize_skill_id(skill_id))
        if difficulty:
            query = query.filter(DiagnosticQuestion.difficulty == difficulty.strip().lower())

        pool = query.order_by(DiagnosticQuestion.difficulty.asc(), DiagnosticQuestion.question_id.asc()).all()
        if not pool:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active diagnostic questions match the requested criteria.",
            )

        selected: list[DiagnosticQuestion]
        if skill_id:
            selected = pool[:limit]
        else:
            proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
            gaps = self.engine.compute_skill_gaps(student, proficiencies)
            gap_priority = [_normalize_skill_id(g["skill_id"]) for g in gaps]
            gap_rank = {sid: idx for idx, sid in enumerate(gap_priority)}

            # Sort questions with gap skills first (round-robin across skills for breadth)
            by_skill: dict[str, list[DiagnosticQuestion]] = defaultdict(list)
            for q in pool:
                by_skill[q.skill_id].append(q)

            ordered_skills = sorted(
                by_skill.keys(),
                key=lambda sid: (0 if sid in gap_rank else 1, gap_rank.get(sid, 999), sid),
            )
            selected = []
            round_idx = 0
            while len(selected) < limit:
                added_in_round = False
                for sid in ordered_skills:
                    bucket = by_skill[sid]
                    if round_idx < len(bucket):
                        selected.append(bucket[round_idx])
                        added_in_round = True
                        if len(selected) >= limit:
                            break
                if not added_in_round:
                    break
                round_idx += 1

        attempt = DiagnosticAttempt(
            attempt_id=f"diag_{uuid.uuid4().hex[:16]}",
            student_id=student.student_id,
            started_at=_utc_now(),
            status="in_progress",
        )
        self.db.add(attempt)
        self.db.commit()
        self.db.refresh(attempt)

        return {
            "attempt_id": attempt.attempt_id,
            "student_id": student.student_id,
            "target_goal": student.target_goal,
            "status": attempt.status,
            "started_at": attempt.started_at.isoformat() if attempt.started_at else None,
            "question_count": len(selected),
            "questions": [_public_question_dict(q) for q in selected],
        }

    def submit_diagnostic(
        self,
        student: Student,
        attempt_id: str,
        answers: list[dict[str, Any]],
    ) -> dict[str, Any]:
        if not answers:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one answer must be submitted.",
            )

        attempt = (
            self.db.query(DiagnosticAttempt)
            .filter(DiagnosticAttempt.attempt_id == attempt_id)
            .first()
        )
        if not attempt or attempt.student_id != student.student_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Diagnostic attempt '{attempt_id}' not found for this student.",
            )
        if attempt.status == "submitted":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This diagnostic attempt has already been submitted.",
            )

        question_ids = [ans["question_id"] for ans in answers]
        if len(question_ids) != len(set(question_ids)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate question_id entries are not allowed in a single submission.",
            )

        questions = (
            self.db.query(DiagnosticQuestion)
            .filter(DiagnosticQuestion.question_id.in_(question_ids))
            .all()
        )
        questions_by_id = {q.question_id: q for q in questions}
        missing = [qid for qid in question_ids if qid not in questions_by_id]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid question_id(s): {', '.join(missing)}",
            )

        total_marks = 0.0
        earned_marks = 0.0
        skill_totals: dict[str, dict[str, float]] = defaultdict(
            lambda: {"earned": 0.0, "possible": 0.0, "correct": 0, "total": 0}
        )
        response_reviews: list[dict[str, Any]] = []
        now = _utc_now()

        try:
            for ans in answers:
                q = questions_by_id[ans["question_id"]]
                submitted_text = str(ans["submitted_answer"]).strip()
                is_correct = submitted_text.casefold() == q.correct_answer.strip().casefold()
                awarded = float(q.marks) if is_correct else 0.0

                total_marks += float(q.marks)
                earned_marks += awarded

                bucket = skill_totals[q.skill_id]
                bucket["earned"] += awarded
                bucket["possible"] += float(q.marks)
                bucket["correct"] += 1 if is_correct else 0
                bucket["total"] += 1

                time_taken = ans.get("time_taken_seconds")
                self.db.add(
                    DiagnosticResponse(
                        attempt_id=attempt.attempt_id,
                        question_id=q.question_id,
                        submitted_answer=submitted_text,
                        is_correct=is_correct,
                        score=awarded,
                        time_taken_seconds=time_taken,
                    )
                )
                response_reviews.append(
                    {
                        "question_id": q.question_id,
                        "skill_id": q.skill_id,
                        "submitted_answer": submitted_text,
                        "correct_answer": q.correct_answer,
                        "is_correct": is_correct,
                        "score": awarded,
                        "max_marks": float(q.marks),
                        "explanation": q.explanation,
                    }
                )

            percentage_score = round((earned_marks / total_marks) * 100.0, 2) if total_marks > 0 else 0.0

            skill_summary: dict[str, dict[str, Any]] = {}
            for sid, stats in skill_totals.items():
                skill_pct = round((stats["earned"] / stats["possible"]) * 100.0, 2) if stats["possible"] > 0 else 0.0
                skill_summary[sid] = {
                    "skill_id": sid,
                    "score_percentage": skill_pct,
                    "earned_marks": round(stats["earned"], 2),
                    "possible_marks": round(stats["possible"], 2),
                    "correct_count": int(stats["correct"]),
                    "total_questions": int(stats["total"]),
                }
                self.db.add(
                    StudentSkillEvidence(
                        student_id=student.student_id,
                        skill_id=sid,
                        proficiency_score=skill_pct,
                        source_type="diagnostic_quiz",
                        reliability_weight=1.0,
                        updated_at=now,
                    )
                )

            attempt.total_score = percentage_score
            attempt.status = "submitted"
            attempt.submitted_at = now
            self.db.flush()
            mastery_service = MasteryService(self.db)
            for sid in skill_summary.keys():
                mastery_service.record_snapshot(student=student, skill_id=sid, commit=False)
            self.db.commit()
        except Exception:
            self.db.rollback()
            raise

        # Trigger roadmap generation after scoring & evidence persistence.
        # If the LLM provider is unavailable, keep the verified diagnostic result safely saved.
        plan_version: int | None = None
        plan_payload: dict[str, Any] | None = None
        plan_status = "generated"
        try:
            orchestrator = LLMOrchestrator(self.db)
            plan = orchestrator.generate_validated_plan(
                student=student,
                reason="Initial plan generated after diagnostic assessment",
            )
            plan_version = plan["version"]
            plan_payload = plan["payload"]
        except Exception as exc:
            logger.warning("Roadmap generation skipped after diagnostic submit: %s", exc)
            plan_status = "skipped_llm_unavailable"

        return {
            "attempt_id": attempt.attempt_id,
            "student_id": student.student_id,
            "status": attempt.status,
            "total_score": percentage_score,
            "earned_marks": round(earned_marks, 2),
            "total_marks": round(total_marks, 2),
            "skill_summary": skill_summary,
            "responses": response_reviews,
            "plan_status": plan_status,
            "plan_version": plan_version,
            "plan": plan_payload,
        }

    def get_history(self, student: Student) -> list[dict[str, Any]]:
        attempts = (
            self.db.query(DiagnosticAttempt)
            .filter(DiagnosticAttempt.student_id == student.student_id)
            .order_by(DiagnosticAttempt.started_at.desc())
            .all()
        )
        history: list[dict[str, Any]] = []
        for att in attempts:
            responses = (
                self.db.query(DiagnosticResponse, DiagnosticQuestion)
                .join(DiagnosticQuestion, DiagnosticResponse.question_id == DiagnosticQuestion.question_id)
                .filter(DiagnosticResponse.attempt_id == att.attempt_id)
                .all()
            )
            skill_buckets: dict[str, dict[str, float]] = defaultdict(lambda: {"earned": 0.0, "possible": 0.0})
            for resp, q in responses:
                skill_buckets[q.skill_id]["earned"] += float(resp.score)
                skill_buckets[q.skill_id]["possible"] += float(q.marks)
            skill_scores = {
                sid: round((vals["earned"] / vals["possible"]) * 100.0, 2) if vals["possible"] > 0 else 0.0
                for sid, vals in skill_buckets.items()
            }
            history.append(
                {
                    "attempt_id": att.attempt_id,
                    "status": att.status,
                    "total_score": att.total_score,
                    "question_count": len(responses),
                    "skill_scores": skill_scores,
                    "started_at": att.started_at.isoformat() if att.started_at else None,
                    "submitted_at": att.submitted_at.isoformat() if att.submitted_at else None,
                }
            )
        return history

    def get_attempt_detail(self, student: Student, attempt_id: str) -> dict[str, Any]:
        attempt = (
            self.db.query(DiagnosticAttempt)
            .filter(
                DiagnosticAttempt.attempt_id == attempt_id,
                DiagnosticAttempt.student_id == student.student_id,
            )
            .first()
        )
        if not attempt:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Diagnostic attempt '{attempt_id}' not found.",
            )

        rows = (
            self.db.query(DiagnosticResponse, DiagnosticQuestion)
            .join(DiagnosticQuestion, DiagnosticResponse.question_id == DiagnosticQuestion.question_id)
            .filter(DiagnosticResponse.attempt_id == attempt.attempt_id)
            .all()
        )
        include_answers = attempt.status == "submitted"
        items: list[dict[str, Any]] = []
        for resp, q in rows:
            entry = {
                "question_id": q.question_id,
                "skill_id": q.skill_id,
                "question_text": q.question_text,
                "options": q.options,
                "difficulty": q.difficulty,
                "submitted_answer": resp.submitted_answer,
                "is_correct": resp.is_correct if include_answers else None,
                "score": resp.score if include_answers else None,
                "max_marks": float(q.marks),
                "time_taken_seconds": resp.time_taken_seconds,
            }
            if include_answers:
                entry["correct_answer"] = q.correct_answer
                entry["explanation"] = q.explanation
            items.append(entry)

        return {
            "attempt_id": attempt.attempt_id,
            "student_id": student.student_id,
            "status": attempt.status,
            "total_score": attempt.total_score,
            "started_at": attempt.started_at.isoformat() if attempt.started_at else None,
            "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
            "responses": items,
        }

    # --- Admin Hybrid Question Bank Management ---

    def generate_and_store_questions(
        self,
        skill_id: str,
        difficulty: str = "intermediate",
        count: int = 3,
        topic_hint: str = "",
        activate_immediately: bool = True,
    ) -> dict[str, Any]:
        normalized_skill = _normalize_skill_id(skill_id)
        skill = self.db.query(Skill).filter(Skill.skill_id == normalized_skill).first()
        if not skill:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Skill '{skill_id}' not found.",
            )

        diff = difficulty.strip().lower()
        if diff not in {"beginner", "intermediate", "advanced"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Difficulty must be one of: beginner, intermediate, advanced.",
            )

        orchestrator = LLMOrchestrator(self.db)
        try:
            generated = orchestrator.generate_diagnostic_questions(
                skill_id=skill.skill_id,
                skill_name=skill.name,
                skill_description=skill.description or "",
                difficulty=diff,
                count=count,
                topic_hint=topic_hint,
            )
        except Exception as exc:
            logger.warning("Diagnostic question generation failed for skill=%s: %s", skill.skill_id, exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to generate questions via the configured LLM provider.",
            )

        existing_texts = {
            row[0].strip().casefold()
            for row in self.db.query(DiagnosticQuestion.question_text)
            .filter(DiagnosticQuestion.skill_id == skill.skill_id)
            .all()
        }

        created: list[DiagnosticQuestion] = []
        skipped_duplicates = 0
        for item in generated:
            key = item["question_text"].strip().casefold()
            if key in existing_texts:
                skipped_duplicates += 1
                continue
            existing_texts.add(key)

            q = DiagnosticQuestion(
                question_id=f"dq_ai_{uuid.uuid4().hex[:12]}",
                skill_id=skill.skill_id,
                question_text=item["question_text"],
                question_type=item["question_type"],
                options=item["options"],
                correct_answer=item["correct_answer"],
                explanation=item["explanation"],
                difficulty=item["difficulty"],
                marks=item["marks"],
                is_active=activate_immediately,
            )
            self.db.add(q)
            created.append(q)

        self.db.commit()
        for q in created:
            self.db.refresh(q)

        return {
            "skill_id": skill.skill_id,
            "generated_count": len(created),
            "skipped_duplicates": skipped_duplicates,
            "activated": activate_immediately,
            "questions": [_admin_question_dict(q) for q in created],
        }

    def list_admin_questions(
        self,
        skill_id: str | None = None,
        difficulty: str | None = None,
        is_active: bool | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(DiagnosticQuestion)
        if skill_id:
            query = query.filter(DiagnosticQuestion.skill_id == _normalize_skill_id(skill_id))
        if difficulty:
            query = query.filter(DiagnosticQuestion.difficulty == difficulty.strip().lower())
        if is_active is not None:
            query = query.filter(DiagnosticQuestion.is_active.is_(is_active))

        total = query.count()
        rows = (
            query.order_by(DiagnosticQuestion.skill_id.asc(), DiagnosticQuestion.question_id.asc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [_admin_question_dict(q) for q in rows],
        }

    def update_admin_question(self, question_id: str, updates: dict[str, Any]) -> dict[str, Any]:
        q = (
            self.db.query(DiagnosticQuestion)
            .filter(DiagnosticQuestion.question_id == question_id)
            .first()
        )
        if not q:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Diagnostic question '{question_id}' not found.",
            )

        new_options = updates.get("options", q.options)
        new_answer = updates.get("correct_answer", q.correct_answer)
        if new_answer not in new_options:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="correct_answer must match one of the options verbatim.",
            )

        if "difficulty" in updates and updates["difficulty"] is not None:
            diff = updates["difficulty"].strip().lower()
            if diff not in {"beginner", "intermediate", "advanced"}:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Difficulty must be one of: beginner, intermediate, advanced.",
                )
            updates["difficulty"] = diff

        for field, value in updates.items():
            setattr(q, field, value)

        self.db.commit()
        self.db.refresh(q)
        return _admin_question_dict(q)
