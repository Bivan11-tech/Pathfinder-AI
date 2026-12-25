import { describe, expect, it } from "vitest";
import { getProfileInvalidationKeys } from "@/lib/api/invalidations";
import { chatMessageSchema, feedbackSchema, profileUpdateSchema } from "../profile";

describe("Phase 5 schemas & invalidations", () => {
  it("defaults replan to false and enforces profile bounds", () => {
    const valid = profileUpdateSchema.safeParse({
      name: "Aarav",
      branch: "CSE",
      current_year: 3,
      current_semester: 5,
      cgpa: 8.1,
      target_goal: "SDE",
      weekly_hours_available: 12,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.replan).toBe(false);
    }

    expect(
      profileUpdateSchema.safeParse({
        name: "Aarav",
        branch: "CSE",
        current_year: 3,
        current_semester: 5,
        cgpa: 10.5,
        target_goal: "SDE",
        weekly_hours_available: 12,
      }).success,
    ).toBe(false);

    expect(
      profileUpdateSchema.safeParse({
        name: "Aarav",
        branch: "CSE",
        current_year: 3,
        current_semester: 5,
        cgpa: 8,
        target_goal: "SDE",
        weekly_hours_available: 200,
      }).success,
    ).toBe(false);
  });

  it("validates feedback types, rating 1-5, and chat message length", () => {
    expect(
      feedbackSchema.safeParse({
        feedback_type: "ai_buddy",
        reference_id: "sess_1",
        rating: 5,
        comment: "Helpful!",
      }).success,
    ).toBe(true);
    expect(
      feedbackSchema.safeParse({
        feedback_type: "ai_buddy",
        reference_id: "sess_1",
        rating: 6,
      }).success,
    ).toBe(false);
    expect(chatMessageSchema.safeParse({ message: "   " }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ message: "a".repeat(4001) }).success).toBe(false);
  });

  it("invalidates plans on profile update only when replanned", () => {
    const noReplan = JSON.stringify(getProfileInvalidationKeys("S1", false));
    expect(noReplan).toContain("eligible-courses");
    expect(noReplan).not.toContain('"plan"');
    expect(noReplan).not.toContain("plan-history");

    const replanned = JSON.stringify(getProfileInvalidationKeys("S1", true));
    expect(replanned).toContain('"plan"');
    expect(replanned).toContain("plan-history");
  });
});
