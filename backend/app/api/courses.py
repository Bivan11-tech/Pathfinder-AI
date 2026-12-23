from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_authorized_student
from app.models.db_models import Student
from app.services.course_service import CourseService

router = APIRouter(prefix="/api", tags=["Courses"])


@router.get("/courses")
def list_courses(
    q: str | None = Query(default=None),
    department: str | None = Query(default=None),
    course_type: str | None = Query(default=None),
    credits: int | None = Query(default=None, ge=0, le=30),
    semester: str | None = Query(default=None),
    skill_id: str | None = Query(default=None),
    sort_by: str = Query(default="course_code"),
    sort_order: str = Query(default="asc", pattern="^(asc|desc)$"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    return CourseService(db).list_courses(
        q=q,
        department=department,
        course_type=course_type,
        credits=credits,
        semester=semester,
        skill_id=skill_id,
        sort_by=sort_by,
        sort_order=sort_order,
        limit=limit,
        offset=offset,
    )


@router.get("/courses/{course_code}")
def get_course(course_code: str, db: Session = Depends(get_db)):
    return CourseService(db).get_course(course_code)


@router.get("/courses/{course_code}/skills")
def get_course_skills(course_code: str, db: Session = Depends(get_db)):
    return CourseService(db).get_course_skills(course_code)


@router.get("/students/{student_id}/eligible-courses")
def get_eligible_courses(
    target_semester: str | None = Query(default=None),
    student: Student = Depends(get_authorized_student),
    db: Session = Depends(get_db),
):
    return CourseService(db).get_eligible_courses_for_student(
        student=student,
        target_semester=target_semester,
    )
