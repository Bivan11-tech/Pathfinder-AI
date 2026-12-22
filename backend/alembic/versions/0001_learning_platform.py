"""Create and safely extend PathfinderAI learning platform schema.

Revision ID: 0001_learning_platform
Revises:
Create Date: 2026-12-22 00:59:30
"""
import os
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector

revision: str = "0001_learning_platform"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "3072"))


def _table_names(bind) -> set[str]:
    return set(sa.inspect(bind).get_table_names())


def _column_names(bind, table: str) -> set[str]:
    return {col["name"] for col in sa.inspect(bind).get_columns(table)}


def _index_names(bind, table: str) -> set[str]:
    return {idx["name"] for idx in sa.inspect(bind).get_indexes(table)}


def _unique_names(bind, table: str) -> set[str]:
    return {uc["name"] for uc in sa.inspect(bind).get_unique_constraints(table) if uc.get("name")}


def _ensure_index(bind, table: str, name: str, columns: list[str], unique: bool = False) -> None:
    if name not in _index_names(bind, table):
        op.create_index(name, table, columns, unique=unique)


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"
    is_sqlite = bind.dialect.name == "sqlite"

    if is_postgres:
        op.execute(sa.text("CREATE EXTENSION IF NOT EXISTS vector"))

    existing = _table_names(bind)

    # --- Original base tables (created only if absent, preserving legacy data) ---

    if "courses" not in existing:
        op.create_table(
            "courses",
            sa.Column("course_code", sa.String(20), primary_key=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("department", sa.String(100), nullable=False),
            sa.Column("credits", sa.Integer(), nullable=False),
            sa.Column("course_type", sa.String(50), nullable=False),
            sa.Column("mode", sa.String(20), server_default="Offline"),
            sa.Column("syllabus_text", sa.Text(), nullable=False),
            sa.Column("embedding", Vector(EMBEDDING_DIM), nullable=True),
            sa.Column("semester_offered", sa.String(20), nullable=True),
        )
        _ensure_index(bind, "courses", "ix_courses_course_code", ["course_code"])

    if "skills" not in existing:
        op.create_table(
            "skills",
            sa.Column("skill_id", sa.String(50), primary_key=True),
            sa.Column("name", sa.String(100), nullable=False),
            sa.Column("category", sa.String(50), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
        )
        _ensure_index(bind, "skills", "ix_skills_skill_id", ["skill_id"])

    if "academic_rules" not in existing:
        op.create_table(
            "academic_rules",
            sa.Column("rule_id", sa.String(50), primary_key=True),
            sa.Column("rule_type", sa.String(50), nullable=False),
            sa.Column("branch_scope", sa.String(50), server_default="ALL"),
            sa.Column("threshold_value", sa.Float(), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
        )
        _ensure_index(bind, "academic_rules", "ix_academic_rules_rule_type", ["rule_type"])

    if "course_prerequisites" not in existing:
        op.create_table(
            "course_prerequisites",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("course_code", sa.String(20), sa.ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False),
            sa.Column("prereq_course_code", sa.String(20), sa.ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False),
            sa.Column("logic_group", sa.String(10), server_default="AND"),
            sa.UniqueConstraint("course_code", "prereq_course_code", name="uq_course_prereq"),
        )
    else:
        if "uq_course_prereq" not in _unique_names(bind, "course_prerequisites"):
            with op.batch_alter_table("course_prerequisites") as batch_op:
                batch_op.create_unique_constraint("uq_course_prereq", ["course_code", "prereq_course_code"])
    _ensure_index(bind, "course_prerequisites", "ix_course_prerequisites_course_code", ["course_code"])
    _ensure_index(bind, "course_prerequisites", "ix_course_prerequisites_prereq_course_code", ["prereq_course_code"])

    if "course_skill_map" not in existing:
        op.create_table(
            "course_skill_map",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("course_code", sa.String(20), sa.ForeignKey("courses.course_code", ondelete="CASCADE"), nullable=False),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("coverage_level", sa.String(20), server_default="intermediate"),
            sa.UniqueConstraint("course_code", "skill_id", name="uq_course_skill"),
        )
    else:
        if "uq_course_skill" not in _unique_names(bind, "course_skill_map"):
            with op.batch_alter_table("course_skill_map") as batch_op:
                batch_op.create_unique_constraint("uq_course_skill", ["course_code", "skill_id"])
    _ensure_index(bind, "course_skill_map", "ix_course_skill_map_course_code", ["course_code"])
    _ensure_index(bind, "course_skill_map", "ix_course_skill_map_skill_id", ["skill_id"])

    if "learning_resources" not in existing:
        op.create_table(
            "learning_resources",
            sa.Column("resource_id", sa.String(50), primary_key=True),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("source_type", sa.String(50), nullable=False),
            sa.Column("url", sa.String(300), nullable=False),
            sa.Column("estimated_hours", sa.Float(), server_default="5.0"),
            sa.Column("difficulty", sa.String(20), server_default="beginner"),
            sa.Column("embedding", Vector(EMBEDDING_DIM), nullable=True),
        )
    _ensure_index(bind, "learning_resources", "ix_learning_resources_skill_id", ["skill_id"])
    _ensure_index(bind, "learning_resources", "ix_learning_resources_source_type", ["source_type"])
    _ensure_index(bind, "learning_resources", "ix_learning_resources_difficulty", ["difficulty"])

    # --- Auth tables ---

    if "users" not in existing:
        op.create_table(
            "users",
            sa.Column("user_id", sa.String(50), primary_key=True),
            sa.Column("email", sa.String(255), nullable=False),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column("role", sa.String(20), nullable=False, server_default="student"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "users", "ix_users_user_id", ["user_id"])
        _ensure_index(bind, "users", "ix_users_email", ["email"], unique=True)

    if "refresh_tokens" not in existing:
        op.create_table(
            "refresh_tokens",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("user_id", sa.String(50), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_jti", sa.String(64), nullable=False),
            sa.Column("token_hash", sa.String(64), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("token_hash", name="uq_refresh_tokens_token_hash"),
        )
        _ensure_index(bind, "refresh_tokens", "ix_refresh_tokens_user_id", ["user_id"])
        _ensure_index(bind, "refresh_tokens", "ix_refresh_tokens_token_jti", ["token_jti"], unique=True)

    # --- Students (extend safely with nullable unique user_id FK) ---

    if "students" not in existing:
        op.create_table(
            "students",
            sa.Column("student_id", sa.String(50), primary_key=True),
            sa.Column("user_id", sa.String(50), sa.ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True),
            sa.Column("name", sa.String(100), nullable=False),
            sa.Column("branch", sa.String(50), nullable=False),
            sa.Column("current_year", sa.Integer(), nullable=False),
            sa.Column("current_semester", sa.Integer(), nullable=False),
            sa.Column("cgpa", sa.Float(), nullable=False),
            sa.Column("completed_courses", sa.JSON(), nullable=True),
            sa.Column("target_goal", sa.String(100), nullable=False),
            sa.Column("declared_interests", sa.JSON(), nullable=True),
            sa.Column("weekly_hours_available", sa.Float(), server_default="10.0"),
            sa.Column("constraints", sa.JSON(), nullable=True),
            sa.Column("preferences", sa.JSON(), nullable=True),
        )
        _ensure_index(bind, "students", "ix_students_student_id", ["student_id"])
        _ensure_index(bind, "students", "ix_students_user_id", ["user_id"], unique=True)
    else:
        student_cols = _column_names(bind, "students")
        if "user_id" not in student_cols:
            with op.batch_alter_table("students") as batch_op:
                batch_op.add_column(sa.Column("user_id", sa.String(50), nullable=True))
                batch_op.create_foreign_key(
                    "fk_students_user_id_users",
                    "users",
                    ["user_id"],
                    ["user_id"],
                    ondelete="SET NULL",
                )
        _ensure_index(bind, "students", "ix_students_user_id", ["user_id"], unique=True)

    if "student_skill_evidence" not in existing:
        op.create_table(
            "student_skill_evidence",
            sa.Column("evidence_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("proficiency_score", sa.Float(), nullable=False),
            sa.Column("source_type", sa.String(50), nullable=False),
            sa.Column("reliability_weight", sa.Float(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )
    _ensure_index(bind, "student_skill_evidence", "ix_student_skill_evidence_student_id", ["student_id"])
    _ensure_index(bind, "student_skill_evidence", "ix_student_skill_evidence_skill_id", ["skill_id"])
    _ensure_index(bind, "student_skill_evidence", "ix_evidence_student_skill", ["student_id", "skill_id"])

    # --- Learning Plans (extend safely with versioning & adaptation fields) ---

    if "learning_plans" not in existing:
        op.create_table(
            "learning_plans",
            sa.Column("plan_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("status", sa.String(30), nullable=False, server_default="active"),
            sa.Column("plan_payload", sa.JSON(), nullable=False),
            sa.Column("adaptation_metadata", sa.JSON(), nullable=True),
            sa.Column("parent_version", sa.Integer(), nullable=True),
            sa.Column("created_reason", sa.String(200), nullable=False),
            sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("student_id", "version", name="uq_learning_plan_student_version"),
        )
    else:
        plan_cols = _column_names(bind, "learning_plans")
        with op.batch_alter_table("learning_plans") as batch_op:
            if "status" not in plan_cols:
                batch_op.add_column(sa.Column("status", sa.String(30), nullable=True))
            if "adaptation_metadata" not in plan_cols:
                batch_op.add_column(sa.Column("adaptation_metadata", sa.JSON(), nullable=True))
            if "parent_version" not in plan_cols:
                batch_op.add_column(sa.Column("parent_version", sa.Integer(), nullable=True))
            if "accepted_at" not in plan_cols:
                batch_op.add_column(sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True))
            if "updated_at" not in plan_cols:
                batch_op.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

        # Backfill updated_at and status for legacy rows
        op.execute(sa.text("UPDATE learning_plans SET updated_at = COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)"))
        op.execute(
            sa.text(
                "UPDATE learning_plans SET status = CASE WHEN is_active THEN 'active' ELSE 'superseded' END "
                "WHERE status IS NULL OR status = ''"
            )
            if is_postgres
            else sa.text(
                "UPDATE learning_plans SET status = CASE WHEN is_active = 1 THEN 'active' ELSE 'superseded' END "
                "WHERE status IS NULL OR status = ''"
            )
        )
        if "status" not in plan_cols or "updated_at" not in plan_cols:
            with op.batch_alter_table("learning_plans") as batch_op:
                if "status" not in plan_cols:
                    batch_op.alter_column(
                        "status",
                        existing_type=sa.String(30),
                        nullable=False,
                        server_default="active",
                    )
                if "updated_at" not in plan_cols:
                    batch_op.alter_column("updated_at", existing_type=sa.DateTime(timezone=True), nullable=False)
        if "uq_learning_plan_student_version" not in _unique_names(bind, "learning_plans"):
            with op.batch_alter_table("learning_plans") as batch_op:
                batch_op.create_unique_constraint("uq_learning_plan_student_version", ["student_id", "version"])

    _ensure_index(bind, "learning_plans", "ix_learning_plans_student_id", ["student_id"])
    _ensure_index(bind, "learning_plans", "ix_learning_plans_student_active", ["student_id", "is_active"])

    # --- Chat Messages (extend safely with backfilled session_id) ---

    if "chat_messages" not in existing:
        op.create_table(
            "chat_messages",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("session_id", sa.String(100), nullable=False, server_default="default"),
            sa.Column("role", sa.String(20), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    else:
        chat_cols = _column_names(bind, "chat_messages")
        if "session_id" not in chat_cols:
            with op.batch_alter_table("chat_messages") as batch_op:
                batch_op.add_column(sa.Column("session_id", sa.String(100), nullable=True))
            # Backfill legacy chat rows per student so existing history is preserved cleanly
            concat_expr = "'session_' || student_id" if (is_sqlite or is_postgres) else "CONCAT('session_', student_id)"
            op.execute(sa.text(f"UPDATE chat_messages SET session_id = {concat_expr} WHERE session_id IS NULL"))
            with op.batch_alter_table("chat_messages") as batch_op:
                batch_op.alter_column(
                    "session_id",
                    existing_type=sa.String(100),
                    nullable=False,
                    server_default="default",
                )
    _ensure_index(bind, "chat_messages", "ix_chat_messages_student_id", ["student_id"])
    _ensure_index(bind, "chat_messages", "ix_chat_messages_session_id", ["session_id"])
    _ensure_index(bind, "chat_messages", "ix_chat_messages_student_session", ["student_id", "session_id"])

    # --- New Phase 3 domain tables ---

    if "diagnostic_questions" not in existing:
        op.create_table(
            "diagnostic_questions",
            sa.Column("question_id", sa.String(50), primary_key=True),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("question_text", sa.Text(), nullable=False),
            sa.Column("question_type", sa.String(30), nullable=False, server_default="mcq"),
            sa.Column("options", sa.JSON(), nullable=False),
            sa.Column("correct_answer", sa.String(255), nullable=False),
            sa.Column("explanation", sa.Text(), nullable=True),
            sa.Column("difficulty", sa.String(20), nullable=False, server_default="beginner"),
            sa.Column("marks", sa.Float(), nullable=False, server_default="1.0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "diagnostic_questions", "ix_diagnostic_questions_question_id", ["question_id"])
        _ensure_index(bind, "diagnostic_questions", "ix_diagnostic_questions_skill_id", ["skill_id"])
        _ensure_index(bind, "diagnostic_questions", "ix_diagnostic_questions_difficulty", ["difficulty"])
        _ensure_index(bind, "diagnostic_questions", "ix_diagnostic_questions_is_active", ["is_active"])

    if "diagnostic_attempts" not in existing:
        op.create_table(
            "diagnostic_attempts",
            sa.Column("attempt_id", sa.String(50), primary_key=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("total_score", sa.Float(), nullable=True),
            sa.Column("status", sa.String(30), nullable=False, server_default="in_progress"),
        )
        _ensure_index(bind, "diagnostic_attempts", "ix_diagnostic_attempts_attempt_id", ["attempt_id"])
        _ensure_index(bind, "diagnostic_attempts", "ix_diagnostic_attempts_student_id", ["student_id"])
        _ensure_index(bind, "diagnostic_attempts", "ix_diagnostic_attempts_student_status", ["student_id", "status"])

    if "diagnostic_responses" not in existing:
        op.create_table(
            "diagnostic_responses",
            sa.Column("response_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("attempt_id", sa.String(50), sa.ForeignKey("diagnostic_attempts.attempt_id", ondelete="CASCADE"), nullable=False),
            sa.Column("question_id", sa.String(50), sa.ForeignKey("diagnostic_questions.question_id", ondelete="CASCADE"), nullable=False),
            sa.Column("submitted_answer", sa.String(255), nullable=False),
            sa.Column("is_correct", sa.Boolean(), nullable=False),
            sa.Column("score", sa.Float(), nullable=False),
            sa.Column("time_taken_seconds", sa.Integer(), nullable=True),
            sa.UniqueConstraint("attempt_id", "question_id", name="uq_diagnostic_response_attempt_question"),
        )
        _ensure_index(bind, "diagnostic_responses", "ix_diagnostic_responses_attempt_id", ["attempt_id"])
        _ensure_index(bind, "diagnostic_responses", "ix_diagnostic_responses_question_id", ["question_id"])

    if "learning_activities" not in existing:
        op.create_table(
            "learning_activities",
            sa.Column("activity_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("resource_id", sa.String(50), sa.ForeignKey("learning_resources.resource_id", ondelete="CASCADE"), nullable=False),
            sa.Column("activity_type", sa.String(40), nullable=False),
            sa.Column("duration_minutes", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("completion_percentage", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "learning_activities", "ix_learning_activities_student_id", ["student_id"])
        _ensure_index(bind, "learning_activities", "ix_learning_activities_resource_id", ["resource_id"])
        _ensure_index(bind, "learning_activities", "ix_learning_activities_student_created", ["student_id", "created_at"])

    if "practice_exercises" not in existing:
        op.create_table(
            "practice_exercises",
            sa.Column("exercise_id", sa.String(50), primary_key=True),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("difficulty", sa.String(20), nullable=False, server_default="beginner"),
            sa.Column("question_type", sa.String(30), nullable=False, server_default="mcq"),
            sa.Column("content", sa.JSON(), nullable=False),
            sa.Column("expected_answer", sa.String(255), nullable=False),
            sa.Column("max_score", sa.Float(), nullable=False, server_default="10.0"),
            sa.Column("estimated_minutes", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "practice_exercises", "ix_practice_exercises_exercise_id", ["exercise_id"])
        _ensure_index(bind, "practice_exercises", "ix_practice_exercises_skill_id", ["skill_id"])
        _ensure_index(bind, "practice_exercises", "ix_practice_exercises_difficulty", ["difficulty"])
        _ensure_index(bind, "practice_exercises", "ix_practice_exercises_is_active", ["is_active"])

    if "practice_attempts" not in existing:
        op.create_table(
            "practice_attempts",
            sa.Column("attempt_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("exercise_id", sa.String(50), sa.ForeignKey("practice_exercises.exercise_id", ondelete="CASCADE"), nullable=False),
            sa.Column("submitted_answer", sa.Text(), nullable=False),
            sa.Column("score", sa.Float(), nullable=False),
            sa.Column("feedback", sa.Text(), nullable=True),
            sa.Column("attempt_number", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("student_id", "exercise_id", "attempt_number", name="uq_practice_attempt_number"),
        )
        _ensure_index(bind, "practice_attempts", "ix_practice_attempts_student_id", ["student_id"])
        _ensure_index(bind, "practice_attempts", "ix_practice_attempts_exercise_id", ["exercise_id"])
        _ensure_index(bind, "practice_attempts", "ix_practice_attempts_student_created", ["student_id", "created_at"])

    if "student_feedback" not in existing:
        op.create_table(
            "student_feedback",
            sa.Column("feedback_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("feedback_type", sa.String(40), nullable=False),
            sa.Column("reference_id", sa.String(100), nullable=False),
            sa.Column("rating", sa.Integer(), nullable=False),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "student_feedback", "ix_student_feedback_student_id", ["student_id"])
        _ensure_index(bind, "student_feedback", "ix_student_feedback_reference_id", ["reference_id"])
        _ensure_index(bind, "student_feedback", "ix_student_feedback_type_ref", ["feedback_type", "reference_id"])

    if "skill_mastery_snapshots" not in existing:
        op.create_table(
            "skill_mastery_snapshots",
            sa.Column("snapshot_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("student_id", sa.String(50), sa.ForeignKey("students.student_id", ondelete="CASCADE"), nullable=False),
            sa.Column("skill_id", sa.String(50), sa.ForeignKey("skills.skill_id", ondelete="CASCADE"), nullable=False),
            sa.Column("mastery_score", sa.Float(), nullable=False),
            sa.Column("confidence", sa.Float(), nullable=False),
            sa.Column("mastery_level", sa.String(30), nullable=False),
            sa.Column("evidence_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        _ensure_index(bind, "skill_mastery_snapshots", "ix_skill_mastery_snapshots_student_id", ["student_id"])
        _ensure_index(bind, "skill_mastery_snapshots", "ix_skill_mastery_snapshots_skill_id", ["skill_id"])
        _ensure_index(
            bind,
            "skill_mastery_snapshots",
            "ix_mastery_snapshot_student_skill_time",
            ["student_id", "skill_id", "created_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    existing = _table_names(bind)

    for tbl in (
        "skill_mastery_snapshots",
        "student_feedback",
        "practice_attempts",
        "practice_exercises",
        "learning_activities",
        "diagnostic_responses",
        "diagnostic_attempts",
        "diagnostic_questions",
        "refresh_tokens",
    ):
        if tbl in existing:
            op.drop_table(tbl)

    if "chat_messages" in existing and "session_id" in _column_names(bind, "chat_messages"):
        with op.batch_alter_table("chat_messages") as batch_op:
            batch_op.drop_index("ix_chat_messages_student_session")
            batch_op.drop_index("ix_chat_messages_session_id")
            batch_op.drop_column("session_id")

    if "learning_plans" in existing:
        cols = _column_names(bind, "learning_plans")
        indexes = _index_names(bind, "learning_plans")
        uniques = _unique_names(bind, "learning_plans")
        with op.batch_alter_table("learning_plans") as batch_op:
            if "ix_learning_plans_student_active" in indexes:
                batch_op.drop_index("ix_learning_plans_student_active")
            if "uq_learning_plan_student_version" in uniques:
                batch_op.drop_constraint("uq_learning_plan_student_version", type_="unique")
            for col in ("updated_at", "accepted_at", "parent_version", "adaptation_metadata", "status"):
                if col in cols:
                    batch_op.drop_column(col)

    if "students" in existing and "user_id" in _column_names(bind, "students"):
        indexes = _index_names(bind, "students")
        with op.batch_alter_table("students") as batch_op:
            if "ix_students_user_id" in indexes:
                batch_op.drop_index("ix_students_user_id")
            batch_op.drop_column("user_id")

    if "users" in existing:
        op.drop_table("users")
