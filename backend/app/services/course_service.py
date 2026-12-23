from collections import defaultdict
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session

from app.models.db_models import (
    Course,
    CoursePrerequisite,
    CourseSkillMap,
    Skill,
    Student,
)
from app.services.deterministic_engine import DeterministicEngine


def _extract_completed_codes(student: Student) -> list[str]:
    raw = student.completed_courses or []
    return [
        item["code"] if isinstance(item, dict) and "code" in item else str(item)
        for item in raw
    ]


class CourseService:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)

    def _load_metadata_maps(
        self, course_codes: list[str]
    ) -> tuple[dict[str, list[dict[str, str]]], dict[str, list[dict[str, Any]]]]:
        if not course_codes:
            return {}, {}

        prereqs: dict[str, list[dict[str, str]]] = defaultdict(list)
        for p in (
            self.db.query(CoursePrerequisite)
            .filter(CoursePrerequisite.course_code.in_(course_codes))
            .all()
        ):
            prereqs[p.course_code].append(
                {
                    "prereq_course_code": p.prereq_course_code,
                    "logic_group": p.logic_group or "AND",
                }
            )

        skills: dict[str, list[dict[str, Any]]] = defaultdict(list)
        rows = (
            self.db.query(CourseSkillMap, Skill)
            .join(Skill, CourseSkillMap.skill_id == Skill.skill_id)
            .filter(CourseSkillMap.course_code.in_(course_codes))
            .all()
        )
        for sm, skill in rows:
            skills[sm.course_code].append(
                {
                    "skill_id": skill.skill_id,
                    "name": skill.name,
                    "category": skill.category,
                    "coverage_level": sm.coverage_level,
                }
            )
        return prereqs, skills

    def _serialize_course(
        self,
        course: Course,
        prereqs: list[dict[str, str]],
        skills: list[dict[str, Any]],
    ) -> dict[str, Any]:
        return {
            "course_code": course.course_code,
            "title": course.title,
            "department": course.department,
            "credits": course.credits,
            "course_type": course.course_type,
            "mode": course.mode,
            "semester_offered": course.semester_offered,
            "syllabus_text": course.syllabus_text,
            "prerequisites": prereqs,
            "skills": skills,
        }

    def list_courses(
        self,
        q: str | None = None,
        department: str | None = None,
        course_type: str | None = None,
        credits: int | None = None,
        semester: str | None = None,
        skill_id: str | None = None,
        sort_by: str = "course_code",
        sort_order: str = "asc",
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(Course)

        if q and q.strip():
            pattern = f"%{q.strip()}%"
            query = query.filter(
                or_(
                    Course.course_code.ilike(pattern),
                    Course.title.ilike(pattern),
                )
            )
        if department:
            query = query.filter(Course.department.ilike(department.strip()))
        if course_type:
            query = query.filter(Course.course_type.ilike(course_type.strip()))
        if credits is not None:
            query = query.filter(Course.credits == credits)
        if semester:
            sem = semester.strip()
            query = query.filter(
                or_(Course.semester_offered.ilike(sem), Course.semester_offered == "Both")
            )
        if skill_id:
            query = query.join(CourseSkillMap, Course.course_code == CourseSkillMap.course_code).filter(
                CourseSkillMap.skill_id == skill_id.strip()
            )

        sort_columns = {
            "course_code": Course.course_code,
            "title": Course.title,
            "credits": Course.credits,
            "department": Course.department,
        }
        col = sort_columns.get(sort_by)
        if col is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid sort_by '{sort_by}'. Allowed: {', '.join(sort_columns.keys())}",
            )
        order_fn = desc if sort_order.lower() == "desc" else asc
        query = query.order_by(order_fn(col))

        total = query.count()
        courses = query.offset(offset).limit(limit).all()
        codes = [c.course_code for c in courses]
        prereqs_map, skills_map = self._load_metadata_maps(codes)

        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                self._serialize_course(c, prereqs_map.get(c.course_code, []), skills_map.get(c.course_code, []))
                for c in courses
            ],
        }

    def get_course(self, course_code: str) -> dict[str, Any]:
        course = self.db.query(Course).filter(Course.course_code == course_code).first()
        if not course:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Course '{course_code}' not found.",
            )
        prereqs_map, skills_map = self._load_metadata_maps([course.course_code])
        return self._serialize_course(
            course,
            prereqs_map.get(course.course_code, []),
            skills_map.get(course.course_code, []),
        )

    def get_course_skills(self, course_code: str) -> dict[str, Any]:
        course = self.db.query(Course).filter(Course.course_code == course_code).first()
        if not course:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Course '{course_code}' not found.",
            )
        _, skills_map = self._load_metadata_maps([course.course_code])
        return {
            "course_code": course.course_code,
            "title": course.title,
            "skills": skills_map.get(course.course_code, []),
        }

    def get_eligible_courses_for_student(
        self,
        student: Student,
        target_semester: str | None = None,
    ) -> dict[str, Any]:
        completed_codes = _extract_completed_codes(student)
        eligible = self.engine.get_eligible_courses(
            student=student,
            completed_course_codes=completed_codes,
            target_semester=target_semester,
        )
        codes = [c.course_code for c in eligible]
        prereqs_map, skills_map = self._load_metadata_maps(codes)
        return {
            "student_id": student.student_id,
            "target_semester": target_semester,
            "completed_course_codes": completed_codes,
            "total": len(eligible),
            "items": [
                self._serialize_course(c, prereqs_map.get(c.course_code, []), skills_map.get(c.course_code, []))
                for c in eligible
            ],
        }
