"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { isApiError } from "@/lib/api/errors";
import {
  getPasswordStrength,
  loginSchema,
  registerSchema,
  type LoginFormValues,
  type RegisterFormValues,
} from "@/lib/schemas/auth";
import { getPostAuthDestination } from "@/lib/utils/routing";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils/cn";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const isRegister = mode === "register";
  const router = useRouter();
  const { login, register: registerUser } = useAuth();
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  const form = useForm<LoginFormValues | RegisterFormValues>({
    resolver: zodResolver(isRegister ? registerSchema : loginSchema),
    defaultValues: { email: "", password: "" },
    mode: "onBlur",
  });

  const passwordValue = form.watch("password") ?? "";
  const strength = isRegister ? getPasswordStrength(passwordValue) : null;

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const onSubmit = form.handleSubmit(async (values) => {
    if (cooldownSeconds > 0) return;
    setSubmitError(null);
    try {
      const user = isRegister
        ? await registerUser(values.email, values.password)
        : await login(values.email, values.password);
      router.replace(getPostAuthDestination(user));
    } catch (error) {
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError("Unable to complete authentication. Please try again.");
      }
    }
  });

  const emailError = form.formState.errors.email?.message;
  const passwordError = form.formState.errors.password?.message;
  const isBusy = form.formState.isSubmitting;

  return (
    <Card className="w-full max-w-[420px] border-[var(--border-strong)]">
      <CardHeader className="space-y-2">
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mb-2 grid grid-cols-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1"
        >
          <Link
            href="/login"
            role="tab"
            aria-selected={!isRegister}
            className={cn(
              "rounded-[6px] py-1.5 text-center text-sm font-medium transition-colors",
              !isRegister
                ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            Sign in
          </Link>
          <Link
            href="/register"
            role="tab"
            aria-selected={isRegister}
            className={cn(
              "rounded-[6px] py-1.5 text-center text-sm font-medium transition-colors",
              isRegister
                ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            Create account
          </Link>
        </div>

        <CardTitle className="text-xl tracking-[-0.02em]">
          {isRegister ? "Create your student account" : "Welcome back"}
        </CardTitle>
        <CardDescription>
          {isRegister
            ? "Register with your email to set up your academic profile and baseline."
            : "Sign in to access your roadmap, catalog eligibility, and assessments."}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {submitError ? (
            <Alert variant="danger" title={cooldownSeconds > 0 ? "Rate limited" : undefined}>
              {submitError}
              {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="auth-email">Email</Label>
            <Input
              id="auth-email"
              type="email"
              autoComplete="email"
              placeholder="student@university.edu"
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "auth-email-error" : undefined}
              {...form.register("email")}
            />
            {emailError ? (
              <p id="auth-email-error" className="text-xs text-[var(--status-danger)]">
                {emailError}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auth-password">Password</Label>
            <div className="relative">
              <Input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={isRegister ? "new-password" : "current-password"}
                placeholder={isRegister ? "At least 8 characters" : "Enter your password"}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordError ? "auth-password-error" : undefined}
                className="pr-10"
                {...form.register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {passwordError ? (
              <p id="auth-password-error" className="text-xs text-[var(--status-danger)]">
                {passwordError}
              </p>
            ) : null}

            {isRegister && strength && passwordValue.length > 0 ? (
              <div className="space-y-1 pt-1" aria-live="polite">
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((level) => (
                    <div
                      key={level}
                      className={cn(
                        "h-1.5 rounded-full transition-colors",
                        strength.score >= level
                          ? strength.score >= 3
                            ? "bg-[var(--brand-primary)]"
                            : "bg-[var(--status-warning)]"
                          : "bg-[var(--bg-surface-muted)]",
                      )}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Strength: {strength.label}
                </p>
              </div>
            ) : null}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isBusy || cooldownSeconds > 0}
          >
            {isBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {isRegister ? "Creating account..." : "Signing in..."}
              </>
            ) : cooldownSeconds > 0 ? (
              `Try again in ${cooldownSeconds}s`
            ) : isRegister ? (
              "Create account"
            ) : (
              "Sign in"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
