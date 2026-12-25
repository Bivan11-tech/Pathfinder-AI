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

// Dashboard, Eligibility, Resources, Activities, Progress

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

// Diagnostics, Practice, Mastery & Evidence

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

// Learning Plans & Adaptation

export type PlanStatus = "active" | "proposed" | "superseded" | "rejected" | string;

export interface PlanValidationIssue {
  code: string;
  semester: string;
  message: string;
}

export interface PlanValidationResult {
  is_valid: boolean;
  violations: string[];
  errors: PlanValidationIssue[];
  warnings: PlanValidationIssue[];
}

export interface PlanDiffModifiedItem {
  semester_label: string;
  item_type: string;
  code_or_id: string;
  changes: Record<string, { from: unknown; to: unknown }>;
}

export interface PlanDiffChanges {
  added: Array<PlanItemPayload & { semester_label: string }>;
  removed: Array<PlanItemPayload & { semester_label: string }>;
  modified: PlanDiffModifiedItem[];
}

export interface PlanAdaptationMetadata {
  trigger?: {
    signal_type?: string;
    skill_id?: string;
    score?: number;
    goal_changed?: boolean;
    previous_goal?: string | null;
    new_goal?: string | null;
    notes?: string | null;
  };
  summary?: string;
  changes?: PlanDiffChanges;
  reasoning?: string;
  evidence?: Array<{
    evidence_id: number;
    skill_id: string;
    proficiency_score: number;
    source_type: string;
    reliability_weight: number;
  }>;
  rejection_reason?: string;
}

export interface PlanVersionSummary {
  plan_id?: number;
  version: number;
  status: PlanStatus;
  is_active: boolean;
  parent_version: number | null;
  created_reason: string;
  adaptation_metadata: PlanAdaptationMetadata | null;
  accepted_at: string | null;
  created_at: string | null;
  updated_at?: string | null;
}

export interface PlanPayloadFull {
  goal_summary?: string;
  readiness_notes?: string;
  mismatches_and_tradeoffs?: string[];
  semesters?: PlanSemesterPayload[];
  validation?: PlanValidationResult;
  gaps_snapshot?: SkillGapEntry[];
  rag_metadata?: Record<string, unknown>;
}

export interface StudentPlanResponse {
  student_id: string;
  version: number;
  status: PlanStatus;
  is_active: boolean;
  parent_version: number | null;
  created_reason: string;
  adaptation_metadata: PlanAdaptationMetadata | null;
  plan_payload: PlanPayloadFull;
  versions: PlanVersionSummary[];
}

export interface PlanHistoryResponse {
  student_id: string;
  total: number;
  versions: PlanVersionSummary[];
}

export interface GeneratePlanResponse {
  student_id: string;
  version: number;
  status: PlanStatus;
  is_active: boolean;
  parent_version: number | null;
  created_reason: string;
  plan_payload: PlanPayloadFull;
}

export interface PlanCompareResponse {
  student_id: string;
  version_a: PlanVersionSummary;
  version_b: PlanVersionSummary;
  goal_summary_changed: boolean;
  changes: PlanDiffChanges;
  summary: string;
}

export interface PlanDecisionResponse {
  student_id: string;
  status: "accepted" | "already_active" | "rejected" | string;
  plan: PlanVersionSummary;
}

export interface SignalRequestPayload {
  skill_id: string;
  score: number;
  signal_type: string;
  new_target_goal?: string | null;
  notes?: string;
  auto_accept: boolean;
}

export interface SignalAdaptationResponse {
  student_id: string;
  adaptation: {
    plan_id: number;
    version: number;
    status: PlanStatus;
    is_active: boolean;
    parent_version: number | null;
    adaptation_metadata: PlanAdaptationMetadata | null;
    created_reason: string;
    payload: PlanPayloadFull;
  };
}

// --- Phase 5: AI Buddy Chat, Profile & Feedback ---

export interface ChatMessageItem {
  id: number;
  role: "user" | "assistant" | string;
  content: string;
  created_at: string | null;
}

export interface ChatSessionSummary {
  session_id: string;
  message_count: number;
  first_message_at: string | null;
  last_message_at: string | null;
  last_message_preview: string;
}

export interface ChatSessionsListResponse {
  student_id: string;
  total: number;
  sessions: ChatSessionSummary[];
}

export interface ChatSessionDetailResponse {
  student_id: string;
  session_id: string;
  message_count: number;
  messages: ChatMessageItem[];
}

export interface ChatTurnResponse {
  student_id: string;
  session_id: string;
  /** Backend returns nested object `{ session_id, reply }`. */
  reply: {
    session_id: string;
    reply: string;
  };
  recent_messages: ChatMessageItem[];
}

