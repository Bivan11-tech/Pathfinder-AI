import type {
  ActivityListResponse,
  AdminDiagnosticQuestion,
  AdminPracticeExercise,
  AdminResetResponse,
  AdminStudentInspectResponse,
  AdminStudentUpdatePayload,
  AdminStudentUpdateResponse,
  AuthResponse,
  ChatSessionDetailResponse,
  ChatSessionsListResponse,
  ChatTurnResponse,
  CourseItem,
  CourseSkillsResponse,
  CreateActivityPayload,
  CreateFeedbackPayload,
  DashboardResponse,
  DeleteChatSessionResponse,
  DiagnosticAnswerInput,
  DiagnosticAttemptDetailResponse,
  DiagnosticHistoryResponse,
  DiagnosticSubmitResponse,
  EligibleCoursesResponse,
  EvidenceListResponse,
  FeedbackItem,
  FeedbackListResponse,
  GenerateDiagnosticQuestionsPayload,
  GenerateDiagnosticQuestionsResponse,
  GeneratePlanResponse,
  GeneratePracticeExercisesPayload,
  GeneratePracticeExercisesResponse,
  HealthResponse,
  LearningActivityItem,
  LearningProgressResponse,
  LogoutResponse,
  MasteryOverviewResponse,
  OnboardStudentRequest,
  OnboardStudentResponse,
  PaginatedResponse,
  PlanCompareResponse,
  PlanDecisionResponse,
  PlanHistoryResponse,
  PracticeExercisePublic,
  PracticeHistoryResponse,
  PracticeListResponse,
  PracticeSubmitResponse,
  RecommendedResourcesResponse,
  ResourceItem,
  SignalAdaptationResponse,
  SignalRequestPayload,
  SkillMasteryEntry,
  StartDiagnosticResponse,
  StudentPlanResponse,
  StudentProfile,
  StudentProfileUpdatePayload,
  StudentProfileUpdateResponse,
  UpdateActivityPayload,
  UpdateDiagnosticQuestionPayload,
  UpdatePracticeExercisePayload,
  UserResponse,
} from "@/types/api";
import { apiRequest } from "./client";

