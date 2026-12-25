import { beforeEach, describe, expect, it } from "vitest";
import {
  getDiagnosticInvalidationKeys,
  getPracticeInvalidationKeys,
} from "../invalidations";
import { queryKeys } from "../queryKeys";
import {
  clearActiveDiagnosticDraft,
  clearAllDiagnosticDrafts,
  loadActiveDiagnosticDraft,
  saveActiveDiagnosticDraft,
} from "@/lib/utils/diagnosticStorage";
import type { StartDiagnosticResponse } from "@/types/api";

const sampleAttempt: StartDiagnosticResponse = {
  attempt_id: "diag_test1",
  student_id: "S1024",
  target_goal: "SDE",
  status: "in_progress",
  started_at: "2026-12-25T00:00:00Z",
  question_count: 1,
  questions: [
    {
      question_id: "dq_1",
      skill_id: "dsa",
      question_text: "What is binary search complexity?",
      question_type: "mcq",
      options: ["O(log n)", "O(n)"],
      difficulty: "beginner",
      marks: 1,
    },
  ],
};

describe("Phase 3 invalidations", () => {
  it("invalidates expected keys on diagnostic submit", () => {
    const keys = getDiagnosticInvalidationKeys("S1024");
    expect(keys).toContainEqual(queryKeys.dashboard("S1024"));
    expect(keys).toContainEqual(queryKeys.mastery("S1024"));
    expect(keys).toContainEqual(["student", "S1024", "evidence"]);
    expect(keys).toContainEqual(queryKeys.diagnosticHistory("S1024"));
    expect(keys).toContainEqual(["student", "S1024", "plan"]);
    expect(keys).toContainEqual(queryKeys.planHistory("S1024"));
  });

  it("invalidates mastery & evidence on practice submit without touching plans", () => {
    const keys = getPracticeInvalidationKeys("S1024");
    expect(keys).toContainEqual(queryKeys.dashboard("S1024"));
    expect(keys).toContainEqual(queryKeys.mastery("S1024"));
    expect(keys).toContainEqual(["student", "S1024", "evidence"]);
    expect(keys).toContainEqual(["student", "S1024", "practice-history"]);
    expect(JSON.stringify(keys)).not.toContain('"plan"');
  });
});

describe("diagnosticStorage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("saves, loads, clears individual and all drafts cleanly", () => {
    saveActiveDiagnosticDraft(sampleAttempt);
    expect(loadActiveDiagnosticDraft("S1024", "diag_test1")).toEqual(sampleAttempt);
    expect(loadActiveDiagnosticDraft("OTHER", "diag_test1")).toBeNull();

    clearActiveDiagnosticDraft("S1024", "diag_test1");
    expect(loadActiveDiagnosticDraft("S1024", "diag_test1")).toBeNull();

    saveActiveDiagnosticDraft(sampleAttempt);
    clearAllDiagnosticDrafts();
    expect(loadActiveDiagnosticDraft("S1024", "diag_test1")).toBeNull();
  });
});
