import { describe, expect, it } from "vitest";
import { queryKeys } from "@/lib/api/queryKeys";
import { getSkillLabel, normalizeSkillId } from "@/lib/constants/skillMeta";
import { resolveAuthRedirect } from "@/lib/utils/routing";
import type { UserResponse } from "@/types/api";

const unlinkedStudent: UserResponse = {
  user_id: "u1",
  email: "new@uni.edu",
  role: "student",
  is_active: true,
  student_id: null,
  created_at: null,
};

const linkedStudent: UserResponse = {
  ...unlinkedStudent,
  student_id: "S1024",
};

const adminUser: UserResponse = {
  user_id: "u_admin",
  email: "admin@uni.edu",
  role: "admin",
  is_active: true,
  student_id: null,
  created_at: null,
};

describe("resolveAuthRedirect", () => {
  it("allows unauthenticated users on public routes and redirects protected ones", () => {
    expect(resolveAuthRedirect(null, "/")).toBeNull();
    expect(resolveAuthRedirect(null, "/courses")).toBeNull();
    expect(resolveAuthRedirect(null, "/resources")).toBeNull();
    expect(resolveAuthRedirect(null, "/login")).toBeNull();
    expect(resolveAuthRedirect(null, "/dashboard")).toBe("/login");
    expect(resolveAuthRedirect(null, "/onboarding")).toBe("/login");
    expect(resolveAuthRedirect(null, "/admin")).toBe("/login");
  });

  it("forces unlinked students to /onboarding", () => {
    expect(resolveAuthRedirect(unlinkedStudent, "/login")).toBe("/onboarding");
    expect(resolveAuthRedirect(unlinkedStudent, "/dashboard")).toBe("/onboarding");
    expect(resolveAuthRedirect(unlinkedStudent, "/admin")).toBe("/onboarding");
    expect(resolveAuthRedirect(unlinkedStudent, "/onboarding")).toBeNull();
  });

  it("routes linked students to /dashboard and blocks /admin and /onboarding", () => {
    expect(resolveAuthRedirect(linkedStudent, "/login")).toBe("/dashboard");
    expect(resolveAuthRedirect(linkedStudent, "/onboarding")).toBe("/dashboard");
    expect(resolveAuthRedirect(linkedStudent, "/admin")).toBe("/dashboard");
    expect(resolveAuthRedirect(linkedStudent, "/dashboard")).toBeNull();
    expect(resolveAuthRedirect(linkedStudent, "/courses")).toBeNull();
  });

  it("routes admin to /admin and blocks student-only routes", () => {
    expect(resolveAuthRedirect(adminUser, "/login")).toBe("/admin");
    expect(resolveAuthRedirect(adminUser, "/onboarding")).toBe("/admin");
    expect(resolveAuthRedirect(adminUser, "/dashboard")).toBe("/admin");
    expect(resolveAuthRedirect(adminUser, "/admin")).toBeNull();
    expect(resolveAuthRedirect(adminUser, "/admin/diagnostics")).toBeNull();
  });
});

describe("queryKeys & skillMeta", () => {
  it("scopes student query keys distinctly by student_id", () => {
    expect(queryKeys.dashboard("S1")).not.toEqual(queryKeys.dashboard("S2"));
    expect(queryKeys.mastery("S1")).toEqual(["student", "S1", "mastery"]);
    expect(queryKeys.chatSession("S1", "sess_a")).toEqual([
      "student",
      "S1",
      "chat",
      "sessions",
      "sess_a",
    ]);
  });

  it("normalizes legacy aliases and formats unseeded goal skills", () => {
    expect(normalizeSkillId("dbms")).toBe("databases");
    expect(normalizeSkillId("linear_algebra")).toBe("linear_alg");
    expect(getSkillLabel("dbms")).toBe("Database Management Systems");
    expect(getSkillLabel("probability_stats")).toBe("Probability & Statistics");
    expect(getSkillLabel("custom_topic")).toBe("Custom Topic");
  });
});
