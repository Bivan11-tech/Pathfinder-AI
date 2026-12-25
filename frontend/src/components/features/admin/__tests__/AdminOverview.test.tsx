import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminOverview } from "../AdminOverview";

vi.mock("@/components/providers/AuthProvider", () => ({
  useAuth: () => ({
    user: {
      user_id: "u_admin",
      email: "admin@uni.edu",
      role: "admin",
      is_active: true,
      student_id: null,
      created_at: null,
    },
    status: "authenticated",
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

const resetMock = vi.fn();

vi.mock("@/lib/api/endpoints", () => ({
  api: {
    health: vi.fn().mockResolvedValue({
      status: "ok",
      database_connected: true,
      llm_configured: false,
      llm_status: "not_configured",
      model: "openai/gpt-4o-mini",
      environment: "development",
    }),
    admin: {
      resetDatabase: () => resetMock(),
    },
  },
}));

describe("AdminOverview", () => {
  beforeEach(() => {
    resetMock.mockReset();
    resetMock.mockResolvedValue({ status: "reset_complete" });
  });

  it("requires typed RESET before invoking POST /api/admin/reset", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminOverview />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /reset seed data/i }));

    const input = await screen.findByLabelText(/type reset to confirm/i);
    fireEvent.change(input, { target: { value: "reset" } }); // lowercase should be rejected
    fireEvent.click(screen.getByRole("button", { name: /confirm reset/i }));
    expect(resetMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "RESET" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm reset/i }));

    await waitFor(() => {
      expect(resetMock).toHaveBeenCalledTimes(1);
    });
  });
});
