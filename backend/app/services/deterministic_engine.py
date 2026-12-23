import re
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


def _extract_completed_codes(student: Student | None, explicit_codes: list[str] | None = None) -> set[str]:
    if explicit_codes is not None:
        return set(explicit_codes)
    if not student:
        return set()
    raw = student.completed_courses or []
    return {
        item["code"] if isinstance(item, dict) and "code" in item else str(item)
        for item in raw
    }


def _infer_semester_parity(semester_label: str) -> str | None:
    """Infer 'Odd' or 'Even' from labels like 'Semester 5', 'Odd Sem', or 'Even'."""
    lowered = semester_label.strip().lower()
    if "odd" in lowered:
        return "Odd"
    if "even" in lowered:
        return "Even"
    match = re.search(r"(\d+)", lowered)
    if match:
        num = int(match.group(1))
        if num > 0:
            return "Odd" if num % 2 == 1 else "Even"
    return None


def _prerequisites_satisfied(prereq_rows: list[CoursePrerequisite], completed_set: set[str]) -> tuple[bool, list[str]]:
    if not prereq_rows:
        return True, []
    and_codes = [p.prereq_course_code for p in prereq_rows if (p.logic_group or "AND").upper() != "OR"]
    or_codes = [p.prereq_course_code for p in prereq_rows if (p.logic_group or "AND").upper() == "OR"]

    missing: list[str] = [code for code in and_codes if code not in completed_set]
    if or_codes and not any(code in completed_set for code in or_codes):
        missing.append(f"one of ({', '.join(or_codes)})")
    return len(missing) == 0, missing


