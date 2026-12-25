import { describe, expect, it } from "vitest";
import { getPasswordStrength, loginSchema, registerSchema } from "../auth";
import { onboardingSchema } from "../onboarding";

describe("auth schemas", () => {
  it("validates login credentials", () => {
    expect(loginSchema.safeParse({ email: "a@b.edu", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "bad", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.edu", password: "" }).success).toBe(false);
  });

  it("enforces min 8 char password on register", () => {
    expect(registerSchema.safeParse({ email: "a@b.edu", password: "short" }).success).toBe(
      false,
    );
    expect(
      registerSchema.safeParse({ email: "a@b.edu", password: "StrongPassword1!" }).success,
    ).toBe(true);
  });

  it("scores password strength", () => {
    expect(getPasswordStrength("abc").score).toBe(0);
    expect(getPasswordStrength("StrongP@ss1").score).toBe(4);
  });
});

describe("onboarding schema", () => {
  const validPayload = {
    student_id: "S2026_01",
    name: "Ananya Verma",
    branch: "CSE",
    current_year: 2,
    current_semester: 4,
    cgpa: 8.2,
    target_goal: "SDE",
    declared_interests: ["ML"],
    weekly_hours_available: 12,
    completed_courses: ["CS101"],
    initial_skills: [
      { skill_id: "dbms", proficiency_score: 60, source_type: "self_declared" as const },
    ],
  };

  it("accepts valid payload and normalizes legacy skill alias", () => {
    const parsed = onboardingSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.initial_skills[0]?.skill_id).toBe("databases");
      expect(parsed.data.initial_skills[0]?.source_type).toBe("self_declared");
    }
  });

  it("rejects out-of-bounds cgpa, semester, hours, and non-string completed_courses", () => {
    expect(onboardingSchema.safeParse({ ...validPayload, cgpa: 10.5 }).success).toBe(false);
    expect(
      onboardingSchema.safeParse({ ...validPayload, current_semester: 11 }).success,
    ).toBe(false);
    expect(
      onboardingSchema.safeParse({ ...validPayload, weekly_hours_available: 200 }).success,
    ).toBe(false);
    expect(
      onboardingSchema.safeParse({
        ...validPayload,
        completed_courses: [{ code: "CS101", grade: "A" }],
      }).success,
    ).toBe(false);
  });

  it("prevents non-self_declared source_type during student onboarding", () => {
    const parsed = onboardingSchema.safeParse({
      ...validPayload,
      initial_skills: [
        { skill_id: "dsa", proficiency_score: 95, source_type: "diagnostic_quiz" },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});