export const api = {
  health: () => apiRequest<HealthResponse>("/api/health", { skipAuth: true }),

  auth: {
    login: (payload: { email: string; password: string }) =>
      apiRequest<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: payload,
        skipAuth: true,
      }),

    register: (payload: { email: string; password: string }) =>
      apiRequest<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: payload,
        skipAuth: true,
      }),

    logout: (refreshToken?: string | null) =>
      apiRequest<LogoutResponse>("/api/auth/logout", {
        method: "POST",
        body: refreshToken ? { refresh_token: refreshToken } : {},
      }),

    me: () => apiRequest<UserResponse>("/api/auth/me"),
  },

  students: {
    onboard: (payload: OnboardStudentRequest) =>
      apiRequest<OnboardStudentResponse>("/api/students/onboard", {
        method: "POST",
        body: payload,
      }),

    dashboard: (studentId: string) =>
      apiRequest<DashboardResponse>(
        `/api/students/${encodeURIComponent(studentId)}/dashboard`,
      ),

    eligibleCourses: (studentId: string, targetSemester?: string) =>
      apiRequest<EligibleCoursesResponse>(
        `/api/students/${encodeURIComponent(studentId)}/eligible-courses`,
        {
          query: { target_semester: targetSemester || undefined },
        },
      ),

    recommendedResources: (
      studentId: string,
      params: {
        skill_id?: string;
        difficulty?: string;
        format?: string;
        limit?: number;
      } = {},
    ) =>
      apiRequest<RecommendedResourcesResponse>(
        `/api/students/${encodeURIComponent(studentId)}/recommended-resources`,
        { query: params },
      ),

    activities: (
      studentId: string,
      params: {
        resource_id?: string;
        activity_type?: string;
        completed?: boolean;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<ActivityListResponse>(
        `/api/students/${encodeURIComponent(studentId)}/activities`,
        { query: params },
      ),

    createActivity: (studentId: string, payload: CreateActivityPayload) =>
      apiRequest<LearningActivityItem>(
        `/api/students/${encodeURIComponent(studentId)}/activities`,
        {
          method: "POST",
          body: payload,
        },
      ),

    updateActivity: (
      studentId: string,
      activityId: number,
      payload: UpdateActivityPayload,
    ) =>
      apiRequest<LearningActivityItem>(
        `/api/students/${encodeURIComponent(studentId)}/activities/${activityId}`,
        {
          method: "PUT",
          body: payload,
        },
      ),

    progress: (studentId: string) =>
      apiRequest<LearningProgressResponse>(
        `/api/students/${encodeURIComponent(studentId)}/progress`,
      ),

    /**
     * CAUTION: GET /diagnostic creates a new DiagnosticAttempt row in the DB.
     * Never wire to auto-fetching queries — call strictly from explicit user action.
     */
    startDiagnostic: (
      studentId: string,
      params: { skill_id?: string; difficulty?: string; limit?: number } = {},
    ) =>
      apiRequest<StartDiagnosticResponse>(
        `/api/students/${encodeURIComponent(studentId)}/diagnostic`,
        { query: params },
      ),

    submitDiagnostic: (
      studentId: string,
      payload: { attempt_id: string; answers: DiagnosticAnswerInput[] },
    ) =>
      apiRequest<DiagnosticSubmitResponse>(
        `/api/students/${encodeURIComponent(studentId)}/diagnostic/submit`,
        { method: "POST", body: payload },
      ),

    diagnosticHistory: (studentId: string) =>
      apiRequest<DiagnosticHistoryResponse>(
        `/api/students/${encodeURIComponent(studentId)}/diagnostic/history`,
      ),

    diagnosticDetail: (studentId: string, attemptId: string) =>
      apiRequest<DiagnosticAttemptDetailResponse>(
        `/api/students/${encodeURIComponent(studentId)}/diagnostic/${encodeURIComponent(attemptId)}`,
      ),

    practiceQueue: (
      studentId: string,
      params: {
        skill_id?: string;
        difficulty?: string;
        question_type?: string;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<PracticeListResponse>(
        `/api/students/${encodeURIComponent(studentId)}/practice`,
        { query: params },
      ),

    submitPractice: (
      studentId: string,
      exerciseId: string,
      submittedAnswer: string,
    ) =>
      apiRequest<PracticeSubmitResponse>(
        `/api/students/${encodeURIComponent(studentId)}/practice/${encodeURIComponent(exerciseId)}/submit`,
        { method: "POST", body: { submitted_answer: submittedAnswer } },
      ),

    practiceHistory: (studentId: string, skillId?: string) =>
      apiRequest<PracticeHistoryResponse>(
        `/api/students/${encodeURIComponent(studentId)}/practice/history`,
        { query: { skill_id: skillId || undefined } },
      ),

    mastery: (studentId: string) =>
      apiRequest<MasteryOverviewResponse>(
        `/api/students/${encodeURIComponent(studentId)}/mastery`,
      ),

    masterySkill: (studentId: string, skillId: string) =>
      apiRequest<SkillMasteryEntry>(
        `/api/students/${encodeURIComponent(studentId)}/mastery/${encodeURIComponent(skillId)}`,
      ),

    evidence: (
      studentId: string,
      params: {
        skill_id?: string;
        source_type?: string;
        verified_only?: boolean;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<EvidenceListResponse>(
        `/api/students/${encodeURIComponent(studentId)}/evidence`,
        { query: params },
      ),

    planHistory: (studentId: string) =>
      apiRequest<PlanHistoryResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan/history`,
      ),

    /**
     * CAUTION: Only call without `version` when planHistory confirms a plan exists,
     * because GET /plan auto-triggers an unwrapped LLM call when no active plan exists.
     */
    plan: (studentId: string, version?: number) =>
      apiRequest<StudentPlanResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan`,
        { query: version !== undefined ? { version } : undefined },
      ),

    /** Backend reads `reason` as a query parameter (NOT JSON body). */
    generatePlan: (studentId: string, reason?: string) =>
      apiRequest<GeneratePlanResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan/generate`,
        {
          method: "POST",
          query: { reason: reason?.trim() || "Manual plan regeneration" },
        },
      ),

    comparePlans: (studentId: string, versionA: number, versionB: number) =>
      apiRequest<PlanCompareResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan/compare/${versionA}/${versionB}`,
      ),

    acceptPlan: (studentId: string, version: number) =>
      apiRequest<PlanDecisionResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan/${version}/accept`,
        { method: "POST" },
      ),

    rejectPlan: (studentId: string, version: number, reason?: string) =>
      apiRequest<PlanDecisionResponse>(
        `/api/students/${encodeURIComponent(studentId)}/plan/${version}/reject`,
        {
          method: "POST",
          body: reason?.trim() ? { reason: reason.trim() } : {},
        },
      ),

    submitSignal: (studentId: string, payload: SignalRequestPayload) =>
      apiRequest<SignalAdaptationResponse>(
        `/api/students/${encodeURIComponent(studentId)}/signals`,
        { method: "POST", body: payload },
      ),

    profile: (studentId: string) =>
      apiRequest<StudentProfile>(
        `/api/students/${encodeURIComponent(studentId)}/profile`,
      ),

    updateProfile: (studentId: string, payload: StudentProfileUpdatePayload) =>
      apiRequest<StudentProfileUpdateResponse>(
        `/api/students/${encodeURIComponent(studentId)}/profile`,
        { method: "PUT", body: payload },
      ),

    feedbackList: (
      studentId: string,
      params: {
        feedback_type?: string;
        reference_id?: string;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<FeedbackListResponse>(
        `/api/students/${encodeURIComponent(studentId)}/feedback`,
        { query: params },
      ),

    submitFeedback: (studentId: string, payload: CreateFeedbackPayload) =>
      apiRequest<FeedbackItem>(
        `/api/students/${encodeURIComponent(studentId)}/feedback`,
        { method: "POST", body: payload },
      ),
  },

  chat: {
    sendMessage: (
      studentId: string,
      payload: { session_id?: string | null; message: string },
    ) =>
      apiRequest<ChatTurnResponse>(`/api/chat/${encodeURIComponent(studentId)}`, {
        method: "POST",
        body: payload.session_id
          ? { session_id: payload.session_id, message: payload.message }
          : { message: payload.message },
      }),

    sessions: (studentId: string) =>
      apiRequest<ChatSessionsListResponse>(
        `/api/chat/${encodeURIComponent(studentId)}/sessions`,
      ),

    sessionDetail: (studentId: string, sessionId: string) =>
      apiRequest<ChatSessionDetailResponse>(
        `/api/chat/${encodeURIComponent(studentId)}/sessions/${encodeURIComponent(sessionId)}`,
      ),

    deleteSession: (studentId: string, sessionId: string) =>
      apiRequest<DeleteChatSessionResponse>(
        `/api/chat/${encodeURIComponent(studentId)}/sessions/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" },
      ),
  },

  /** Strictly admin-only endpoints — never import into student-facing components. */
  admin: {
    resetDatabase: () =>
      apiRequest<AdminResetResponse>("/api/admin/reset", { method: "POST" }),

    getStudent: (studentId: string) =>
      apiRequest<AdminStudentInspectResponse>(
        `/api/admin/students/${encodeURIComponent(studentId)}`,
      ),

    updateStudent: (studentId: string, payload: AdminStudentUpdatePayload) =>
      apiRequest<AdminStudentUpdateResponse>(
        `/api/admin/students/${encodeURIComponent(studentId)}`,
        { method: "PUT", body: payload },
      ),

    listDiagnosticQuestions: (
      params: {
        skill_id?: string;
        difficulty?: string;
        is_active?: boolean;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<PaginatedResponse<AdminDiagnosticQuestion>>(
        "/api/admin/diagnostics/questions",
        { query: params },
      ),

    generateDiagnosticQuestions: (payload: GenerateDiagnosticQuestionsPayload) =>
      apiRequest<GenerateDiagnosticQuestionsResponse>(
        "/api/admin/diagnostics/generate",
        { method: "POST", body: payload },
      ),

    updateDiagnosticQuestion: (
      questionId: string,
      payload: UpdateDiagnosticQuestionPayload,
    ) =>
      apiRequest<AdminDiagnosticQuestion>(
        `/api/admin/diagnostics/questions/${encodeURIComponent(questionId)}`,
        { method: "PATCH", body: payload },
      ),

    listPracticeExercises: (
      params: {
        skill_id?: string;
        difficulty?: string;
        question_type?: string;
        is_active?: boolean;
        limit?: number;
        offset?: number;
      } = {},
    ) =>
      apiRequest<PaginatedResponse<AdminPracticeExercise>>(
        "/api/admin/practice/exercises",
        { query: params },
      ),

    generatePracticeExercises: (payload: GeneratePracticeExercisesPayload) =>
      apiRequest<GeneratePracticeExercisesResponse>(
        "/api/admin/practice/generate",
        { method: "POST", body: payload },
      ),

    updatePracticeExercise: (
      exerciseId: string,
      payload: UpdatePracticeExercisePayload,
    ) =>
      apiRequest<AdminPracticeExercise>(
        `/api/admin/practice/exercises/${encodeURIComponent(exerciseId)}`,
        { method: "PATCH", body: payload },
      ),
  },

  practice: {
    publicDetail: (exerciseId: string) =>
      apiRequest<PracticeExercisePublic>(
        `/api/practice/${encodeURIComponent(exerciseId)}`,
        { skipAuth: true },
      ),
  },

  courses: {
    list: (params: {
      q?: string;
      department?: string;
      course_type?: string;
      credits?: number;
      semester?: string;
      skill_id?: string;
      sort_by?: string;
      sort_order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {}) =>
      apiRequest<PaginatedResponse<CourseItem>>("/api/courses", {
        query: params,
        skipAuth: true,
      }),

    detail: (courseCode: string) =>
      apiRequest<CourseItem>(`/api/courses/${encodeURIComponent(courseCode)}`, {
        skipAuth: true,
      }),

    skills: (courseCode: string) =>
      apiRequest<CourseSkillsResponse>(
        `/api/courses/${encodeURIComponent(courseCode)}/skills`,
        { skipAuth: true },
      ),
  },

  resources: {
    list: (params: {
      q?: string;
      skill_id?: string;
      difficulty?: string;
      source_type?: string;
      sort_by?: string;
      sort_order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {}) =>
      apiRequest<PaginatedResponse<ResourceItem>>("/api/resources", {
        query: params,
        skipAuth: true,
      }),

    detail: (resourceId: string) =>
      apiRequest<ResourceItem>(
        `/api/resources/${encodeURIComponent(resourceId)}`,
        { skipAuth: true },
      ),
  },
};