export interface DeleteChatSessionResponse {
  status: string;
  student_id: string;
  session_id: string;
  deleted_messages: number;
}

export type ReplanStatus =
  | "not_requested"
  | "skipped_no_plan_impact"
  | "replanned"
  | "skipped_llm_unavailable"
  | string;

export interface StudentProfileUpdatePayload {
  name?: string;
  branch?: string;
  current_year?: number;
  current_semester?: number;
  cgpa?: number;
  completed_courses?: Array<string | { code: string; grade?: string }>;
  target_goal?: string;
  declared_interests?: string[];
  weekly_hours_available?: number;
  constraints?: Record<string, unknown>;
  preferences?: Record<string, unknown>;
  replan: boolean;
}

export interface StudentProfileUpdateResponse {
  profile: StudentProfile;
  updated_fields: string[];
  replan_status: ReplanStatus;
  replanned_version: number | null;
}

export type FeedbackType =
  | "roadmap_recommendation"
  | "learning_resource"
  | "ai_buddy"
  | "practice_question";

export interface FeedbackItem {
  feedback_id: number;
  student_id: string;
  feedback_type: FeedbackType | string;
  reference_id: string;
  rating: number;
  comment: string | null;
  created_at: string | null;
}

export interface CreateFeedbackPayload {
  feedback_type: FeedbackType;
  reference_id: string;
  rating: number;
  comment?: string | null;
}

export interface FeedbackListResponse extends PaginatedResponse<FeedbackItem> {
  student_id: string;
}

// --- Phase 6: Admin Console (Strictly admin-only; never import into student UI) ---

export interface AdminDiagnosticQuestion {
  question_id: string;
  skill_id: string;
  question_text: string;
  question_type: string;
  options: string[];
  correct_answer: string;
  explanation: string | null;
  difficulty: string;
  marks: number;
  is_active: boolean;
  created_at: string | null;
}

export interface GenerateDiagnosticQuestionsPayload {
  skill_id: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  count: number;
  topic_hint?: string;
  activate_immediately: boolean;
}

export interface GenerateDiagnosticQuestionsResponse {
  skill_id: string;
  generated_count: number;
  skipped_duplicates: number;
  activated: boolean;
  questions: AdminDiagnosticQuestion[];
}

export interface UpdateDiagnosticQuestionPayload {
  question_text?: string;
  options?: string[];
  correct_answer?: string;
  explanation?: string;
  difficulty?: string;
  marks?: number;
  is_active?: boolean;
}

export interface AdminPracticeExercise {
  exercise_id: string;
  skill_id: string;
  title: string;
  description: string;
  difficulty: string;
  question_type: "mcq" | "objective" | string;
  content: Record<string, unknown>;
  expected_answer: string;
  max_score: number;
  estimated_minutes: number;
  is_active: boolean;
  created_at: string | null;
}

export interface GeneratePracticeExercisesPayload {
  skill_id: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  question_type: "mcq" | "objective";
  count: number;
  topic_hint?: string;
  activate_immediately: boolean;
}

export interface GeneratePracticeExercisesResponse {
  skill_id: string;
  generated_count: number;
  skipped_duplicates: number;
  activated: boolean;
  exercises: AdminPracticeExercise[];
}

export interface UpdatePracticeExercisePayload {
  title?: string;
  description?: string;
  difficulty?: string;
  content?: Record<string, unknown>;
  expected_answer?: string;
  max_score?: number;
  estimated_minutes?: number;
  is_active?: boolean;
}

export interface AdminStudentInspectResponse {
  student: {
    student_id: string;
    user_id: string | null;
    name: string;
    branch: string;
    current_year: number;
    current_semester: number;
    cgpa: number;
    target_goal: string;
    weekly_hours_available: number;
    completed_courses: Array<string | { code: string; grade?: string }>;
    preferences: Record<string, unknown>;
  };
  proficiencies: Record<string, SkillProficiencyEntry>;
  gaps: SkillGapEntry[];
}

export interface AdminStudentUpdatePayload {
  name?: string;
  branch?: string;
  current_year?: number;
  current_semester?: number;
  cgpa?: number;
  target_goal?: string;
  weekly_hours_available?: number;
  replan: boolean;
}

export interface AdminStudentUpdateResponse {
  student_id: string;
  updated_fields: string[];
  replanned_version: number | null;
}

export interface AdminResetResponse {
  status: "reset_complete" | "reset_complete_indexing_skipped" | string;
  detail?: string;
}
