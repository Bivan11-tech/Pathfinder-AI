import type { StartDiagnosticResponse } from "@/types/api";

/**
 * Tab-scoped storage for active diagnostic attempts.
 * Why: The backend does NOT persist served questions on GET /diagnostic,
 * so in_progress attempts cannot be resumed server-side across tabs/devices.
 * Only holds public questions (no answer keys). Cleared on submit or logout.
 */

const PREFIX = "pathfinder.diag_attempt";

function storageKey(studentId: string, attemptId: string): string {
  return `${PREFIX}.${studentId}.${attemptId}`;
}

export function saveActiveDiagnosticDraft(attempt: StartDiagnosticResponse): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      storageKey(attempt.student_id, attempt.attempt_id),
      JSON.stringify(attempt),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveDiagnosticDraft(
  studentId: string,
  attemptId: string,
): StartDiagnosticResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey(studentId, attemptId));
    if (!raw) return null;
    return JSON.parse(raw) as StartDiagnosticResponse;
  } catch {
    return null;
  }
}

export function clearActiveDiagnosticDraft(studentId: string, attemptId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(storageKey(studentId, attemptId));
  } catch {
    // Ignore
  }
}

export function clearAllDiagnosticDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(`${PREFIX}.`)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}
