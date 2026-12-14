import json
import os
from typing import Any, Optional
from litellm import completion, embedding
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.models.db_models import (
    ChatMessage,
    LearningPlan,
    LearningResource,
    Student,
    StudentSkillEvidence,
)
from app.services.deterministic_engine import DeterministicEngine

class PLannedItem(BaseModel):
    item_type: str = Field(description="institute_course | open_resource | exercise | milestone")
    code_or_id: str
    title: str
    credits: int = 0
    hours_per_week: float = 0.0
    rationale: str

class SemesterPlan(BaseModel):
    semester_label: str
    items: list[PLannedItem] = []

class GeneratedPlanPayload(BaseModel):
    goal_summary: str
    readiness_notes: str
    mismatches_and_tradeoffs: list[str] = []
    semesters: list[SemesterPlan] = []

class LLMOrchestrator:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)
        self.model = os.getenv("LLM_MODEL", "openai/gpt-4o-mini")
        self.api_key = os.getenv("LLM_API_KEY")
        self.api_base = os.getenv("LLM_API_BASE") or None
        self.embedding_model = os.getenv("EMBEDDING_MODEL", "text-embedding-3-small")

    def _call_llm(
            self,
            messages: list[dict[str, str]],
            temperature: float = 0.2,
            json_mode: bool = False,
            max_retries: int = 2,
    ) -> str:
        kwargs: dict[str, Any] = {
            "model":self.model,
            "messages": messages,
            "temperature": temperature,
            "timeout":45,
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
    
    def _build_student_context(self, student: Student) -> dict[str, Any]:
        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)
        eligible_courses = self.engine.get_eligible_courses(student)
        resources = self.db.query(LearningResource).limit(40).all()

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
                "preferences": student.preferences or {},
            },
            "skill_proficiencies": proficiencies,
            "skill_gaps": gaps,
            "eligible_courses": [
                {
                    "course_code": c.course_code,
                    "title": c.title,
                    "credits": c.credits,
                    "course_type": c.course_type,
                    "semester_offered": c.semester_offered,
                    "skills": self.engine.get_course_skills(c.course_code),
                }
                for c in eligible_courses
            ],
            "learning_resources": [
                {
                    "resource_id": r.resource_id,
                    "skill_id": r.skill_id,
                    "title": r.title,
                    "source_type": r.source_type,
                    "url": r.url,
                    "estimated_hours": r.estimated_hours,
                }
                for r in resources
            ],
        }
    
    def generate_validated_plan(
            self,
            student: Student,
            reason: str = "Initial personalized plan",
            extra_instruction: str = "",
            max_validation_attempts: int = 3,
    ) -> dict[str, Any]:
        ctx = self._build_student_context(student)
        system_prompt = (
            "You are an academic & skill planning engine for college students. "
            "Recommend ONLY institute courses from eligible_courses (citing exact course_code) "
            "and open resources/exercises/milestones aligned with skill_gaps and preferences. "
            "Do not assign already-mastered skills. Return strictly valid JSON matching the schema: "
            "{goal_summary, readiness_notes, mismatches_and_tradeoffs, semesters: "
            "[{semester_label, items: [{item_type, code_or_id, title, credits, hours_per_week, rationale}]}]}."
        )
        user_prompt = (
            f"Context:\n{json.dumps(ctx, default=str)}\n\n"
            f"Reason: {reason}\n"
            f"{extra_instruction}"
        )

        feedback = ""
        parsed_dict: dict[str, Any] = {}
        validation_result: dict[str, Any] = {"is_valid": False, "violations": []}

        for _ in range(max_validation_attempts):
            prompt_with_feedback = user_prompt if not feedback else f"{user_prompt}\n\nFix these violations:\n{feedback}"
            raw = self._call_llm(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": prompt_with_feedback},
                ],
                temperature=0.2,
                json_mode=True,
            )
            parsed = GeneratedPlanPayload.model_validate_json(raw)
            parsed_dict = parsed.model_dump()

        sem_courses: dict[str, list[str]]= {}
        total_hours = 0.0
        for sem in parsed.semesters:
            codes = [
                it.code_or_id
                for it in sem.items
                if it.item_type == "institute_course"
            ]
            sem_courses[sem.semester_label] = codes
            total_hours += sum(it.hours_per_week for it in sem.items)

            validation_result = self.engine.validate_plan(
                student=student,
                semester_courses=sem_courses,
                estimated_hours_per_week=total_hours,
            )
            if validation_result["is_valid"]:
                break
            feedback = "\n".join(validation_result.get("violations", []))

        self.db.query(LearningPlan).filter(
            LearningPlan.student_id == student.student_id,
            LearningPlan.is_active.is_(True),
        ).update({"is_active": False})

        latest = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id)
            .order_by(LearningPlan.version.desc())
            .first()
        )
        next_version = (latest.version + 1) if latest else 1

        new_plan = LearningPlan(
            student_id=student.student_id,
            version=next_version,
            is_active=True,
            plan_payload={
                **parsed_dict,
                "validation": validation_result,
                "gaps_snapshot": ctx["skill_gaps"],
            },
            created_reason=reason,
        )
        self.db.add(new_plan)
        self.db.commit()
        self.db.refresh(new_plan)

        return {
            "plan_id": new_plan.plan_id,
            "version": new_plan.version,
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
    
    def chat_turn(
            self, 
            student: Student, 
            session_id: str, 
            user_message: str
        ) -> dict[str, Any]:
        active_plan = (
            self.db.query(LearningPlan)
            .filter(LearningPlan.student_id == student.student_id, LearningPlan.is_active.is_(True))
            .first()
        )

        history = (
            self.db.query(ChatMessage)
            .filter(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.id.desc())
            .limit(8)
            .all()
        )
        history = list(reversed(history))

        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)
        
        state_summary = {
            "student_id": student.student_id,
            "goal": student.target_goal,
            "cgpa": student.cgpa,
            "weekly_hours": student.weekly_hours_available,
            "constraints": student.preferences or {},
            "top_gaps": gaps[:6],
            "active_plan_version": active_plan.version if active_plan else None,
            "active_plan": active_plan.plan_payload if active_plan else {},
        }

        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "You are a personalised academic & learning buddy. Answer side questions or follow-ups "
                    "clearly using the student's actual state, explain why courses/resources are chosen, "
                    "state clearly when a request violates rules/constraints and offer the best valid option, "
                    "and guide the student back to their next action.\n"
                    f"Persistent Student State:\n{json.dumps(state_summary, default=str)}"
                ),
            }
        ]
        for msg in history:
            messages.append({"role": msg.role, "content": msg.content})
        messages.append({"role": "user", "content": user_message})

        assistant_reply = self._call_llm(messages=messages, temperature=0.3, json_mode=False)

        self.db.add(ChatMessage(session_id=session_id, student_id=student.student_id, role="user", content=user_message))
        self.db.add(ChatMessage(session_id=session_id, student_id=student.student_id, role="assistant", content=assistant_reply))
        self.db.commit()

        return {"session_id": session_id, "reply": assistant_reply}