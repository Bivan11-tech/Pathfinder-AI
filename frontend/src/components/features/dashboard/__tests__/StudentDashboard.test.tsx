import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StudentDashboard } from "../StudentDashboard";
import type { DashboardResponse } from "@/types/api";

vi.mock("@/components/providers/AuthProvider", () => ({
  useAuth: () => ({
    user: {
      user_id: "u1",
      email: "student@uni.edu",
      role: "student",
      is_active: true,
      student_id: "S1024",
      created_at: null,
    },
    status: "authenticated",
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

vi.mock("@/components/features/dashboard/SkillProficiencyChart", () => ({
  SkillProficiencyChart: () => <div data-testid="skill-chart">Skill Chart</div>,
}));

const mockDashboard: DashboardResponse = {
  student: {
    student_id: "S1024",
    name: "Aarav Sharma",
    branch: "Chemical Engineering",
    current_year: 3,
    current_semester: 5,
    cgpa: 7.8,
    completed_courses: [{ code: "CS101", grade: "B" }],
    target_goal: "SDE",
    declared_interests: ["ml"],
    weekly_hours_available: 8,
    constraints: {},
    preferences: {},
  },
  active_plan: null,
  skill_proficiencies: {},
  skill_gaps: [],
  mastery_summary: {
    tracked_skills_count: 0,
    verified_skills_count: 0,
    self_declared_only_skills_count: 0,
    average_proficiency_score: null,
    total_evidence_count: 0,
    submitted_diagnostics_count: 0,
    practice_attempts_count: 0,
    completed_courses_count: 1,
    activity_count: 0,
    completed_activities_count: 0,
    total_logged_minutes: 0,
  },
  recent_activities: [],
  recent_adaptations: [
    {
      version: 2,
      status: "proposed",
      is_active: false,
      parent_version: 1,
      created_reason: "Quiz adaptation",
      adaptation_metadata: { summary: "1 added, 0 removed" },
      created_at: "2026-12-20T00:00:00Z",
    },
  ],
  recommended_next_actions: [
    {
      action_type: "take_diagnostic",
      title: "Take your diagnostic assessment",
      reason: "No submitted diagnostic attempts yet.",
      endpoint: "/api/students/S1024/diagnostic",
    },
    {
      action_type: "generate_plan",
      title: "Generate your personalised roadmap",
      reason: "No active learning plan exists yet.",
      endpoint: "/api/students/S1024/plan/generate",
    },
    {
      action_type: "close_skill_gap",
      title: "Focus on DBMS",
      reason: "Gap detected.",
      skill_id: "dbms",
      endpoint: "/api/students/S1024/recommended-resources?skill_id=databases",
    },
  ],
};

vi.mock("@/lib/api/endpoints", () => ({
  api: {
    students: {
      dashboard: vi.fn().mockImplementation(async () => mockDashboard),
    },
  },
}));

describe("StudentDashboard", () => {
  it("shows honest empty states, proposed banner, and phase-gated next actions", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <StudentDashboard />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    });

    // Proposed banner rendered honestly
    expect(screen.getByText(/Proposed roadmap v2 awaits review/i)).toBeInTheDocument();

    // Unassessed KPI displays honest dash & 0m (no fake streak/hours)
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("0m")).toBeInTheDocument();

    // All dashboard actions are now live in Phase 4
    const reviewLink = screen.getByRole("link", { name: /review plan/i });
    expect(reviewLink).toHaveAttribute("href", "/plan?version=2");

    const openLinks = screen.getAllByRole("link", { name: /open/i });
    expect(openLinks[0]).toHaveAttribute("href", "/diagnostic");
    expect(openLinks[1]).toHaveAttribute("href", "/plan");
    expect(openLinks[2]).toHaveAttribute(
      "href",
      "/resources?tab=recommended&skill_id=databases",
    );
  });
});
