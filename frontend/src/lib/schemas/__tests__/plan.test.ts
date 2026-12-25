import { describe, expect, it } from "vitest";
import { getPlanInvalidationKeys, getSignalInvalidationKeys } from "@/lib/api/invalidations";
import { signalFormSchema, signalTypeRecordsEvidence } from "../plan";

describe("plan & signal schemas", () => {
  it("distinguishes mastery vs non-mastery signal types", () => {
    expect(signalTypeRecordsEvidence("quiz_score")).toBe(true);
    expect(signalTypeRecordsEvidence("assessment_score")).toBe(true);
    expect(signalTypeRecordsEvidence("project_checkpoint")).toBe(true);
    expect(signalTypeRecordsEvidence("resource_completion")).toBe(false);
    expect(signalTypeRecordsEvidence("time_spent")).toBe(false);
    expect(signalTypeRecordsEvidence("repeated_errors")).toBe(false);
  });

  it("defaults auto_accept to false, normalizes alias, and validates score bounds", () => {
    const parsed = signalFormSchema.safeParse({
      skill_id: "dbms",
      signal_type: "quiz_score",
      score: 82,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.skill_id).toBe("databases");
      expect(parsed.data.auto_accept).toBe(false);
    }

    expect(
      signalFormSchema.safeParse({
        skill_id: "dsa",
        signal_type: "quiz_score",
        score: 120,
      }).success,
    ).toBe(false);
  });

  it("scopes signal invalidations based on whether evidence is recorded", () => {
    const masteryKeys = JSON.stringify(getSignalInvalidationKeys("S1", true));
    expect(masteryKeys).toContain("mastery");
    expect(masteryKeys).toContain("evidence");
    expect(masteryKeys).toContain("plan-history");

    const nonMasteryKeys = JSON.stringify(getSignalInvalidationKeys("S1", false));
    expect(nonMasteryKeys).not.toContain("mastery");
    expect(nonMasteryKeys).not.toContain("evidence");
    expect(nonMasteryKeys).toContain("plan-history");

    const planKeys = JSON.stringify(getPlanInvalidationKeys("S1"));
    expect(planKeys).toContain("plan-compare");
  });
});
