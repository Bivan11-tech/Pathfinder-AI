import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MasteryOverview } from "../MasteryOverview";
import { PracticeRunner } from "../../practice/PracticeRunner";
import type {
  EvidenceListResponse,
  MasteryOverviewResponse,
  PracticeExercisePublic,
  PracticeSubmitResponse,
} from "@/types/api";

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

const mockMastery: MasteryOverviewResponse = {
  student_id: "S1024",
  summary: {
    tracked_skills_count: 2,
    assessed_skills_count: 1,
    verified_skills_count: 1,
    mastered_skills_count: 0,
    unassessed_completed_course_skills_count: 1,
    average_proficiency_score: 72,
  },
  config: {
    verified_reliability_threshold: 0.65,
    source_reliability_defaults: {
      custom_server_source: 0.88,
      self_declared: 0.3,
    },
    note: "Server-provided honesty note.",
  },
  skills: [
    {
      skill_id: "dsa",
      skill_name: "Data Structures & Algorithms",
      category: "Programming",
      proficiency_score: 72,
      mastery_level: "proficient",
      confidence: 0.78,
      evidence_count: 1,
      verified_evidence_count: 1,
      self_declared_evidence_count: 0,
      has_verified_evidence: true,
      max_reliability: 1.0,
      source_breakdown: {},
      covered_by_completed_courses: [],
      historical_progression: [],
      recommended_next_action: {
        action_type: "advance_practice",
        title: "Practice more",
        reason: "Reach mastery",
        endpoint: "/api/students/S1024/practice?skill_id=dsa",
      },
    },
    {
      skill_id: "prog_fund",
      skill_name: "Programming Fundamentals",
      category: "Programming",
      proficiency_score: null,
      mastery_level: "unassessed",
      confidence: 0,
      evidence_count: 0,
      verified_evidence_count: 0,
      self_declared_evidence_count: 0,
      has_verified_evidence: false,
      max_reliability: 0,
      source_breakdown: {},
      covered_by_completed_courses: ["CS101"],
      historical_progression: [],
      recommended_next_action: {
        action_type: "take_diagnostic",
        title: "Verify prog_fund",
        reason: "Course only",
        endpoint: "/api/students/S1024/diagnostic?skill_id=prog_fund",
      },
    },
  ],
};

const mockEvidence: EvidenceListResponse = {
  student_id: "S1024",
  total: 0,
  limit: 20,
  offset: 0,
  items: [],
};

const mockExercise: PracticeExercisePublic = {
  exercise_id: "pe_1",
  skill_id: "dsa",
  title: "Binary Search Time",
  description: "Pick the worst-case complexity.",
  difficulty: "beginner",
  question_type: "mcq",
  content: { prompt: "Worst case of binary search?", options: ["O(log n)", "O(n)"] },
  max_score: 10,
  estimated_minutes: 5,
};

const mockPracticeResult: PracticeSubmitResponse = {
  attempt_id: 42,
  student_id: "S1024",
  exercise_id: "pe_1",
  skill_id: "dsa",
  attempt_number: 1,
  is_correct: true,
  score: 10,
  max_score: 10,
  score_percentage: 100,
  feedback: "Exact server feedback!",
  evidence_recorded: true,
  evidence_weight: 0.85,
  created_at: "2026-12-25T00:00:00Z",
};

vi.mock("@/lib/api/endpoints", () => ({
  api: {
    students: {
      mastery: vi.fn().mockImplementation(async () => mockMastery),
      evidence: vi.fn().mockImplementation(async () => mockEvidence),
      submitPractice: vi.fn().mockImplementation(async () => mockPracticeResult),
    },
    practice: {
      publicDetail: vi.fn().mockImplementation(async () => mockExercise),
    },
  },
}));

describe("MasteryOverview & PracticeRunner honesty", () => {
  it("renders server-returned config weights and separates completed courses from mastery", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MasteryOverview />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/verified threshold >= 0\.65/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/custom_server_source: 0\.88/i)).toBeInTheDocument();
    expect(screen.getByText("Server-provided honesty note.")).toBeInTheDocument();
    expect(screen.getByText("Course Only (Unassessed)")).toBeInTheDocument();
    expect(screen.getByText("CS101")).toBeInTheDocument();
  });

  it("displays exact server-returned evidence_weight rather than hardcoding 0.7", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PracticeRunner exerciseId="pe_1" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Binary Search Time")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("radio", { name: /O\(log n\)/i }));
    fireEvent.click(screen.getByRole("button", { name: /submit answer/i }));

    await waitFor(() => {
      expect(screen.getByText("Exact server feedback!")).toBeInTheDocument();
    });
    expect(screen.getByText("0.85")).toBeInTheDocument();
  });
});
