/**
 * Centralized TanStack Query keys.
 * All user-owned keys are explicitly scoped by user_id or student_id
 * so cache isolation holds even across account switches.
 */

export const queryKeys = {
  health: () => ["health"] as const,

  auth: {
    me: () => ["auth", "me"] as const,
  },

  courses: {
    all: () => ["courses"] as const,
    list: (filters: Record<string, unknown>) => ["courses", "list", filters] as const,
    detail: (courseCode: string) => ["courses", "detail", courseCode] as const,
  },

  resources: {
    all: () => ["resources"] as const,
    list: (filters: Record<string, unknown>) => ["resources", "list", filters] as const,
    detail: (resourceId: string) => ["resources", "detail", resourceId] as const,
  },

  student: (studentId: string) => ["student", studentId] as const,
  dashboard: (studentId: string) => ["student", studentId, "dashboard"] as const,
  profile: (studentId: string) => ["student", studentId, "profile"] as const,
  eligibleCourses: (studentId: string, targetSemester?: string | null) =>
    ["student", studentId, "eligible-courses", targetSemester ?? "all"] as const,
  recommendedResources: (studentId: string, filters?: Record<string, unknown>) =>
    ["student", studentId, "recommended-resources", filters ?? {}] as const,
  activities: (studentId: string, filters?: Record<string, unknown>) =>
    ["student", studentId, "activities", filters ?? {}] as const,
  progress: (studentId: string) => ["student", studentId, "progress"] as const,
  mastery: (studentId: string) => ["student", studentId, "mastery"] as const,
  masterySkill: (studentId: string, skillId: string) =>
    ["student", studentId, "mastery", skillId] as const,
  evidence: (studentId: string, filters?: Record<string, unknown>) =>
    ["student", studentId, "evidence", filters ?? {}] as const,
  plan: (studentId: string, version?: number | null) =>
    ["student", studentId, "plan", version ?? "active"] as const,
  planHistory: (studentId: string) => ["student", studentId, "plan-history"] as const,
  planCompare: (studentId: string, versionA: number, versionB: number) =>
    ["student", studentId, "plan-compare", versionA, versionB] as const,
  diagnosticHistory: (studentId: string) =>
    ["student", studentId, "diagnostic-history"] as const,
  practiceQueue: (studentId: string, filters?: Record<string, unknown>) =>
    ["student", studentId, "practice", filters ?? {}] as const,
  practiceHistory: (studentId: string, skillId?: string | null) =>
    ["student", studentId, "practice-history", skillId ?? "all"] as const,
  chatSessions: (studentId: string) => ["student", studentId, "chat", "sessions"] as const,
  chatSession: (studentId: string, sessionId: string) =>
    ["student", studentId, "chat", "sessions", sessionId] as const,
  feedback: (studentId: string, filters?: Record<string, unknown>) =>
    ["student", studentId, "feedback", filters ?? {}] as const,
} as const;
