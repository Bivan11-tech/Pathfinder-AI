# Database Schema & ER Diagram

## Entity-Relationship Diagram

```mermaid
erDiagram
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
    
    students {
        string student_id PK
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
    
    student_skill_evidence {
        int evidence_id PK
        string student_id FK
        string skill_id FK
        float proficiency_score
        string source_type
        float reliability_weight
        datetime updated_at
    }
    
    learning_plans {
        int plan_id PK
        string student_id FK
        int version
        boolean is_active
        json plan_payload
        string created_reason
        datetime created_at
    }
    
    chat_messages {
        int id PK
        string student_id FK
        string role
        text content
        datetime created_at
    }

    courses ||--o{ course_prerequisites : "has prerequisites"
    courses ||--o{ course_skill_map : "maps to skills"
    skills ||--o{ course_skill_map : "covered by courses"
    skills ||--o{ learning_resources : "has resources"
    students ||--o{ student_skill_evidence : "tracks evidence"
    students ||--o{ learning_plans : "has plans"
    students ||--o{ chat_messages : "stores chat history"
```