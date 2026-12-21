import os
import uuid
from datetime import datetime, timezone
from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from app.core.database import Base

EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "3072"))


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


# STATIC

class Course(Base):
    __tablename__ = "courses"

    course_code = Column(String(20), primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    department = Column(String(100), nullable=False)
    credits = Column(Integer, nullable=False)
    course_type = Column(String(50), nullable=False)
    mode = Column(String(20), default="Offline")
    syllabus_text = Column(Text, nullable=False)
    embedding = Column(Vector(EMBEDDING_DIM), nullable=True)
    semester_offered = Column(String(20), nullable=True)

    prerequisites = relationship(
        "CoursePrerequisite",
        foreign_keys="CoursePrerequisite.course_code",
        back_populates="course",
    )
    skill_mappings = relationship("CourseSkillMap", back_populates="course")


class CoursePrerequisite(Base):
    __tablename__ = "course_prerequisites"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False)
    prereq_course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False)
    logic_group = Column(String(10), default="AND")

    course = relationship("Course", foreign_keys=[course_code], back_populates="prerequisites")


class Skill(Base):
    __tablename__ = "skills"

    skill_id = Column(String(50), primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    category = Column(String(50), nullable=False)
    description = Column(Text, nullable=True)


class CourseSkillMap(Base):
    __tablename__ = "course_skill_map"

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False)
    coverage_level = Column(String(20), default="intermediate")

    course = relationship("Course", back_populates="skill_mappings")


class AcademicRule(Base):
    __tablename__ = "academic_rules"

    rule_id = Column(String(50), primary_key=True)
    rule_type = Column(String(50), nullable=False)
    branch_scope = Column(String(50), default="ALL")
    threshold_value = Column(Float, nullable=False)
    description = Column(Text, nullable=False)


class LearningResource(Base):
    __tablename__ = "learning_resources"

    resource_id = Column(String(50), primary_key=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    source_type = Column(String(50), nullable=False)
    url = Column(String(300), nullable=False)
    estimated_hours = Column(Float, default=5.0)
    difficulty = Column(String(20), default="beginner")
    embedding = Column(Vector(EMBEDDING_DIM), nullable=True)


# DYNAMIC

class User(Base):
    __tablename__ = "users"

    user_id = Column(String(50), primary_key=True, index=True, default=lambda: f"usr_{uuid.uuid4().hex[:16]}")
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="student")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    student = relationship("Student", back_populates="user", uselist=False)
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(50), ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True)
    token_jti = Column(String(64), unique=True, nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked = Column(Boolean, nullable=False, default=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="refresh_tokens")


class Student(Base):
    __tablename__ = "students"

    student_id = Column(String(50), primary_key=True, index=True)
    user_id = Column(String(50), ForeignKey("users.user_id", ondelete="SET NULL"), unique=True, nullable=True, index=True)
    name = Column(String(100), nullable=False)
    branch = Column(String(50), nullable=False)
    current_year = Column(Integer, nullable=False)
    current_semester = Column(Integer, nullable=False)
    cgpa = Column(Float, nullable=False)
    completed_courses = Column(JSON, default=list)
    target_goal = Column(String(100), nullable=False)
    declared_interests = Column(JSON, default=list)
    weekly_hours_available = Column(Float, default=10.0)
    constraints = Column(JSON, default=dict)
    preferences = Column(JSON, default=dict)

    user = relationship("User", back_populates="student")
    evidences = relationship("StudentSkillEvidence", back_populates="student", cascade="all, delete-orphan")
    plans = relationship("LearningPlan", back_populates="student", cascade="all, delete-orphan")


class StudentSkillEvidence(Base):
    __tablename__ = "student_skill_evidence"

    evidence_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False)
    proficiency_score = Column(Float, nullable=False)
    source_type = Column(String(50), nullable=False)
    reliability_weight = Column(Float, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    student = relationship("Student", back_populates="evidences")


class LearningPlan(Base):
    __tablename__ = "learning_plans"

    plan_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    version = Column(Integer, default=1)
    is_active = Column(Boolean, default=True)
    plan_payload = Column(JSON, nullable=False)
    created_reason = Column(String(200), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    student = relationship("Student", back_populates="plans")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)