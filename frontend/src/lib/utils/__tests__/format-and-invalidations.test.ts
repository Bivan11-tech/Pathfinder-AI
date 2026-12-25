import { describe, expect, it } from "vitest";
import { getActivityInvalidationKeys } from "@/lib/api/invalidations";
import { queryKeys } from "@/lib/api/queryKeys";
import {
  activityFormSchema,
  normalizeActivityPayload,
} from "@/lib/schemas/activity";
import {
  extractCompletedCourseCodes,
  formatActivityTypeLabel,
  formatMinutes,
  getSafeExternalUrl,
} from "@/lib/utils/format";

describe("format utilities", () => {
  it("formats durations accurately", () => {
    expect(formatMinutes(0)).toBe("0m");
    expect(formatMinutes(45)).toBe("45m");
    expect(formatMinutes(60)).toBe("1h");
    expect(formatMinutes(135)).toBe("2h 15m");
  });

  it("allows only http/https external URLs", () => {
    expect(getSafeExternalUrl("https://ocw.mit.edu/courses/6-006/")).toBe(
      "https://ocw.mit.edu/courses/6-006/",
    );
    expect(getSafeExternalUrl("http://example.com/resource")).toBe(
      "http://example.com/resource",
    );
    expect(getSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(getSafeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(getSafeExternalUrl("not-a-url")).toBeNull();
  });

  it("extracts completed course codes from string or object entries", () => {
    const codes = extractCompletedCourseCodes([
      "CS101",
      { code: "MA201", grade: "B" },
    ]);
    expect(Array.from(codes)).toEqual(["CS101", "MA201"]);
    expect(formatActivityTypeLabel("learning_completed")).toBe("Completed");
  });
});

describe("activity invalidations & schema", () => {
  it("invalidates dashboard, progress, and activities — NEVER mastery or evidence", () => {
    const keys = getActivityInvalidationKeys("S1024");
    expect(keys).toContainEqual(queryKeys.dashboard("S1024"));
    expect(keys).toContainEqual(queryKeys.progress("S1024"));
    expect(keys).toContainEqual(["student", "S1024", "activities"]);

    const serialized = JSON.stringify(keys);
    expect(serialized).not.toContain("mastery");
    expect(serialized).not.toContain("evidence");
  });

  it("enforces Pydantic bounds on activity entries and normalizes completion", () => {
    expect(
      activityFormSchema.safeParse({
        resource_id: "RES01",
        activity_type: "learning_started",
        duration_minutes: 601,
        completed: false,
        completion_percentage: 50,
      }).success,
    ).toBe(false);

    expect(
      activityFormSchema.safeParse({
        resource_id: "RES01",
        activity_type: "learning_started",
        duration_minutes: 30,
        completed: false,
        completion_percentage: 105,
      }).success,
    ).toBe(false);

    const parsed = activityFormSchema.parse({
      resource_id: "RES01",
      activity_type: "learning_started",
      duration_minutes: 40,
      completed: true,
      completion_percentage: 50,
    });
    expect(normalizeActivityPayload(parsed)).toEqual({
      resource_id: "RES01",
      activity_type: "learning_completed",
      duration_minutes: 40,
      completed: true,
      completion_percentage: 100,
    });
  });
});
