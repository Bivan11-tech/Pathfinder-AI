import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthForm } from "../AuthForm";

const replaceMock = vi.fn();
const loginMock = vi.fn();
const registerMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("@/components/providers/AuthProvider", () => ({
  useAuth: () => ({
    user: null,
    status: "unauthenticated",
    login: loginMock,
    register: registerMock,
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

describe("AuthForm", () => {
  it("shows accessible validation errors for invalid login input", async () => {
    render(<AuthForm mode="login" />);

    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/email is required/i)).toBeInTheDocument();
      expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    });
    expect(loginMock).not.toHaveBeenCalled();
  });

  it("shows password strength meter and min length validation on register", async () => {
    render(<AuthForm mode="register" />);

    const emailInput = screen.getByLabelText(/email/i);
    const pwInput = screen.getByLabelText(/^password$/i);

    fireEvent.change(emailInput, { target: { value: "student@uni.edu" } });
    fireEvent.change(pwInput, { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/password must be at least 8 characters/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/strength:/i)).toBeInTheDocument();
    expect(registerMock).not.toHaveBeenCalled();
  });
});
