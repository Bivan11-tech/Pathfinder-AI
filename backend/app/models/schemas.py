from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth Schemas ---

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1)


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: str
    email: str
    role: str
    is_active: bool
    student_id: str | None = None
    created_at: datetime | None = None


class AuthResponse(BaseModel):
    user: UserResponse
    tokens: TokenResponse


# --- Existing API Schemas ---

class InitialSkillInput(BaseModel):
    skill_id: str
    proficiency_score: float = Field(..., ge=0.0, le=100.0)
    source_type: str = "self_declared"


class OnboardStudentRequest(BaseModel):
    student_id: str
    name: str
    branch: str
    current_year: int = Field(..., ge=1, le=5)
    current_semester: int = Field(..., ge=1, le=10)
    cgpa: float = Field(..., ge=0.0, le=10.0)
    completed_courses: list[str] = Field(default_factory=list)
    target_goal: str = "SDE"
    declared_interests: list[str] = Field(default_factory=list)
    weekly_hours_available: float = Field(default=12.0, gt=0.0)
    constraints: dict[str, Any] = Field(default_factory=dict)
    preferences: dict[str, Any] = Field(default_factory=dict)
    initial_skills: list[InitialSkillInput] = Field(default_factory=list)


class DiagnosticAnswer(BaseModel):
    question_id: str = Field(..., min_length=1)
    submitted_answer: str = Field(..., min_length=1, max_length=255)
    time_taken_seconds: int | None = Field(default=None, ge=0, le=7200)


class DiagnosticSubmitRequest(BaseModel):
    attempt_id: str = Field(..., min_length=1)
    answers: list[DiagnosticAnswer] = Field(..., min_length=1)


class GenerateDiagnosticQuestionsRequest(BaseModel):
    skill_id: str = Field(..., min_length=1)
    difficulty: str = Field(default="intermediate")
    count: int = Field(default=3, ge=1, le=10)
    topic_hint: str = Field(default="", max_length=300)
    activate_immediately: bool = True


class UpdateDiagnosticQuestionRequest(BaseModel):
    question_text: str | None = Field(default=None, min_length=5)
    options: list[str] | None = Field(default=None, min_length=2, max_length=6)
    correct_answer: str | None = Field(default=None, min_length=1)
    explanation: str | None = None
    difficulty: str | None = None
    marks: float | None = Field(default=None, gt=0.0, le=10.0)
    is_active: bool | None = None


class SignalRequest(BaseModel):
    skill_id: str
    score: float = Field(..., ge=0.0, le=100.0)
    signal_type: str = "quiz_score"
    new_target_goal: str | None = None
    notes: str | None = None
    auto_accept: bool = False


class PlanRejectRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class ChatRequest(BaseModel):
    session_id: str | None = Field(default=None, min_length=1, max_length=100)
    message: str = Field(..., min_length=1, max_length=4000)


class CreateFeedbackRequest(BaseModel):
    feedback_type: str = Field(..., min_length=1, max_length=40)
    reference_id: str = Field(..., min_length=1, max_length=100)
    rating: int = Field(..., ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class AdminStudentUpdateRequest(BaseModel):
    name: str | None = None
    branch: str | None = None
    current_year: int | None = None
    current_semester: int | None = None
    cgpa: float | None = None
    target_goal: str | None = None
    weekly_hours_available: float | None = None
    completed_courses: list[str] | None = None
    preferences: dict[str, Any] | None = None
    replan: bool = True


class StudentProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    branch: str | None = Field(default=None, min_length=1, max_length=50)
    current_year: int | None = Field(default=None, ge=1, le=5)
    current_semester: int | None = Field(default=None, ge=1, le=10)
    cgpa: float | None = Field(default=None, ge=0.0, le=10.0)
    completed_courses: list[str | dict[str, Any]] | None = None
    target_goal: str | None = Field(default=None, min_length=1, max_length=100)
    declared_interests: list[str] | None = None
    weekly_hours_available: float | None = Field(default=None, gt=0.0, le=168.0)
    constraints: dict[str, Any] | None = None
    preferences: dict[str, Any] | None = None
    replan: bool = False


# --- Learning Activity Schemas ---

class CreateLearningActivityRequest(BaseModel):
    resource_id: str = Field(..., min_length=1)
    activity_type: str = Field(..., min_length=1, max_length=40)
    duration_minutes: float = Field(default=0.0, ge=0.0, le=600.0)
    completed: bool = False
    completion_percentage: float = Field(default=0.0, ge=0.0, le=100.0)


class UpdateLearningActivityRequest(BaseModel):
    activity_type: str | None = Field(default=None, min_length=1, max_length=40)
    duration_minutes: float | None = Field(default=None, ge=0.0, le=600.0)
    completed: bool | None = None
    completion_percentage: float | None = Field(default=None, ge=0.0, le=100.0)


# --- Practice Engine Schemas ---

class PracticeSubmitRequest(BaseModel):
    submitted_answer: str = Field(..., min_length=1, max_length=500)


class GeneratePracticeExercisesRequest(BaseModel):
    skill_id: str = Field(..., min_length=1)
    difficulty: str = Field(default="intermediate")
    question_type: str = Field(default="mcq")
    count: int = Field(default=3, ge=1, le=10)
    topic_hint: str = Field(default="", max_length=300)
    activate_immediately: bool = True


class UpdatePracticeExerciseRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, min_length=5)
    difficulty: str | None = None
    content: dict[str, Any] | None = None
    expected_answer: str | None = Field(default=None, min_length=1, max_length=255)
    max_score: float | None = Field(default=None, gt=0.0, le=100.0)
    estimated_minutes: int | None = Field(default=None, ge=1, le=120)
    is_active: bool | None = None
