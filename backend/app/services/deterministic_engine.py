from collections import defaultdict
from typing import Any
from sqlalchemy.orm import Session
from app.models.db_models import (
    AcademicRule,
    Course,
    CoursePrerequisite,
    CourseSkillMap,
    Student,
    StudentSkillEvidence,
)

GOAL_TARGET_SKILLS: dict[str, dict[str, float]] = {
    "SDE": {
        "prog_fund": 75.0,
        "dsa": 75.0,
        "dbms": 65.0,
        "os": 65.0,
        "discrete_math": 60.0,
    },
    "Higher_Studies": {
        "linear_algebra": 75.0,
        "probability_stats": 75.0,
        "research_methods": 70.0,
    },
    "UPSC": {
        "polity_economics": 70.0,
        "analytical_writing": 70.0,
    },
    "Startup": {
        "product_design": 65.0,
        "business_basics": 65.0,
    },
}

class DeterministicEngine:
    def __init__(self, db: Session):
        self.db = db

    def get_rules_map(self, branch: str | None = None) -> dict[str, float]:
        rules = self.db.query(AcademicRule).all()
        resolved: dict[str, float] = {
            "max_credits_per_sem": 24.0,
            "min_cgpa_minor": 7.5,
            "max_online_credits": 6.0,
        }
        for r in rules:
            if r.branch_scope in ("ALL", branch):
                resolved[r.rule_type] = float(r.threshold_value)
        return resolved
    
    def compute_skill_proficiencies(self, student_id: str) -> dict[str, dict[str, Any]]:
        
        # Returns {skill_id: {"score": float, "evidence_count": int, "max_reliability": float}}
        
        rows = (
            self.db.query(StudentSkillEvidence)
            .filter(StudentSkillEvidence.student_id == student_id)
            .all()
        )
        weighted_sums: dict[str, float] = defaultdict(float)
        weight_totals: dict[str, float] = defaultdict(float)
        counts: dict[str, int] = defaultdict(int)
        max_rel: dict[str, float] = defaultdict(float)

        for ev in rows:
            w = float(ev.reliability_weight if ev.reliability_weight is not None else 0.5)
            score = float(ev.proficiency_score)
            weighted_sums[ev.skill_id] += score * w
            weight_totals[ev.skill_id] += w
            counts[ev.skill_id] += 1
            if w > max_rel[ev.skill_id]:
                max_rel[ev.skill_id] = w

        result: dict[str, dict[str, Any]] = {}
        for skill_id, w_sum in weighted_sums.items():
            denom = weight_totals[skill_id] if weight_totals[skill_id] > 0 else 1.0
            result[skill_id] = {
                "score": round(w_sum / denom, 2),
                "evidence_count": counts[skill_id],
                "max_reliability": max_rel[skill_id],
            }
        return result
    
    def compute_skill_gaps(
        self,
        student: Student,
        proficiencies: dict[str, dict[str, Any]] | None = None,
    ) -> list[dict[str, Any]]:
        if proficiencies is None:
            proficiencies = self.compute_skill_proficiencies(student.student_id)

        goal_key = student.target_goal or "SDE"
        targets = GOAL_TARGET_SKILLS.get(goal_key, GOAL_TARGET_SKILLS["SDE"])

        gaps: list[dict[str, Any]] = []
        for skill_id, target_score in targets.items():
            entry = proficiencies.get(skill_id)
            current_score = entry["score"] if entry else 0.0
            gap = round(target_score - current_score, 2)
            if gap > 0:
                gaps.append(
                    {
                        "skill_id": skill_id,
                        "current_score": current_score,
                        "target_score": target_score,
                        "gap": gap,
                        "unverified": entry is None or entry["max_reliability"] < 0.6,
                    }
                )

        gaps.sort(key=lambda x: x["gap"], reverse=True)
        return gaps
    
    def get_eligible_courses(
        self,
        student: Student,
        completed_course_codes: list[str],
        target_semester: str | None = None,
    ) -> list[Course]:
        completed_set = set(completed_course_codes)
        rules = self.get_rules_map(student.branch)
        min_minor_cgpa = rules["min_cgpa_minor"]

        prereq_rows = self.db.query(CoursePrerequisite).all()
        prereqs_by_course: dict[str, set[str]] = defaultdict(set)
        for p in prereq_rows:
            prereqs_by_course[p.course_code].add(p.prereq_course_code)

        all_courses = self.db.query(Course).all()
        eligible: list[Course] = []

        for c in all_courses:
            if c.course_code in completed_set:
                continue
            if target_semester and c.semester_offered not in ("Both", None, target_semester):
                continue
            if (c.course_type or "").lower() == "minor" and float(student.cgpa or 0.0) < min_minor_cgpa:
                continue
            required_prereqs = prereqs_by_course.get(c.course_code, set())
            if not required_prereqs.issubset(completed_set):
                continue
            eligible.append(c)

        return eligible
    
    def validate_plan(
        self,
        student: Student,
        semester_courses: dict[str, list[str]],
        estimated_hours_per_week: float = 0.0,
    ) -> dict[str, Any]:
        """
        Validates {semester_label: [course_codes]} against credit caps,
        weekly hours, and excluded course pairs.
        """
        violations: list[str] = []
        rules = self.get_rules_map(student.branch)
        max_credits = rules["max_credits_per_sem"]

        courses_by_code = {c.course_code: c for c in self.db.query(Course).all()}
        prefs = student.preferences or {}
        excluded_pairs: list[list[str]] = prefs.get("excluded_pairs", [])

        for sem_label, codes in semester_courses.items():
            total_credits = sum(
                float(courses_by_code[code].credits or 0)
                for code in codes
                if code in courses_by_code
            )
            if total_credits > max_credits:
                violations.append(
                    f"{sem_label}: {total_credits} credits exceeds max limit of {max_credits}."
                )

            code_set = set(codes)
            for pair in excluded_pairs:
                if len(pair) == 2 and pair[0] in code_set and pair[1] in code_set:
                    violations.append(
                        f"{sem_label}: conflicting courses {pair[0]} and {pair[1]} scheduled together."
                    )

        if student.weekly_hours_available and estimated_hours_per_week > float(student.weekly_hours_available):
            violations.append(
                f"Estimated {estimated_hours_per_week} hrs/wk exceeds available {student.weekly_hours_available} hrs/wk."
            )

        return {
            "is_valid": len(violations) == 0,
            "violations": violations,
        }

    def get_course_skills(self, course_code: str) -> list[dict[str, str]]:
        mappings = (
            self.db.query(CourseSkillMap)
            .filter(CourseSkillMap.course_code == course_code)
            .all()
        )
        return [
            {"skill_id": m.skill_id, "coverage_level": m.coverage_level}
            for m in mappings
        ]