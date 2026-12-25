import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetClientStateForTests } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { tokenStore } from "@/lib/api/tokenStore";
import { adminStudentUpdateSchema } from "../admin";

function okJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("admin schema safety", () => {
  it("defaults admin update replan to false (prevents accidental unwrapped LLM 500)", () => {
    const parsed = adminStudentUpdateSchema.safeParse({
      name: "Aarav",
      branch: "CSE",
      current_year: 3,
      current_semester: 5,
      cgpa: 8.0,
      target_goal: "SDE",
      weekly_hours_available: 10,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.replan).toBe(false);
    }
  });
});

describe("E2E learning loop API contract (mocked transport)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    tokenStore.clear();
    _resetClientStateForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("completes login -> onboard -> activity -> diagnostic -> practice -> mastery -> plan -> chat -> logout", async () => {
    const calls: Array<{ method: string; url: string }> = [];
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url });

      if (url.endsWith("/api/auth/login")) {
        return okJson({
          user: { user_id: "u1", email: "s@uni.edu", role: "student", is_active: true, student_id: null, created_at: null },
          tokens: { access_token: "acc1", refresh_token: "ref1", token_type: "bearer", expires_in: 1800 },
        });
      }
      if (url.endsWith("/api/students/onboard")) {
        return okJson({ student_id: "S900", target_goal: "SDE", proficiencies: {}, gaps: [], eligible_course_count: 2 }, 201);
      }
      if (url.endsWith("/api/students/S900/activities") && method === "POST") {
        return okJson({ activity_id: 1, student_id: "S900", resource_id: "RES01", activity_type: "learning_started", duration_minutes: 30, completed: false, completion_percentage: 50, created_at: null }, 201);
      }
      if (url.includes("/api/students/S900/diagnostic?")) {
        return okJson({ attempt_id: "diag_1", student_id: "S900", target_goal: "SDE", status: "in_progress", started_at: null, question_count: 1, questions: [] });
      }
      if (url.endsWith("/api/students/S900/diagnostic/submit")) {
        return okJson({ attempt_id: "diag_1", student_id: "S900", status: "submitted", total_score: 100, earned_marks: 1, total_marks: 1, skill_summary: {}, responses: [], plan_status: "generated", plan_version: 1, plan: {} });
      }
      if (url.endsWith("/api/students/S900/practice/pe_1/submit")) {
        return okJson({ attempt_id: 7, student_id: "S900", exercise_id: "pe_1", skill_id: "dsa", attempt_number: 1, is_correct: true, score: 10, max_score: 10, score_percentage: 100, feedback: "ok", evidence_recorded: true, evidence_weight: 0.7, created_at: null });
      }
      if (url.endsWith("/api/students/S900/mastery")) {
        return okJson({ student_id: "S900", summary: { tracked_skills_count: 1, assessed_skills_count: 1, verified_skills_count: 1, mastered_skills_count: 1, unassessed_completed_course_skills_count: 0, average_proficiency_score: 100 }, config: { verified_reliability_threshold: 0.6, source_reliability_defaults: {}, note: "" }, skills: [] });
      }
      if (url.includes("/api/students/S900/plan/generate?reason=")) {
        return okJson({ student_id: "S900", version: 1, status: "active", is_active: true, parent_version: null, created_reason: "Baseline", plan_payload: {} });
      }
      if (url.endsWith("/api/chat/S900")) {
        return okJson({ student_id: "S900", session_id: "sess_1", reply: { session_id: "sess_1", reply: "Focus on DSA." }, recent_messages: [] });
      }
      if (url.endsWith("/api/auth/logout")) {
        return okJson({ status: "logged_out", revoked_tokens: 1 });
      }
      return okJson({});
    });
    vi.stubGlobal("fetch", fetchMock);

    const auth = await api.auth.login({ email: "s@uni.edu", password: "Password123!" });
    tokenStore.setTokens(auth.tokens.access_token, auth.tokens.refresh_token);

    const onboard = await api.students.onboard({
      student_id: "S900",
      name: "Test Student",
      branch: "CSE",
      current_year: 2,
      current_semester: 3,
      cgpa: 8.5,
      completed_courses: ["CS101"],
      target_goal: "SDE",
      declared_interests: [],
      weekly_hours_available: 10,
      constraints: {},
      preferences: {},
      initial_skills: [],
    });
    expect(onboard.student_id).toBe("S900");

    await api.students.createActivity("S900", {
      resource_id: "RES01",
      activity_type: "learning_started",
      duration_minutes: 30,
      completed: false,
      completion_percentage: 50,
    });
    await api.students.startDiagnostic("S900", { limit: 1 });
    const diagSub = await api.students.submitDiagnostic("S900", {
      attempt_id: "diag_1",
      answers: [{ question_id: "dq_1", submitted_answer: "A" }],
    });
    expect(diagSub.total_score).toBe(100);

    const pracSub = await api.students.submitPractice("S900", "pe_1", "O(log n)");
    expect(pracSub.evidence_weight).toBe(0.7);

    const mastery = await api.students.mastery("S900");
    expect(mastery.summary.verified_skills_count).toBe(1);

    const plan = await api.students.generatePlan("S900", "Baseline");
    expect(plan.version).toBe(1);

    const chat = await api.chat.sendMessage("S900", { message: "What next?" });
    expect(chat.reply.reply).toBe("Focus on DSA.");

    await api.auth.logout(tokenStore.getRefreshToken());
    tokenStore.clear();
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(calls.some((c) => c.url.includes("/api/students/S900/plan/generate?reason=Baseline"))).toBe(true);
  });
});
