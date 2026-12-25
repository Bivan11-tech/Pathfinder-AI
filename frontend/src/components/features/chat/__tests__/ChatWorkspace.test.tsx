import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { SafeMarkdown } from "@/components/shared/SafeMarkdown";
import { ChatWorkspace } from "../ChatWorkspace";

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

const sendMessageMock = vi.fn();
const sessionsMock = vi.fn();
const sessionDetailMock = vi.fn();

vi.mock("@/lib/api/endpoints", () => ({
  api: {
    chat: {
      sendMessage: (...args: unknown[]) => sendMessageMock(...args),
      sessions: (...args: unknown[]) => sessionsMock(...args),
      sessionDetail: (...args: unknown[]) => sessionDetailMock(...args),
      deleteSession: vi.fn(),
    },
  },
}));

describe("SafeMarkdown", () => {
  it("blocks javascript: links and does not inject raw HTML", () => {
    const { container } = render(
      <SafeMarkdown
        content={`Hello <script>alert(1)</script> [bad](javascript:alert(1)) [ok](https://example.com)`}
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    const badLink = container.querySelector('a[href^="javascript:"]');
    expect(badLink).toBeNull();
    const okLink = screen.getByRole("link", { name: "ok" });
    expect(okLink).toHaveAttribute("href", "https://example.com/");
    expect(okLink).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("ChatWorkspace resilience", () => {
  beforeEach(() => {
    sendMessageMock.mockReset();
    sessionsMock.mockReset();
    sessionDetailMock.mockReset();
    sessionsMock.mockResolvedValue({
      student_id: "S1024",
      total: 0,
      sessions: [],
    });
    // jsdom lacks scrollIntoView
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("preserves draft and offers retry on 503 LLM unavailable", async () => {
    sendMessageMock.mockRejectedValueOnce(
      new ApiError({
        status: 503,
        code: "http_503",
        message: "AI Learning Buddy is temporarily unavailable.",
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatWorkspace />
      </QueryClientProvider>,
    );

    const box = screen.getByLabelText("Chat message");
    fireEvent.change(box, { target: { value: "Explain my DSA gap" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => {
      expect(screen.getByText(/temporarily unavailable \(503\)/i)).toBeInTheDocument();
    });
    expect(box).toHaveValue("Explain my DSA gap");
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("handles 429 rate limit cooldown gracefully", async () => {
    sendMessageMock.mockRejectedValueOnce(
      new ApiError({
        status: 429,
        code: "rate_limit_exceeded",
        message: "Rate limit exceeded: 20 per 1 minute",
        retryAfterSeconds: 15,
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ChatWorkspace />
      </QueryClientProvider>,
    );

    const box = screen.getByLabelText("Chat message");
    fireEvent.change(box, { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => {
      expect(screen.getByText(/Try again in 15s/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /send message/i })).toBeDisabled();
  });
});
