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
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.core.database import Base

EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "3072"))


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _gen_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


# STATIC / CATALOG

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
        cascade="all, delete-orphan",
    )
    skill_mappings = relationship(
        "CourseSkillMap",
        back_populates="course",
        cascade="all, delete-orphan",
    )


class CoursePrerequisite(Base):
    __tablename__ = "course_prerequisites"
    __table_args__ = (
        UniqueConstraint("course_code", "prereq_course_code", name="uq_course_prereq"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False, index=True)
    prereq_course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False, index=True)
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
    __table_args__ = (
        UniqueConstraint("course_code", "skill_id", name="uq_course_skill"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    course_code = Column(String(20), ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    coverage_level = Column(String(20), default="intermediate")

    course = relationship("Course", back_populates="skill_mappings")


class AcademicRule(Base):
    __tablename__ = "academic_rules"

    rule_id = Column(String(50), primary_key=True)
    rule_type = Column(String(50), nullable=False, index=True)
    branch_scope = Column(String(50), default="ALL")
    threshold_value = Column(Float, nullable=False)
    description = Column(Text, nullable=False)


class LearningResource(Base):
    __tablename__ = "learning_resources"

    resource_id = Column(String(50), primary_key=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    source_type = Column(String(50), nullable=False, index=True)
    url = Column(String(300), nullable=False)
    estimated_hours = Column(Float, default=5.0)
    difficulty = Column(String(20), default="beginner", index=True)
    embedding = Column(Vector(EMBEDDING_DIM), nullable=True)


class DiagnosticQuestion(Base):
    __tablename__ = "diagnostic_questions"

    question_id = Column(String(50), primary_key=True, index=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    question_text = Column(Text, nullable=False)
    question_type = Column(String(30), default="mcq", nullable=False)
    options = Column(JSON, nullable=False, default=list)
    correct_answer = Column(String(255), nullable=False)
    explanation = Column(Text, nullable=True)
    difficulty = Column(String(20), default="beginner", nullable=False, index=True)
    marks = Column(Float, default=1.0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class PracticeExercise(Base):
    __tablename__ = "practice_exercises"

    exercise_id = Column(String(50), primary_key=True, index=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    difficulty = Column(String(20), default="beginner", nullable=False, index=True)
    question_type = Column(String(30), default="mcq", nullable=False)
    content = Column(JSON, nullable=False, default=dict)
    expected_answer = Column(String(255), nullable=False)
    max_score = Column(Float, default=10.0, nullable=False)
    estimated_minutes = Column(Integer, default=10, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


# AUTH

class User(Base):
    __tablename__ = "users"

    user_id = Column(String(50), primary_key=True, index=True, default=lambda: _gen_id("usr"))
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


# DYNAMIC / STUDENT DATA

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
    diagnostic_attempts = relationship("DiagnosticAttempt", back_populates="student", cascade="all, delete-orphan")
    learning_activities = relationship("LearningActivity", back_populates="student", cascade="all, delete-orphan")
    practice_attempts = relationship("PracticeAttempt", back_populates="student", cascade="all, delete-orphan")
    feedback_entries = relationship("StudentFeedback", back_populates="student", cascade="all, delete-orphan")
    mastery_snapshots = relationship("SkillMasterySnapshot", back_populates="student", cascade="all, delete-orphan")
    chat_messages = relationship("ChatMessage", back_populates="student", cascade="all, delete-orphan")


class StudentSkillEvidence(Base):
    __tablename__ = "student_skill_evidence"
    __table_args__ = (
        Index("ix_evidence_student_skill", "student_id", "skill_id"),
    )

    evidence_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    proficiency_score = Column(Float, nullable=False)
    source_type = Column(String(50), nullable=False)
    reliability_weight = Column(Float, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    student = relationship("Student", back_populates="evidences")


class DiagnosticAttempt(Base):
    __tablename__ = "diagnostic_attempts"
    __table_args__ = (
        Index("ix_diagnostic_attempts_student_status", "student_id", "status"),
    )

    attempt_id = Column(String(50), primary_key=True, index=True, default=lambda: _gen_id("diag"))
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    started_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    total_score = Column(Float, nullable=True)
    status = Column(String(30), default="in_progress", nullable=False)

    student = relationship("Student", back_populates="diagnostic_attempts")
    responses = relationship("DiagnosticResponse", back_populates="attempt", cascade="all, delete-orphan")


class DiagnosticResponse(Base):
    __tablename__ = "diagnostic_responses"
    __table_args__ = (
        UniqueConstraint("attempt_id", "question_id", name="uq_diagnostic_response_attempt_question"),
    )

    response_id = Column(Integer, primary_key=True, autoincrement=True)
    attempt_id = Column(String(50), ForeignKey("diagnostic_attempts.attempt_id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(String(50), ForeignKey("diagnostic_questions.question_id", ondelete="CASCADE"), nullable=False, index=True)
    submitted_answer = Column(String(255), nullable=False)
    is_correct = Column(Boolean, nullable=False)
    score = Column(Float, nullable=False)
    time_taken_seconds = Column(Integer, nullable=True)

    attempt = relationship("DiagnosticAttempt", back_populates="responses")
    question = relationship("DiagnosticQuestion")


class LearningActivity(Base):
    __tablename__ = "learning_activities"
    __table_args__ = (
        Index("ix_learning_activities_student_created", "student_id", "created_at"),
    )

    activity_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    resource_id = Column(String(50), ForeignKey("learning_resources.resource_id", ondelete="CASCADE"), nullable=False, index=True)
    activity_type = Column(String(40), nullable=False)
    duration_minutes = Column(Float, default=0.0, nullable=False)
    completed = Column(Boolean, default=False, nullable=False)
    completion_percentage = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    student = relationship("Student", back_populates="learning_activities")
    resource = relationship("LearningResource")


class PracticeAttempt(Base):
    __tablename__ = "practice_attempts"
    __table_args__ = (
        UniqueConstraint("student_id", "exercise_id", "attempt_number", name="uq_practice_attempt_number"),
        Index("ix_practice_attempts_student_created", "student_id", "created_at"),
    )

    attempt_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id = Column(String(50), ForeignKey("practice_exercises.exercise_id", ondelete="CASCADE"), nullable=False, index=True)
    submitted_answer = Column(Text, nullable=False)
    score = Column(Float, nullable=False)
    feedback = Column(Text, nullable=True)
    attempt_number = Column(Integer, default=1, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    student = relationship("Student", back_populates="practice_attempts")
    exercise = relationship("PracticeExercise")


class StudentFeedback(Base):
    __tablename__ = "student_feedback"
    __table_args__ = (
        Index("ix_student_feedback_type_ref", "feedback_type", "reference_id"),
    )

    feedback_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    feedback_type = Column(String(40), nullable=False)
    reference_id = Column(String(100), nullable=False, index=True)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    student = relationship("Student", back_populates="feedback_entries")


class SkillMasterySnapshot(Base):
    __tablename__ = "skill_mastery_snapshots"
    __table_args__ = (
        Index("ix_mastery_snapshot_student_skill_time", "student_id", "skill_id", "created_at"),
    )

    snapshot_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(String(50), ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False, index=True)
    mastery_score = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    mastery_level = Column(String(30), nullable=False)
    evidence_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    student = relationship("Student", back_populates="mastery_snapshots")


class LearningPlan(Base):
    __tablename__ = "learning_plans"
    __table_args__ = (
        UniqueConstraint("student_id", "version", name="uq_learning_plan_student_version"),
        Index("ix_learning_plans_student_active", "student_id", "is_active"),
    )

    plan_id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    status = Column(String(30), default="active", server_default="active", nullable=False)
    plan_payload = Column(JSON, nullable=False)
    adaptation_metadata = Column(JSON, nullable=True)
    parent_version = Column(Integer, nullable=True)
    created_reason = Column(String(200), nullable=False)
    accepted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    student = relationship("Student", back_populates="plans")


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        Index("ix_chat_messages_student_session", "student_id", "session_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    student_id = Column(String(50), ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(String(100), nullable=False, default="default", server_default="default", index=True)
    role = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    student = relationship("Student", back_populates="chat_messages")
