# Database Schema & ER Diagram

PathfinderAI uses PostgreSQL (+ `pgvector` for semantic retrieval) with SQLAlchemy 2.x and **Alembic** migrations ([0001_learning_platform.py](../backend/alembic/versions/0001_learning_platform.py)). All 20 tables are documented below.

## Entity-Relationship Diagram

```mermaid
erDiagram
    users {
        string user_id PK
        string email UK
        string password_hash
        string role
        boolean is_active
        datetime created_at
        datetime updated_at
    }

    refresh_tokens {
        int id PK
        string user_id FK
        string token_jti UK
        string token_hash UK
        datetime expires_at
        boolean revoked
        datetime revoked_at
        datetime created_at
    }

    students {
        string student_id PK
        string user_id FK "nullable UK"
        string name
        string branch
        int current_year
        int current_semester
        float cgpa
        json completed_courses
        string target_goal
        json declared_interests
        float weekly_hours_available
        json constraints
        json preferences
    }

    courses {
        string course_code PK
        string title
        string department
        int credits
        string semester_offered
        string course_type
        string mode
        text syllabus_text
        vector embedding
    }

    course_prerequisites {
        int id PK
        string course_code FK
        string prereq_course_code FK
        string logic_group
    }

    skills {
        string skill_id PK
        string name
        string category
        text description
    }

    course_skill_map {
        int id PK
        string course_code FK
        string skill_id FK
        string coverage_level
    }

    academic_rules {
        string rule_id PK
        string rule_type
        string branch_scope
        float threshold_value
        text description
    }

    learning_resources {
        string resource_id PK
        string skill_id FK
        string title
        string source_type
        string url
        float estimated_hours
        string difficulty
        vector embedding
    }

    diagnostic_questions {
        string question_id PK
        string skill_id FK
        text question_text
        string question_type
        json options
        string correct_answer
        text explanation
        string difficulty
        float marks
        boolean is_active
        datetime created_at
    }

    diagnostic_attempts {
        string attempt_id PK
        string student_id FK
        datetime started_at
        datetime submitted_at
        float total_score
        string status
    }

    diagnostic_responses {
        int response_id PK
        string attempt_id FK
        string question_id FK
        string submitted_answer
        boolean is_correct
        float score
        int time_taken_seconds
    }

    practice_exercises {
        string exercise_id PK
        string skill_id FK
        string title
        text description
        string difficulty
        string question_type
        json content
        string expected_answer
        float max_score
        int estimated_minutes
        boolean is_active
        datetime created_at
    }

    practice_attempts {
        int attempt_id PK
        string student_id FK
        string exercise_id FK
        text submitted_answer
        float score
        text feedback
        int attempt_number
        datetime created_at
    }

    learning_activities {
        int activity_id PK
        string student_id FK
        string resource_id FK
        string activity_type
        float duration_minutes
        boolean completed
        float completion_percentage
        datetime created_at
        datetime updated_at
    }

    student_skill_evidence {
        int evidence_id PK
        string student_id FK
        string skill_id FK
        float proficiency_score
        string source_type
        float reliability_weight
        datetime updated_at
    }

    skill_mastery_snapshots {
        int snapshot_id PK
        string student_id FK
        string skill_id FK
        float mastery_score
        float confidence
        string mastery_level
        int evidence_count
        datetime created_at
    }

    learning_plans {
        int plan_id PK
        string student_id FK
        int version
        boolean is_active
        string status
        json plan_payload
        json adaptation_metadata
        int parent_version
        string created_reason
        datetime accepted_at
        datetime created_at
        datetime updated_at
    }

    chat_messages {
        int id PK
        string student_id FK
        string session_id
        string role
        text content
        datetime created_at
    }

    student_feedback {
        int feedback_id PK
        string student_id FK
        string feedback_type
        string reference_id
        int rating
        text comment
        datetime created_at
    }

    users ||--o| students : "owns profile"
    users ||--o{ refresh_tokens : "issues"
    courses ||--o{ course_prerequisites : "has prerequisites"
    courses ||--o{ course_skill_map : "maps to skills"
    skills ||--o{ course_skill_map : "covered by"
    skills ||--o{ learning_resources : "has resources"
    skills ||--o{ diagnostic_questions : "assessed by"
    skills ||--o{ practice_exercises : "practised by"
    students ||--o{ diagnostic_attempts : "takes"
    diagnostic_attempts ||--o{ diagnostic_responses : "contains"
    diagnostic_questions ||--o{ diagnostic_responses : "answered in"
    students ||--o{ practice_attempts : "submits"
    practice_exercises ||--o{ practice_attempts : "attempted in"
    students ||--o{ learning_activities : "logs"
    learning_resources ||--o{ learning_activities : "tracked in"
    students ||--o{ student_skill_evidence : "records"
    students ||--o{ skill_mastery_snapshots : "snapshots"
    students ||--o{ learning_plans : "versions"
    students ||--o{ chat_messages : "chats"
    students ||--o{ student_feedback : "rates"
```

## Key Constraints & Indexes

- `users.email`: unique index (normalized lowercase).
- `refresh_tokens.token_jti` / `refresh_tokens.token_hash`: unique (supports rotation & revocation).
- `students.user_id`: nullable unique FK (`ON DELETE SET NULL`) so legacy student records migrate safely.
- `course_prerequisites`: `UNIQUE (course_code, prereq_course_code)`.
- `course_skill_map`: `UNIQUE (course_code, skill_id)`.
- `learning_plans`: `UNIQUE (student_id, version)`, index `(student_id, is_active)`.
- `diagnostic_responses`: `UNIQUE (attempt_id, question_id)`.
- `practice_attempts`: `UNIQUE (student_id, exercise_id, attempt_number)`.
- `chat_messages`: composite index `(student_id, session_id)` for strict session isolation.
- `skill_mastery_snapshots`: composite index `(student_id, skill_id, created_at)`.
- `student_skill_evidence`: composite index `(student_id, skill_id)`.
- `student_feedback`: composite index `(feedback_type, reference_id)`.

## Applying Migrations

Run from `backend/`:

```bash
# Apply all migrations (creates extension vector on PostgreSQL, preserves legacy data)
alembic upgrade head

# Check current schema revision
alembic current

# Roll back one revision
alembic downgrade -1
```

Legacy upgrade behavior:
- Adds `students.user_id` as nullable.
- Backfills `learning_plans.status` (`active` when `is_active` is true, else `superseded`) and `updated_at`.
- Backfills `chat_messages.session_id` to `session_<student_id>`.
- Never drops existing student, plan, evidence, or chat records.
