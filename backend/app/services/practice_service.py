import logging
import re
import uuid
from abc import ABC, abstractmethod
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.db_models import (
    PracticeAttempt,
    PracticeExercise,
    Skill,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine
from app.services.llm_orchestrator import LLMOrchestrator
from app.services.mastery_service import MasteryService

logger = logging.getLogger("pathfinder.practice")

_SKILL_ALIASES = {
    "dbms": "databases",
    "linear_algebra": "linear_alg",
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_skill_id(skill_id: str) -> str:
    return _SKILL_ALIASES.get(skill_id.strip(), skill_id.strip())


def _normalize_answer(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().casefold())


class ExerciseEvaluator(ABC):
    """Extensible evaluator interface. Arbitrary code execution is intentionally unsupported."""

    @abstractmethod
    def evaluate(self, exercise: PracticeExercise, submitted_answer: str) -> tuple[bool, float, str]:
        raise NotImplementedError


class _MCQEvaluator(ExerciseEvaluator):
    def evaluate(self, exercise: PracticeExercise, submitted_answer: str) -> tuple[bool, float, str]:
        is_correct = _normalize_answer(submitted_answer) == _normalize_answer(exercise.expected_answer)
        score = float(exercise.max_score) if is_correct else 0.0
        explanation = (exercise.content or {}).get("explanation") or ""
        if is_correct:
            feedback = f"Correct! {explanation}".strip()
        else:
            feedback = f"Incorrect. Expected answer: '{exercise.expected_answer}'. {explanation}".strip()
        return is_correct, score, feedback


class _ObjectiveTextEvaluator(ExerciseEvaluator):
    def evaluate(self, exercise: PracticeExercise, submitted_answer: str) -> tuple[bool, float, str]:
        is_correct = _normalize_answer(submitted_answer) == _normalize_answer(exercise.expected_answer)
        score = float(exercise.max_score) if is_correct else 0.0
        if is_correct:
            feedback = "Correct! Your objective response matches the expected answer."
        else:
            hint = (exercise.content or {}).get("hint")
            suffix = f" Hint: {hint}" if hint else ""
            feedback = f"Not quite. Expected: '{exercise.expected_answer}'.{suffix}"
        return is_correct, score, feedback


_EVALUATORS: dict[str, ExerciseEvaluator] = {
    "mcq": _MCQEvaluator(),
    "objective": _ObjectiveTextEvaluator(),
}


def _public_exercise_dict(ex: PracticeExercise) -> dict[str, Any]:
    """Never expose expected_answer or post-submission explanation to learners."""
    raw_content = dict(ex.content or {})
    raw_content.pop("explanation", None)
    return {
        "exercise_id": ex.exercise_id,
        "skill_id": ex.skill_id,
        "title": ex.title,
        "description": ex.description,
        "difficulty": ex.difficulty,
        "question_type": ex.question_type,
        "content": raw_content,
        "max_score": float(ex.max_score),
        "estimated_minutes": int(ex.estimated_minutes),
    }


def _admin_exercise_dict(ex: PracticeExercise) -> dict[str, Any]:
    return {
        "exercise_id": ex.exercise_id,
        "skill_id": ex.skill_id,
        "title": ex.title,
        "description": ex.description,
        "difficulty": ex.difficulty,
        "question_type": ex.question_type,
        "content": ex.content or {},
        "expected_answer": ex.expected_answer,
        "max_score": float(ex.max_score),
        "estimated_minutes": int(ex.estimated_minutes),
        "is_active": bool(ex.is_active),
        "created_at": ex.created_at.isoformat() if ex.created_at else None,
    }


class PracticeService:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)

    def list_for_student(
        self,
        student: Student,
        skill_id: str | None = None,
        difficulty: str | None = None,
        question_type: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(PracticeExercise).filter(PracticeExercise.is_active.is_(True))

        if skill_id:
            query = query.filter(PracticeExercise.skill_id == _normalize_skill_id(skill_id))
        if difficulty:
            query = query.filter(PracticeExercise.difficulty == difficulty.strip().lower())
        if question_type:
            query = query.filter(PracticeExercise.question_type == question_type.strip().lower())

        pool = query.order_by(PracticeExercise.difficulty.asc(), PracticeExercise.exercise_id.asc()).all()

        if not skill_id:
            proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
            gaps = self.engine.compute_skill_gaps(student, proficiencies)
            gap_rank = {_normalize_skill_id(g["skill_id"]): idx for idx, g in enumerate(gaps)}
            pool.sort(key=lambda ex: (0 if ex.skill_id in gap_rank else 1, gap_rank.get(ex.skill_id, 999), ex.exercise_id))

        total = len(pool)
        page = pool[offset : offset + limit]
        return {
            "student_id": student.student_id,
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [_public_exercise_dict(ex) for ex in page],
        }

    def get_public_exercise(self, exercise_id: str) -> dict[str, Any]:
        ex = (
            self.db.query(PracticeExercise)
            .filter(
                PracticeExercise.exercise_id == exercise_id,
                PracticeExercise.is_active.is_(True),
            )
            .first()
        )
        if not ex:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Practice exercise '{exercise_id}' not found.",
            )
        return _public_exercise_dict(ex)

    def submit_attempt(
        self,
        student: Student,
        exercise_id: str,
        submitted_answer: str,
    ) -> dict[str, Any]:
        ex = (
            self.db.query(PracticeExercise)
            .filter(
                PracticeExercise.exercise_id == exercise_id,
                PracticeExercise.is_active.is_(True),
            )
            .first()
        )
        if not ex:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Practice exercise '{exercise_id}' not found.",
            )

        evaluator = _EVALUATORS.get((ex.question_type or "").lower())
        if evaluator is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Exercise type '{ex.question_type}' is not supported. "
                    "Only 'mcq' and 'objective' exercises are evaluated (no arbitrary code execution)."
                ),
            )

        is_correct, score, feedback = evaluator.evaluate(ex, submitted_answer)
        pct = round((score / float(ex.max_score)) * 100.0, 2) if float(ex.max_score) > 0 else 0.0

        last_attempt = (
            self.db.query(PracticeAttempt)
            .filter(
                PracticeAttempt.student_id == student.student_id,
                PracticeAttempt.exercise_id == ex.exercise_id,
            )
            .order_by(PracticeAttempt.attempt_number.desc())
            .first()
        )
        next_num = (last_attempt.attempt_number + 1) if last_attempt else 1
        now = _utc_now()

        try:
            attempt = PracticeAttempt(
                student_id=student.student_id,
                exercise_id=ex.exercise_id,
                submitted_answer=submitted_answer.strip(),
                score=score,
                feedback=feedback,
                attempt_number=next_num,
                created_at=now,
            )
            self.db.add(attempt)

            # Practice evidence carries moderate reliability (0.7) vs formal diagnostics (1.0) and self-declared (0.3)
            self.db.add(
                StudentSkillEvidence(
                    student_id=student.student_id,
                    skill_id=ex.skill_id,
                    proficiency_score=pct,
                    source_type="practice_exercise",
                    reliability_weight=0.7,
                    updated_at=now,
                )
            )
            self.db.flush()
            MasteryService(self.db).record_snapshot(student=student, skill_id=ex.skill_id, commit=False)
            self.db.commit()
            self.db.refresh(attempt)
        except Exception:
            self.db.rollback()
            raise

        return {
            "attempt_id": attempt.attempt_id,
            "student_id": student.student_id,
            "exercise_id": ex.exercise_id,
            "skill_id": ex.skill_id,
            "attempt_number": attempt.attempt_number,
            "is_correct": is_correct,
            "score": score,
            "max_score": float(ex.max_score),
            "score_percentage": pct,
            "feedback": feedback,
            "evidence_recorded": True,
            "evidence_weight": 0.7,
            "created_at": attempt.created_at.isoformat() if attempt.created_at else None,
        }

    def get_history(self, student: Student, skill_id: str | None = None) -> dict[str, Any]:
        query = (
            self.db.query(PracticeAttempt, PracticeExercise)
            .join(PracticeExercise, PracticeAttempt.exercise_id == PracticeExercise.exercise_id)
            .filter(PracticeAttempt.student_id == student.student_id)
        )
        if skill_id:
            query = query.filter(PracticeExercise.skill_id == _normalize_skill_id(skill_id))

        rows = query.order_by(PracticeAttempt.created_at.desc(), PracticeAttempt.attempt_id.desc()).all()
        items = [
            {
                "attempt_id": att.attempt_id,
                "exercise_id": ex.exercise_id,
                "title": ex.title,
                "skill_id": ex.skill_id,
                "difficulty": ex.difficulty,
                "question_type": ex.question_type,
                "submitted_answer": att.submitted_answer,
                "score": float(att.score),
                "max_score": float(ex.max_score),
                "feedback": att.feedback,
                "attempt_number": att.attempt_number,
                "created_at": att.created_at.isoformat() if att.created_at else None,
            }
            for att, ex in rows
        ]
        return {
            "student_id": student.student_id,
            "total": len(items),
            "attempts": items,
        }

    # --- Admin Hybrid Practice Exercise Bank Management ---

    def generate_and_store_exercises(
        self,
        skill_id: str,
        difficulty: str = "intermediate",
        question_type: str = "mcq",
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

        qtype = question_type.strip().lower()
        if qtype not in {"mcq", "objective"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only 'mcq' and 'objective' practice exercises can be generated.",
            )

        orchestrator = LLMOrchestrator(self.db)
        try:
            generated = orchestrator.generate_practice_exercises(
                skill_id=skill.skill_id,
                skill_name=skill.name,
                skill_description=skill.description or "",
                difficulty=diff,
                question_type=qtype,
                count=count,
                topic_hint=topic_hint,
            )
        except Exception as exc:
            logger.warning("Practice exercise generation failed for skill=%s: %s", skill.skill_id, exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to generate practice exercises via the configured LLM provider.",
            )

        existing_titles = {
            row[0].strip().casefold()
            for row in self.db.query(PracticeExercise.title)
            .filter(PracticeExercise.skill_id == skill.skill_id)
            .all()
        }

        created: list[PracticeExercise] = []
        skipped_duplicates = 0
        for item in generated:
            key = item["title"].strip().casefold()
            if key in existing_titles:
                skipped_duplicates += 1
                continue
            existing_titles.add(key)

            ex = PracticeExercise(
                exercise_id=f"pe_ai_{uuid.uuid4().hex[:12]}",
                skill_id=skill.skill_id,
                title=item["title"],
                description=item["description"],
                difficulty=item["difficulty"],
                question_type=item["question_type"],
                content=item["content"],
                expected_answer=item["expected_answer"],
                max_score=item["max_score"],
                estimated_minutes=item["estimated_minutes"],
                is_active=activate_immediately,
            )
            self.db.add(ex)
            created.append(ex)

        self.db.commit()
        for ex in created:
            self.db.refresh(ex)

        return {
            "skill_id": skill.skill_id,
            "generated_count": len(created),
            "skipped_duplicates": skipped_duplicates,
            "activated": activate_immediately,
            "exercises": [_admin_exercise_dict(ex) for ex in created],
        }

    def list_admin_exercises(
        self,
        skill_id: str | None = None,
        difficulty: str | None = None,
        question_type: str | None = None,
        is_active: bool | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(PracticeExercise)
        if skill_id:
            query = query.filter(PracticeExercise.skill_id == _normalize_skill_id(skill_id))
        if difficulty:
            query = query.filter(PracticeExercise.difficulty == difficulty.strip().lower())
        if question_type:
            query = query.filter(PracticeExercise.question_type == question_type.strip().lower())
        if is_active is not None:
            query = query.filter(PracticeExercise.is_active.is_(is_active))

        total = query.count()
        rows = (
            query.order_by(PracticeExercise.skill_id.asc(), PracticeExercise.exercise_id.asc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [_admin_exercise_dict(ex) for ex in rows],
        }

    def update_admin_exercise(self, exercise_id: str, updates: dict[str, Any]) -> dict[str, Any]:
        ex = (
            self.db.query(PracticeExercise)
            .filter(PracticeExercise.exercise_id == exercise_id)
            .first()
        )
        if not ex:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Practice exercise '{exercise_id}' not found.",
            )

        if ex.question_type == "mcq":
            new_content = updates.get("content", ex.content) or {}
            new_options = [str(o).strip() for o in (new_content.get("options") or [])]
            new_answer = str(updates.get("expected_answer", ex.expected_answer)).strip()
            if new_options and new_answer not in new_options:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="expected_answer must match one of content.options verbatim for MCQ exercises.",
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
            setattr(ex, field, value)

        self.db.commit()
        self.db.refresh(ex)
        return _admin_exercise_dict(ex)