def _collect_excluded_pairs(student: Student) -> list[list[str]]:
    prefs = student.preferences or {}
    constraints = student.constraints or {}
    pairs: list[list[str]] = []
    for source in (prefs.get("excluded_pairs"), constraints.get("excluded_pairs")):
        if isinstance(source, list):
            for pair in source:
                if isinstance(pair, (list, tuple)) and len(pair) == 2:
                    normalized = [str(pair[0]), str(pair[1])]
                    if normalized not in pairs:
                        pairs.append(normalized)
    return pairs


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
            if ev.source_type == "course_completion":
                continue
            w = float(ev.reliability_weight if ev.reliability_weight is not None else 0.5)
            if w <= 0:
                continue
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
        prereqs_by_course: dict[str, list[CoursePrerequisite]] = defaultdict(list)
        for p in prereq_rows:
            prereqs_by_course[p.course_code].append(p)

        all_courses = self.db.query(Course).all()
        eligible: list[Course] = []

        for c in all_courses:
            if c.course_code in completed_set:
                continue
            if target_semester and c.semester_offered not in ("Both", None, target_semester):
                continue
            if (c.course_type or "").lower() == "minor" and float(student.cgpa or 0.0) < min_minor_cgpa:
                continue
            ok, _ = _prerequisites_satisfied(prereqs_by_course.get(c.course_code, []), completed_set)
            if not ok:
                continue
            eligible.append(c)

        return eligible

    def validate_plan(
        self,
        student: Student,
        semester_courses: dict[str, list[str]],
        estimated_hours_per_week: float = 0.0,
        semester_hours: dict[str, float] | None = None,
        semester_items: dict[str, list[dict[str, Any]]] | None = None,
        mastered_skill_ids: set[str] | None = None,
    ) -> dict[str, Any]:
        """
        Deterministically validate {semester_label: [course_codes]} against:
        unknown courses, completed courses, prerequisites (AND/OR), semester offerings,
        minor CGPA eligibility, credit caps, online credit cap, excluded pairs,
        weekly workload limits, and already-mastered content warnings.
        """
        errors: list[dict[str, str]] = []
        warnings: list[dict[str, str]] = []

        def _err(code: str, sem: str | None, msg: str) -> None:
            errors.append({"code": code, "semester": sem or "ALL", "message": msg})

        def _warn(code: str, sem: str | None, msg: str) -> None:
            warnings.append({"code": code, "semester": sem or "ALL", "message": msg})

        rules = self.get_rules_map(student.branch)
        max_credits = rules["max_credits_per_sem"]
        min_minor_cgpa = rules["min_cgpa_minor"]
        max_online_credits = rules["max_online_credits"]

        courses_by_code = {c.course_code: c for c in self.db.query(Course).all()}
        prereqs_by_course: dict[str, list[CoursePrerequisite]] = defaultdict(list)
        for p in self.db.query(CoursePrerequisite).all():
            prereqs_by_course[p.course_code].append(p)

        completed_set = _extract_completed_codes(student)
        excluded_pairs = _collect_excluded_pairs(student)
        total_online_credits = 0.0
        scheduled_so_far: set[str] = set()

        for sem_label, codes in semester_courses.items():
            total_credits = 0.0
            code_set = set(codes)
            sem_parity = _infer_semester_parity(sem_label)

            # Duplicate course in same semester check
            if len(codes) != len(code_set):
                _warn(
                    "duplicate_course",
                    sem_label,
                    f"{sem_label}: duplicate course code listed more than once.",
                )

            for code in code_set:
                course = courses_by_code.get(code)
                if course is None:
                    _err(
                        "unknown_course",
                        sem_label,
                        f"{sem_label}: course '{code}' does not exist in the institute catalog.",
                    )
                    continue

                if code in completed_set:
                    _err(
                        "already_completed",
                        sem_label,
                        f"{sem_label}: course '{code}' has already been completed.",
                    )

                if course.semester_offered not in ("Both", None) and sem_parity and course.semester_offered != sem_parity:
                    _err(
                        "semester_unavailable",
                        sem_label,
                        f"{sem_label}: course '{code}' is only offered in '{course.semester_offered}' semester.",
                    )

                if (course.course_type or "").lower() == "minor" and float(student.cgpa or 0.0) < min_minor_cgpa:
                    _err(
                        "cgpa_ineligible",
                        sem_label,
                        f"{sem_label}: course '{code}' (Minor) requires CGPA >= {min_minor_cgpa}, current is {student.cgpa}.",
                    )

                prereq_ok, missing = _prerequisites_satisfied(
                    prereqs_by_course.get(code, []),
                    completed_set | scheduled_so_far,
                )
                if not prereq_ok:
                    _err(
                        "missing_prerequisite",
                        sem_label,
                        f"{sem_label}: course '{code}' is missing prerequisite(s): {', '.join(missing)}.",
                    )

                credits_val = float(course.credits or 0)
                total_credits += credits_val
                if (course.mode or "").lower() == "online":
                    total_online_credits += credits_val

            if total_credits > max_credits:
                _err(
                    "max_credits_exceeded",
                    sem_label,
                    f"{sem_label}: {total_credits} credits exceeds max limit of {max_credits}.",
                )

            for pair in excluded_pairs:
                if pair[0] in code_set and pair[1] in code_set:
                    _err(
                        "excluded_pair_conflict",
                        sem_label,
                        f"{sem_label}: conflicting courses {pair[0]} and {pair[1]} scheduled together.",
                    )

            scheduled_so_far.update(code_set)

            # Check per-semester workload when provided
            if semester_hours is not None and sem_label in semester_hours:
                sem_hrs = float(semester_hours[sem_label])
                if student.weekly_hours_available and sem_hrs > float(student.weekly_hours_available):
                    _err(
                        "weekly_hours_exceeded",
                        sem_label,
                        f"{sem_label}: estimated {sem_hrs} hrs/wk exceeds available {student.weekly_hours_available} hrs/wk.",
                    )

            # Warn on already-mastered skills assigned in semester items
            if mastered_skill_ids and semester_items and sem_label in semester_items:
                for it in semester_items[sem_label]:
                    skill_addr = it.get("skill_addressed")
                    if skill_addr and skill_addr in mastered_skill_ids:
                        _warn(
                            "already_mastered_skill",
                            sem_label,
                            f"{sem_label}: item '{it.get('code_or_id')}' targets already-mastered skill '{skill_addr}'.",
                        )

        if total_online_credits > max_online_credits:
            _err(
                "max_online_credits_exceeded",
                "ALL",
                f"Total online credits ({total_online_credits}) exceeds max transferable cap of {max_online_credits}.",
            )

        # Fallback combined check if caller did not supply per-semester hours
        if semester_hours is None:
            if student.weekly_hours_available and estimated_hours_per_week > float(student.weekly_hours_available):
                _err(
                    "weekly_hours_exceeded",
                    "ALL",
                    f"Estimated {estimated_hours_per_week} hrs/wk exceeds available {student.weekly_hours_available} hrs/wk.",
                )

        violations = [e["message"] for e in errors]
        return {
            "is_valid": len(errors) == 0,
            "violations": violations,
            "errors": errors,
            "warnings": warnings,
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
