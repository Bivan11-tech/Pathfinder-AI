import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoadmapHub } from "../RoadmapHub";
import type { PlanHistoryResponse, StudentPlanResponse } from "@/types/api";

const replaceMock = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => mockSearchParams,
}));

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

const planHistoryMock = vi.fn<() => Promise<PlanHistoryResponse>>();
const planMock = vi.fn<() => Promise<StudentPlanResponse>>();

vi.mock("@/lib/api/endpoints", () => ({
  api: {
    students: {
      planHistory: () => planHistoryMock(),
      plan: () => planMock(),
      generatePlan: vi.fn(),
      acceptPlan: vi.fn(),
      rejectPlan: vi.fn(),
      comparePlans: vi.fn(),
      submitSignal: vi.fn(),
    },
  },
}));

describe("RoadmapHub safety & state transitions", () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams();
    planHistoryMock.mockReset();
    planMock.mockReset();
    replaceMock.mockReset();
  });

  it("never calls GET /plan automatically when plan history is empty", async () => {
    planHistoryMock.mockResolvedValue({
      student_id: "S1024",
      total: 0,
      versions: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RoadmapHub />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Generate your baseline roadmap/i)).toBeInTheDocument();
    });
    expect(planMock).not.toHaveBeenCalled();
  });

  it("shows explicit Proposed decision controls without silently overwriting active plan", async () => {
    mockSearchParams = new URLSearchParams("version=2");
    planHistoryMock.mockResolvedValue({
      student_id: "S1024",
      total: 2,
      versions: [
        {
          version: 2,
          status: "proposed",
          is_active: false,
          parent_version: 1,
          created_reason: "Adapted after quiz",
          adaptation_metadata: { summary: "1 added, 0 removed, 0 modified item(s)." },
          accepted_at: null,
          created_at: "2026-12-25T00:00:00Z",
        },
        {
          version: 1,
          status: "active",
          is_active: true,
          parent_version: null,
          created_reason: "Initial plan",
          adaptation_metadata: null,
          accepted_at: "2026-12-24T00:00:00Z",
          created_at: "2026-12-24T00:00:00Z",
        },
      ],
    });
    planMock.mockResolvedValue({
      student_id: "S1024",
      version: 2,
      status: "proposed",
      is_active: false,
      parent_version: 1,
      created_reason: "Adapted after quiz",
      adaptation_metadata: {
        summary: "1 added, 0 removed, 0 modified item(s).",
        reasoning: "Low score triggered targeted practice.",
      },
      plan_payload: {
        goal_summary: "Focus on DSA",
        semesters: [],
        validation: { is_valid: true, violations: [], errors: [], warnings: [] },
      },
      versions: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RoadmapHub />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Reviewing proposed plan v2 \(your active plan is unchanged\)/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Accept v2/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reject/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Compare with v1/i })).toBeInTheDocument();
    expect(screen.getByText(/Low score triggered targeted practice/i)).toBeInTheDocument();
    expect(screen.getByText(/All deterministic rules passed/i)).toBeInTheDocument();
  });
});
