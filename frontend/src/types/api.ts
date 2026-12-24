export interface HealthResponse {
  status: "ok" | "degraded" | string;
  database_connected: boolean;
  llm_configured: boolean;
  llm_status: "configured" | "not_configured" | string;
  model: string;
  environment: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface UserResponse {
  user_id: string;
  email: string;
  role: "student" | "admin" | string;
  is_active: boolean;
  student_id: string | null;
  created_at: string | null;
}

export interface AuthResponse {
  user: UserResponse;
  tokens: TokenResponse;
}

export interface LogoutResponse {
  status: string;
  revoked_tokens: number;
}

export interface CoursePrerequisite {
  prereq_course_code: string;
  logic_group: "AND" | "OR" | string;
}

export interface CourseSkillCoverage {
  skill_id: string;
  name: string;
  category: string;
  coverage_level: string;
}

export interface CourseItem {
  course_code: string;
  title: string;
  department: string;
  credits: number;
  course_type: string;
  mode: string;
  semester_offered: string | null;
  syllabus_text: string;
  prerequisites: CoursePrerequisite[];
  skills: CourseSkillCoverage[];
}

export interface PaginatedResponse<T> {
  total: number;
  limit: number;
  offset: number;
  items: T[];
}

export interface ResourceItem {
  resource_id: string;
  skill_id: string;
  skill_name: string | null;
  title: string;
  source_type: string;
  url: string;
  estimated_hours: number;
  difficulty: string;
}

export interface InitialSkillInput {
  skill_id: string;
  proficiency_score: number;
  source_type?: "self_declared";
}

export interface OnboardStudentRequest {
  student_id: string;
  name: string;
  branch: string;
  current_year: number;
  current_semester: number;
  cgpa: number;
  completed_courses: string[];
  target_goal: string;
  declared_interests: string[];
  weekly_hours_available: number;
  constraints: Record<string, unknown>;
  preferences: Record<string, unknown>;
  initial_skills: InitialSkillInput[];
}

export interface SkillProficiencyEntry {
  score: number;
  evidence_count: number;
  max_reliability: number;
}

export interface SkillGapEntry {
  skill_id: string;
  current_score: number;
  target_score: number;
  gap: number;
  unverified: boolean;
}

export interface OnboardStudentResponse {
  student_id: string;
  target_goal: string;
  proficiencies: Record<string, SkillProficiencyEntry>;
  gaps: SkillGapEntry[];
  eligible_course_count: number;
}

export interface ApiErrorDetail {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

// --- Phase 2: Dashboard, Eligibility, Resources, Activities, Progress ---

export interface StudentProfile {
  student_id: string;
  name: string;
  branch: string;
  current_year: number;
  current_semester: number;
  cgpa: number;
  completed_courses: Array<string | { code: string; grade?: string }>;
  target_goal: string;
  declared_interests: string[];
  weekly_hours_available: number;
  constraints: Record<string, unknown>;
  preferences: Record<string, unknown>;
}

export interface PlanItemPayload {
  item_type: "institute_course" | "open_resource" | "exercise" | "milestone" | string;
  code_or_id: string;
  title: string;
  credits?: number;
  hours_per_week?: number;
  skill_addressed?: string | null;
  rationale?: string;
  prerequisites?: string[];
  expected_outcome?: string | null;
  completion_criteria?: string | null;
  mastery_criteria?: string | null;
}

export interface PlanSemesterPayload {
  semester_label: string;
  items: PlanItemPayload[];
}

export interface ActivePlanSummary {
  plan_id: number;
  version: number;
  status: string;
  is_active: boolean;
  created_reason: string;
  parent_version: number | null;
  created_at: string | null;
  accepted_at: string | null;
  plan_payload: {
    goal_summary?: string;
    readiness_notes?: string;
    mismatches_and_tradeoffs?: string[];
    semesters?: PlanSemesterPayload[];
  };
}

export interface RecentAdaptationSummary {
  version: number;
  status: string;
  is_active: boolean;
  parent_version: number | null;
  created_reason: string;
  adaptation_metadata: {
    summary?: string;
    reasoning?: string;
    trigger?: {
      signal_type?: string;
      skill_id?: string;
      score?: number;
      goal_changed?: boolean;
    };
  } | null;
  created_at: string | null;
}

export interface LearningActivityItem {
  activity_id: number;
  student_id?: string;
  resource_id: string;
  activity_type: "resource_opened" | "learning_started" | "learning_completed" | string;
  duration_minutes: number;
  completed: boolean;
  completion_percentage: number;
  created_at: string | null;
  updated_at?: string | null;
}

export interface MasterySummary {
  tracked_skills_count: number;
  verified_skills_count: number;
  self_declared_only_skills_count: number;
  average_proficiency_score: number | null;
  total_evidence_count: number;
  submitted_diagnostics_count: number;
  practice_attempts_count: number;
  completed_courses_count: number;
  activity_count: number;
  completed_activities_count: number;
  total_logged_minutes: number;
}

export interface RecommendedNextAction {
  action_type:
    | "take_diagnostic"
    | "generate_plan"
    | "close_skill_gap"
    | "start_learning"
    | string;
  title: string;
  reason: string;
  endpoint: string;
  skill_id?: string;
}

export interface DashboardResponse {
  student: StudentProfile;
  active_plan: ActivePlanSummary | null;
  skill_proficiencies: Record<string, SkillProficiencyEntry>;
  skill_gaps: SkillGapEntry[];
  mastery_summary: MasterySummary;
  recent_activities: LearningActivityItem[];
  recent_adaptations: RecentAdaptationSummary[];
  recommended_next_actions: RecommendedNextAction[];
}

export interface CourseSkillsResponse {
  course_code: string;
  title: string;
  skills: CourseSkillCoverage[];
}

export interface EligibleCoursesResponse {
  student_id: string;
  target_semester: string | null;
  completed_course_codes: string[];
  total: number;
  items: CourseItem[];
}

export interface RecommendedResourceItem extends ResourceItem {
  similarity: number | null;
  rationale: string;
}

export interface RecommendedResourcesResponse {
  student_id: string;
  target_goal: string;
  preferred_formats: string[];
  total: number;
  items: RecommendedResourceItem[];
}

export interface CreateActivityPayload {
  resource_id: string;
  activity_type: "resource_opened" | "learning_started" | "learning_completed";
  duration_minutes: number;
  completed: boolean;
  completion_percentage: number;
}

export interface UpdateActivityPayload {
  activity_type?: "resource_opened" | "learning_started" | "learning_completed";
  duration_minutes?: number;
  completed?: boolean;
  completion_percentage?: number;
}

export interface ActivityListResponse extends PaginatedResponse<LearningActivityItem> {
  student_id: string;
}

export interface ProgressBySkill {
  skill_id: string;
  activity_count: number;
  total_minutes: number;
  touched_resources_count: number;
  completed_resources_count: number;
}

export interface ProgressByResource {
  resource_id: string;
  title: string;
  skill_id: string;
  total_minutes: number;
  max_completion_percentage: number;
  completed: boolean;
  activity_count: number;
}

export interface LearningProgressResponse {
  student_id: string;
  activity_count: number;
  distinct_resources_count: number;
  completed_resources_count: number;
  total_logged_minutes: number;
  total_logged_hours: number;
  by_skill: ProgressBySkill[];
  by_resource: ProgressByResource[];
  note: string;
}

// --- Phase 3: Diagnostics, Practice, Mastery & Evidence ---

export interface DiagnosticQuestionPublic {
  question_id: string;
  skill_id: string;
  question_text: string;
  question_type: string;
  options: string[];
  difficulty: string;
  marks: number;
}

export interface StartDiagnosticResponse {
  attempt_id: string;
  student_id: string;
  target_goal: string;
  status: "in_progress" | string;
  started_at: string | null;
  question_count: number;
  questions: DiagnosticQuestionPublic[];
}

export interface DiagnosticAnswerInput {
  question_id: string;
  submitted_answer: string;
  time_taken_seconds?: number;
}

export interface DiagnosticSubmitSkillSummary {
  skill_id: string;
  score_percentage: number;
  earned_marks: number;
  possible_marks: number;
  correct_count: number;
  total_questions: number;
}

export interface DiagnosticSubmitReviewItem {
  question_id: string;
  skill_id: string;
  submitted_answer: string;
  correct_answer: string;
  is_correct: boolean;
  score: number;
  max_marks: number;
  explanation: string | null;
}

export interface DiagnosticSubmitResponse {
  attempt_id: string;
  student_id: string;
  status: "submitted" | string;
  total_score: number;
  earned_marks: number;
  total_marks: number;
  skill_summary: Record<string, DiagnosticSubmitSkillSummary>;
  responses: DiagnosticSubmitReviewItem[];
  plan_status: "generated" | "skipped_llm_unavailable" | string;
  plan_version: number | null;
  plan: Record<string, unknown> | null;
}

export interface DiagnosticHistoryItem {
  attempt_id: string;
  status: "in_progress" | "submitted" | string;
  total_score: number | null;
  question_count: number;
  skill_scores: Record<string, number>;
  started_at: string | null;
  submitted_at: string | null;
}

export interface DiagnosticHistoryResponse {
  student_id: string;
  attempts: DiagnosticHistoryItem[];
}

export interface DiagnosticAttemptResponseItem {
  question_id: string;
  skill_id: string;
  question_text: string;
  options: string[];
  difficulty: string;
  submitted_answer: string;
  is_correct: boolean | null;
  score: number | null;
  max_marks: number;
  time_taken_seconds: number | null;
  correct_answer?: string;
  explanation?: string | null;
}

export interface DiagnosticAttemptDetailResponse {
  attempt_id: string;
  student_id: string;
  status: "in_progress" | "submitted" | string;
  total_score: number | null;
  started_at: string | null;
  submitted_at: string | null;
  responses: DiagnosticAttemptResponseItem[];
}

export interface PracticeExercisePublic {
  exercise_id: string;
  skill_id: string;
  title: string;
  description: string;
  difficulty: string;
  question_type: "mcq" | "objective" | string;
  content: {
    prompt?: string;
    options?: string[];
    hint?: string;
    [key: string]: unknown;
  };
  max_score: number;
  estimated_minutes: number;
}

export interface PracticeListResponse extends PaginatedResponse<PracticeExercisePublic> {
  student_id: string;
}

export interface PracticeSubmitResponse {
  attempt_id: number;
  student_id: string;
  exercise_id: string;
  skill_id: string;
  attempt_number: number;
  is_correct: boolean;
  score: number;
  max_score: number;
  score_percentage: number;
  feedback: string;
  evidence_recorded: boolean;
  evidence_weight: number;
  created_at: string | null;
}

export interface PracticeHistoryItem {
  attempt_id: number;
  exercise_id: string;
  title: string;
  skill_id: string;
  difficulty: string;
  question_type: string;
  submitted_answer: string;
  score: number;
  max_score: number;
  feedback: string | null;
  attempt_number: number;
  created_at: string | null;
}

export interface PracticeHistoryResponse {
  student_id: string;
  total: number;
  attempts: PracticeHistoryItem[];
}

export type MasteryLevel =
  | "mastered"
  | "proficient"
  | "developing"
  | "novice"
  | "unassessed"
  | string;

export interface MasterySourceBreakdown {
  count: number;
  total_weight: number;
  weighted_average_score: number | null;
}

export interface MasterySnapshotPoint {
  snapshot_id: number;
  mastery_score: number;
  confidence: number;
  mastery_level: MasteryLevel;
  evidence_count: number;
  created_at: string | null;
}

export interface MasteryAssessmentResult {
  source: "diagnostic_quiz" | "practice_exercise" | string;
  reference_id: string;
  question_id?: string;
  exercise_id?: string;
  score_percentage: number;
  is_correct: boolean;
  timestamp: string | null;
}

export interface MasteryEvidenceRecord {
  evidence_id: number;
  skill_id?: string;
  proficiency_score: number;
  source_type: string;
  reliability_weight: number;
  is_verified: boolean;
  updated_at: string | null;
}

export interface SkillMasteryEntry {
  skill_id: string;
  skill_name: string;
  category: string | null;
  proficiency_score: number | null;
  mastery_level: MasteryLevel;
  confidence: number;
  evidence_count: number;
  verified_evidence_count: number;
  self_declared_evidence_count: number;
  has_verified_evidence: boolean;
  max_reliability: number;
  source_breakdown: Record<string, MasterySourceBreakdown>;
  covered_by_completed_courses: string[];
  historical_progression: MasterySnapshotPoint[];
  recommended_next_action: {
    action_type: string;
    title: string;
    reason: string;
    endpoint: string;
  };
  recent_assessment_results?: MasteryAssessmentResult[];
  evidence_records?: MasteryEvidenceRecord[];
}

export interface MasteryOverviewResponse {
  student_id: string;
  summary: {
    tracked_skills_count: number;
    assessed_skills_count: number;
    verified_skills_count: number;
    mastered_skills_count: number;
    unassessed_completed_course_skills_count: number;
    average_proficiency_score: number | null;
  };
  config: {
    verified_reliability_threshold: number;
    source_reliability_defaults: Record<string, number>;
    note: string;
  };
  skills: SkillMasteryEntry[];
}

export interface EvidenceListResponse extends PaginatedResponse<MasteryEvidenceRecord> {
  student_id: string;
}
