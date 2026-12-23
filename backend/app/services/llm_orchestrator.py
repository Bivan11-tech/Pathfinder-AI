import json
import os
from typing import Any, Optional
from litellm import completion, embedding
from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.db_models import (
    ChatMessage,
    LearningActivity,
    LearningPlan,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine
from app.services.rag_engine import RAGEngine


class PlannedItem(BaseModel):
    item_type: str = Field(description="institute_course | open_resource | exercise | milestone")
    code_or_id: str
    title: str
    credits: int = 0
    hours_per_week: float = 0.0
    skill_addressed: str | None = None
    rationale: str
    prerequisites: list[str] = Field(default_factory=list)
    expected_outcome: str | None = None
    completion_criteria: str | None = None
    mastery_criteria: str | None = None


class SemesterPlan(BaseModel):
    semester_label: str
    items: list[PlannedItem] = []


class GeneratedPlanPayload(BaseModel):
    goal_summary: str
    readiness_notes: str
    mismatches_and_tradeoffs: list[str] = []
    semesters: list[SemesterPlan] = []

    @field_validator("mismatches_and_tradeoffs", mode="before")
    @classmethod
    def _coerce_mismatches_to_list(cls, v: Any) -> list[str]:
        if v is None:
            return []
        if isinstance(v, str):
            stripped = v.strip()
            return [stripped] if stripped else []
        if isinstance(v, list):
            return [str(item) for item in v if item is not None]
        return [str(v)]


class GeneratedDiagnosticQuestion(BaseModel):
    question_text: str = Field(..., min_length=10)
    options: list[str] = Field(..., min_length=2, max_length=6)
    correct_answer: str = Field(..., min_length=1)
    explanation: str = ""
    difficulty: str = "beginner"
    marks: float = Field(default=1.0, gt=0.0, le=10.0)


class GeneratedDiagnosticBatch(BaseModel):
    questions: list[GeneratedDiagnosticQuestion] = Field(..., min_length=1)


class GeneratedPracticeExercise(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5)
    difficulty: str = "intermediate"
    question_type: str = "mcq"
    content: dict[str, Any] = Field(default_factory=dict)
    expected_answer: str = Field(..., min_length=1, max_length=255)
    max_score: float = Field(default=10.0, gt=0.0, le=100.0)
    estimated_minutes: int = Field(default=8, ge=1, le=120)


class GeneratedPracticeBatch(BaseModel):
    exercises: list[GeneratedPracticeExercise] = Field(..., min_length=1)


class LLMOrchestrator:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)
        self.rag = RAGEngine(db)
        self.model = getattr(settings, "LLM_MODEL", None) or os.getenv("LLM_MODEL", "openai/gpt-4o-mini")
        self.api_key = (getattr(settings, "LLM_API_KEY", None) or os.getenv("LLM_API_KEY")) or None
        self.api_base = (getattr(settings, "LLM_API_BASE", None) or os.getenv("LLM_API_BASE")) or None
        self.embedding_model = getattr(settings, "EMBEDDING_MODEL", None) or os.getenv(
            "EMBEDDING_MODEL", "text-embedding-3-small"
        )

    def _call_llm(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        json_mode: bool = False,
        max_retries: int = 2,
    ) -> str:
        kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "timeout": 45,
        }
        if self.api_key:
            kwargs["api_key"] = self.api_key
        if self.api_base:
            kwargs["api_base"] = self.api_base
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        last_err: Optional[Exception] = None
        for _ in range(max_retries + 1):
            try:
                resp = completion(**kwargs)
                return resp.choices[0].message.content or ""
            except Exception as exc:
                last_err = exc
        raise RuntimeError(f"LiteLLM call failed after retries: {last_err}")

    def embed_text(self, text: str) -> list[float]:
        kwargs: dict[str, Any] = {
            "model": self.embedding_model,
            "input": [text],
        }
        if self.api_key:
            kwargs["api_key"] = self.api_key
        if self.api_base:
            kwargs["api_base"] = self.api_base
        resp = embedding(**kwargs)
        return resp.data[0]["embedding"]

    def _extract_preferred_formats(self, prefs: dict[str, Any]) -> Optional[list[str]]:
        if prefs.get("preferred_formats"):
            return list(prefs["preferred_formats"])
        if prefs.get("format"):
            return [str(prefs["format"])]
        return None

    def _build_rag_query(self, student: Student, gaps: list[dict[str, Any]], prefs: dict[str, Any]) -> str:
        top_gap_skills = [g["skill_id"] for g in gaps[:5]]
        parts = [
            f"Goal: {student.target_goal}",
            f"Branch: {student.branch}",
            f"Year: {student.current_year}, Sem: {student.current_semester}",
        ]
        if top_gap_skills:
            parts.append(f"Priority skill gaps: {', '.join(top_gap_skills)}")
        if prefs:
            parts.append(f"Preferences: {json.dumps(prefs, default=str)}")
        return ". ".join(parts)

    def _build_student_context(self, student: Student) -> dict[str, Any]:
        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)

        raw_completed = student.completed_courses or []
        completed_codes = [
            item["code"] if isinstance(item, dict) and "code" in item else str(item)
            for item in raw_completed
        ]
        eligible_courses = self.engine.get_eligible_courses(student, completed_codes)

        allowed_codes = {c.course_code for c in eligible_courses}
        gap_skill_ids = [g["skill_id"] for g in gaps]
        prefs = student.preferences or {}
        preferred_formats = self._extract_preferred_formats(prefs)
        rag_query = self._build_rag_query(student, gaps, prefs)

        ranked_courses = self.rag.retrieve_courses(
            query=rag_query,
            top_k=12,
            allowed_course_codes=allowed_codes,
        )
        ranked_resources = self.rag.retrieve_resources(
            query=rag_query,
            skill_ids=gap_skill_ids or None,
            preferred_formats=preferred_formats,
            top_k=15,
        )

        course_codes = [c["course_code"] for c in ranked_courses]
        skill_map = self.rag.get_skill_coverage_for_courses(course_codes)

        return {
            "student": {
                "student_id": student.student_id,
                "name": student.name,
                "branch": student.branch,
                "current_year": student.current_year,
                "current_semester": student.current_semester,
                "cgpa": student.cgpa,
                "target_goal": student.target_goal,
                "weekly_hours_available": student.weekly_hours_available,
                "preferences": prefs,
            },
            "skill_proficiencies": proficiencies,
            "skill_gaps": gaps,
            "eligible_courses": [
                {
                    **c,
                    "skills": skill_map.get(c["course_code"], []),
                }
                for c in ranked_courses
            ],
            "learning_resources": ranked_resources,
            "rag_metadata": {
                "query": rag_query,
                "eligible_course_count": len(allowed_codes),
                "retrieved_course_count": len(ranked_courses),
                "retrieved_resource_count": len(ranked_resources),
            },
        }

    def generate_validated_plan(
        self,
        student: Student,
        reason: str = "Initial personalized plan",
        extra_instruction: str = "",
        max_validation_attempts: int = 3,
        activate: bool | None = None,
        parent_version: int | None = None,
        adaptation_metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        ctx = self._build_student_context(student)
        system_prompt = (
            "You are an academic & skill planning engine for college students. "
            "Recommend ONLY institute courses from eligible_courses (citing exact course_code) "
            "and open resources/exercises/milestones from learning_resources aligned with skill_gaps and preferences. "
            "Do not assign already-mastered skills. Return strictly valid JSON matching the schema: "
            "{goal_summary, readiness_notes, mismatches_and_tradeoffs, semesters: "
            "[{semester_label, items: [{item_type, code_or_id, title, credits, hours_per_week, "
            "skill_addressed, rationale, prerequisites, expected_outcome, completion_criteria, mastery_criteria}]}]}."
        )
        user_prompt = (
            f"Context:\n{json.dumps(ctx, default=str)}\n\n"
            f"Reason: {reason}\n"
            f"{extra_instruction}"
        )

        # Identify verified mastered skills so validator can warn if assigned redundantly
        mastered_skill_ids = {
            sid
            for sid, entry in ctx["skill_proficiencies"].items()
            if entry["score"] >= 80.0 and entry["max_reliability"] >= 0.6
        }

        feedback = ""
        parsed_dict: dict[str, Any] = {}
        validation_result: dict[str, Any] = {"is_valid": False, "violations": [], "errors": [], "warnings": []}
        last_parse_err: Optional[Exception] = None

        for _ in range(max_validation_attempts):
            prompt_with_feedback = (
                user_prompt if not feedback else f"{user_prompt}\n\nFix these violations:\n{feedback}"
            )
            raw = self._call_llm(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": prompt_with_feedback},
                ],
                temperature=0.2,
                json_mode=True,
            )
            try:
                parsed = GeneratedPlanPayload.model_validate_json(raw)
            except (ValidationError, ValueError) as exc:
                last_parse_err = exc
                feedback = f"Output did not match required JSON schema: {exc}"
                continue

            parsed_dict = parsed.model_dump()
            sem_courses: dict[str, list[str]] = {}
            sem_hours: dict[str, float] = {}
            sem_items: dict[str, list[dict[str, Any]]] = {}
            total_hours = 0.0
            for sem in parsed.semesters:
                codes = [
                    it.code_or_id
                    for it in sem.items
                    if it.item_type == "institute_course"
                ]
                sem_courses[sem.semester_label] = codes
                hrs = sum(it.hours_per_week for it in sem.items)
                sem_hours[sem.semester_label] = hrs
                sem_items[sem.semester_label] = [it.model_dump() for it in sem.items]
                total_hours += hrs

            validation_result = self.engine.validate_plan(
                student=student,
                semester_courses=sem_courses,
                estimated_hours_per_week=total_hours,
                semester_hours=sem_hours,
                semester_items=sem_items,
                mastered_skill_ids=mastered_skill_ids,
            )
            if validation_result["is_valid"]:
                break
            feedback = "\n".join(validation_result.get("violations", []))

        if not parsed_dict and last_parse_err:
            raise RuntimeError(f"Failed to parse valid plan JSON: {last_parse_err}")

        current_active = (
            self.db.query(LearningPlan)
            .filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.is_active.is_(True),
            )
            .order_by(LearningPlan.version.desc())
            .first()
        )
        should_activate = (current_active is None) if activate is None else bool(activate)
        resolved_parent = parent_version if parent_version is not None else (current_active.version if current_active else None)

        if should_activate:
            self.db.query(LearningPlan).filter(
                LearningPlan.student_id == student.student_id,
                LearningPlan.is_active.is_(True),
            ).update({"is_active": False, "status": "superseded"})

        latest = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id)
            .order_by(LearningPlan.version.desc())
            .first()
        )
        next_version = (latest.version + 1) if latest else 1

        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)

        new_plan = LearningPlan(
            student_id=student.student_id,
            version=next_version,
            is_active=should_activate,
            status="active" if should_activate else "proposed",
            parent_version=resolved_parent,
            adaptation_metadata=adaptation_metadata,
            accepted_at=now if should_activate else None,
            plan_payload={
                **parsed_dict,
                "validation": validation_result,
                "gaps_snapshot": ctx["skill_gaps"],
                "rag_metadata": ctx["rag_metadata"],
            },
            created_reason=reason,
        )
        self.db.add(new_plan)
        self.db.commit()
        self.db.refresh(new_plan)

        return {
            "plan_id": new_plan.plan_id,
            "version": new_plan.version,
            "status": new_plan.status,
            "is_active": new_plan.is_active,
            "parent_version": new_plan.parent_version,
            "adaptation_metadata": new_plan.adaptation_metadata,
            "created_reason": new_plan.created_reason,
            "payload": new_plan.plan_payload,
        }

    def adapt_from_signal(
        self,
        student: Student,
        skill_id: str,
        score: float,
        signal_type: str = "assessment_score",
        notes: str = "",
        new_goal: Optional[str] = None,
    ) -> dict[str, Any]:
        if new_goal and new_goal != student.target_goal:
            student.target_goal = new_goal

        evidence = StudentSkillEvidence(
            student_id=student.student_id,
            skill_id=skill_id,
            proficiency_score=max(0.0, min(100.0, score)),
            source_type=signal_type,
            reliability_weight=1.0,
        )
        self.db.add(evidence)
        self.db.commit()

        reason = f"Adapted after {signal_type} ({score}%) on {skill_id}" + (f": {notes}" if notes else "")
        extra = (
            f"Signal received: skill={skill_id}, score={score}, type={signal_type}, notes={notes}. "
            "If score >= 85, skip redundant intro items for that skill and advance milestones; "
            "if score < 50, add targeted practice/open resources and explain trade-offs."
        )
        return self.generate_validated_plan(student=student, reason=reason, extra_instruction=extra)

    def chat_turn(self, student: Student, session_id: str, user_message: str) -> dict[str, Any]:
        active_plan = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id, LearningPlan.is_active.is_(True))
            .order_by(LearningPlan.version.desc())
            .first()
        )
        # Strictly isolate chat history by BOTH student_id AND session_id
        history = (
            self.db.query(ChatMessage)
            .filter(
                ChatMessage.student_id == student.student_id,
                ChatMessage.session_id == session_id,
            )
            .order_by(ChatMessage.id.desc())
            .limit(8)
            .all()
        )
        history = list(reversed(history))

        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)
        prefs = student.preferences or {}
        related_resources = self.rag.retrieve_resources(
            query=f"{user_message}. Goal: {student.target_goal}",
            skill_ids=[g["skill_id"] for g in gaps[:5]] or None,
            preferred_formats=self._extract_preferred_formats(prefs),
            top_k=5,
        )

        # Bounded recent evidence & learning activities for accurate context
        recent_ev_rows = (
            self.db.query(StudentSkillEvidence)
            .filter(StudentSkillEvidence.student_id == student.student_id)
            .order_by(StudentSkillEvidence.updated_at.desc(), StudentSkillEvidence.evidence_id.desc())
            .limit(5)
            .all()
        )
        recent_evidence = [
            {
                "skill_id": ev.skill_id,
                "proficiency_score": float(ev.proficiency_score),
                "source_type": ev.source_type,
                "reliability_weight": float(ev.reliability_weight or 0.0),
                "is_verified": float(ev.reliability_weight or 0.0) >= 0.6 and ev.source_type != "course_completion",
            }
            for ev in recent_ev_rows
        ]

        recent_act_rows = (
            self.db.query(LearningActivity)
            .filter(LearningActivity.student_id == student.student_id)
            .order_by(LearningActivity.created_at.desc(), LearningActivity.activity_id.desc())
            .limit(5)
            .all()
        )
        recent_activities = [
            {
                "resource_id": a.resource_id,
                "activity_type": a.activity_type,
                "duration_minutes": float(a.duration_minutes or 0.0),
                "completed": bool(a.completed),
                "completion_percentage": float(a.completion_percentage or 0.0),
            }
            for a in recent_act_rows
        ]

        state_summary = {
            "student": {
                "student_id": student.student_id,
                "name": student.name,
                "branch": student.branch,
                "current_year": student.current_year,
                "current_semester": student.current_semester,
                "cgpa": student.cgpa,
                "target_goal": student.target_goal,
                "weekly_hours_available": student.weekly_hours_available,
            },
            "session_id": session_id,
            "academic_constraints": {
                "constraints": student.constraints or {},
                "preferences": prefs,
                "completed_courses": student.completed_courses or [],
            },
            "top_gaps": gaps[:6],
            "recent_evidence": recent_evidence,
            "recent_learning_activities": recent_activities,
            "active_plan_version": active_plan.version if active_plan else None,
            "active_plan": active_plan.plan_payload if active_plan else {},
            "relevant_resources": related_resources,
        }

        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "You are a personalised academic & learning buddy. Answer side questions or follow-ups "
                    "clearly using the student's actual state, explain why courses/resources are chosen, "
                    "state clearly when a request violates rules/constraints and offer the best valid option, "
                    "distinguish self-declared vs verified evidence and activity vs mastery, "
                    "and guide the student back to their next action.\n"
                    f"Persistent Student State:\n{json.dumps(state_summary, default=str)}"
                ),
            }
        ]
        for msg in history:
            messages.append({"role": msg.role, "content": msg.content})
        messages.append({"role": "user", "content": user_message})

        assistant_reply = self._call_llm(messages=messages, temperature=0.3, json_mode=False)

        self.db.add(
            ChatMessage(
                student_id=student.student_id,
                session_id=session_id,
                role="user",
                content=user_message,
            )
        )
        self.db.add(
            ChatMessage(
                student_id=student.student_id,
                session_id=session_id,
                role="assistant",
                content=assistant_reply,
            )
        )
        self.db.commit()

        return {"session_id": session_id, "reply": assistant_reply}

    def generate_diagnostic_questions(
        self,
        skill_id: str,
        skill_name: str,
        skill_description: str = "",
        difficulty: str = "intermediate",
        count: int = 3,
        topic_hint: str = "",
    ) -> list[dict[str, Any]]:
        """Generate structured MCQ diagnostic questions via LiteLLM (supports Gemini, OpenAI, etc.)."""
        system_prompt = (
            "You are an expert university assessment author. Generate accurate, unambiguous "
            "multiple-choice diagnostic questions to evaluate a student's conceptual mastery. "
            "Every question MUST have 4 distinct options and `correct_answer` MUST match one "
            "of the options verbatim. Return strictly valid JSON with schema: "
            '{"questions": [{"question_text": str, "options": [str, ...], '
            '"correct_answer": str, "explanation": str, "difficulty": str, "marks": number}]}.'
        )
        marks_default = {"beginner": 1.0, "intermediate": 2.0, "advanced": 3.0}.get(difficulty, 2.0)
        user_prompt = (
            f"Skill ID: {skill_id}\n"
            f"Skill Name: {skill_name}\n"
            f"Description: {skill_description or 'N/A'}\n"
            f"Difficulty: {difficulty}\n"
            f"Default Marks: {marks_default}\n"
            f"Count: {count}\n"
            + (f"Focus / Topic Hint: {topic_hint}\n" if topic_hint else "")
            + "Do not repeat trivial definitions for intermediate or advanced questions."
        )

        raw = self._call_llm(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.4,
            json_mode=True,
        )
        parsed = GeneratedDiagnosticBatch.model_validate_json(raw)

        validated: list[dict[str, Any]] = []
        allowed_diff = {"beginner", "intermediate", "advanced"}
        for q in parsed.questions:
            cleaned_options = [opt.strip() for opt in q.options if opt and opt.strip()]
            # Deduplicate preserving order
            unique_options = list(dict.fromkeys(cleaned_options))
            answer = q.correct_answer.strip()
            if len(unique_options) < 2 or answer not in unique_options:
                continue
            q_diff = q.difficulty.strip().lower()
            if q_diff not in allowed_diff:
                q_diff = difficulty if difficulty in allowed_diff else "intermediate"
            validated.append(
                {
                    "question_text": q.question_text.strip(),
                    "question_type": "mcq",
                    "options": unique_options,
                    "correct_answer": answer,
                    "explanation": q.explanation.strip() or None,
                    "difficulty": q_diff,
                    "marks": float(q.marks),
                }
            )
        if not validated:
            raise RuntimeError("LLM returned no valid MCQ questions matching option/answer rules.")
        return validated

    def generate_practice_exercises(
        self,
        skill_id: str,
        skill_name: str,
        skill_description: str = "",
        difficulty: str = "intermediate",
        question_type: str = "mcq",
        count: int = 3,
        topic_hint: str = "",
    ) -> list[dict[str, Any]]:
        """Generate structured MCQ or objective practice exercises via LiteLLM (no coding execution)."""
        qtype = question_type.strip().lower()
        if qtype not in {"mcq", "objective"}:
            raise ValueError("Only 'mcq' and 'objective' practice exercise types can be generated.")

        schema_desc = (
            '{"exercises": [{"title": str, "description": str, "difficulty": str, '
            '"question_type": "mcq"|"objective", '
            '"content": {"prompt": str, "options": [str, ...] (for mcq), "hint": str (optional), "explanation": str}, '
            '"expected_answer": str, "max_score": number, "estimated_minutes": int}]}'
        )
        system_prompt = (
            "You are an expert university instructor creating hands-on practice exercises. "
            "Do NOT generate arbitrary code-execution grading tasks. "
            "For 'mcq' exercises, `content.options` MUST have 4 distinct choices and `expected_answer` "
            "MUST match one option verbatim. For 'objective' exercises, `expected_answer` MUST be a short, "
            "unambiguous canonical answer (number, Big-O expression, or short phrase). "
            f"Return strictly valid JSON with schema: {schema_desc}."
        )
        user_prompt = (
            f"Skill ID: {skill_id}\n"
            f"Skill Name: {skill_name}\n"
            f"Description: {skill_description or 'N/A'}\n"
            f"Difficulty: {difficulty}\n"
            f"Exercise Type: {qtype}\n"
            f"Count: {count}\n"
            + (f"Focus / Topic Hint: {topic_hint}\n" if topic_hint else "")
        )

        raw = self._call_llm(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.4,
            json_mode=True,
        )
        parsed = GeneratedPracticeBatch.model_validate_json(raw)

        validated: list[dict[str, Any]] = []
        allowed_diff = {"beginner", "intermediate", "advanced"}
        for ex in parsed.exercises:
            ex_type = ex.question_type.strip().lower()
            if ex_type not in {"mcq", "objective"}:
                continue
            content = dict(ex.content or {})
            if not str(content.get("prompt") or "").strip():
                continue
            answer = ex.expected_answer.strip()
            if ex_type == "mcq":
                raw_opts = content.get("options") or []
                cleaned = list(dict.fromkeys(str(o).strip() for o in raw_opts if str(o).strip()))
                if len(cleaned) < 2 or answer not in cleaned:
                    continue
                content["options"] = cleaned

            ex_diff = ex.difficulty.strip().lower()
            if ex_diff not in allowed_diff:
                ex_diff = difficulty if difficulty in allowed_diff else "intermediate"

            validated.append(
                {
                    "title": ex.title.strip(),
                    "description": ex.description.strip(),
                    "difficulty": ex_diff,
                    "question_type": ex_type,
                    "content": content,
                    "expected_answer": answer,
                    "max_score": float(ex.max_score),
                    "estimated_minutes": int(ex.estimated_minutes),
                }
            )
        if not validated:
            raise RuntimeError("LLM returned no valid practice exercises matching schema rules.")
        return validated