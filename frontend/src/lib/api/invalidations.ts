import { queryKeys } from "./queryKeys";

/**
 * Explicit mutation invalidation helpers matching actual backend side effects.
 * - Logging/editing learning activities NEVER creates mastery evidence.
 * - Submitting diagnostics records verified evidence, snapshot, and triggers plan generation.
 * - Submitting practice records practice evidence and snapshot (does NOT regenerate plan).
 * - Plan generate / accept / reject affect dashboard, plan versions, and plan history.
 * - Submitting an adaptation signal may also record mastery evidence (for non-activity signals).
 */
export function getActivityInvalidationKeys(studentId: string) {
  return [
    queryKeys.dashboard(studentId),
    queryKeys.progress(studentId),
    ["student", studentId, "activities"] as const,
  ] as const;
}

export function getDiagnosticInvalidationKeys(studentId: string) {
  return [
    queryKeys.dashboard(studentId),
    queryKeys.mastery(studentId),
    ["student", studentId, "evidence"] as const,
    queryKeys.diagnosticHistory(studentId),
    ["student", studentId, "plan"] as const,
    queryKeys.planHistory(studentId),
  ] as const;
}

export function getPracticeInvalidationKeys(studentId: string) {
  return [
    queryKeys.dashboard(studentId),
    queryKeys.mastery(studentId),
    ["student", studentId, "evidence"] as const,
    ["student", studentId, "practice-history"] as const,
  ] as const;
}

export function getPlanInvalidationKeys(studentId: string) {
  return [
    queryKeys.dashboard(studentId),
    ["student", studentId, "plan"] as const,
    queryKeys.planHistory(studentId),
    ["student", studentId, "plan-compare"] as const,
  ] as const;
}

export function getSignalInvalidationKeys(studentId: string, recordsEvidence: boolean) {
  const base = getPlanInvalidationKeys(studentId);
  if (!recordsEvidence) return base;
  return [
    ...base,
    queryKeys.mastery(studentId),
    ["student", studentId, "evidence"] as const,
  ] as const;
}

export function getProfileInvalidationKeys(studentId: string, replanned: boolean) {
  const base = [
    queryKeys.profile(studentId),
    queryKeys.dashboard(studentId),
    ["student", studentId, "eligible-courses"] as const,
  ] as const;
  if (!replanned) return base;
  return [
    ...base,
    ["student", studentId, "plan"] as const,
    queryKeys.planHistory(studentId),
  ] as const;
}
