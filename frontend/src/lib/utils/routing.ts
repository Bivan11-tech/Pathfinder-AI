import type { UserResponse } from "@/types/api";

/**
 * Pure, testable role- and onboarding-aware client route guard.
 * Note: This is UX routing ONLY — backend enforces real authorization.
 */

export const AUTH_ROUTES = new Set(["/login", "/register"]);

export function getPostAuthDestination(user: UserResponse): string {
  if (user.role === "admin") {
    return "/admin";
  }
  if (!user.student_id) {
    return "/onboarding";
  }
  return "/dashboard";
}

export function resolveAuthRedirect(
  user: UserResponse | null,
  pathname: string,
): string | null {
  const isAuthRoute = AUTH_ROUTES.has(pathname);
  const isOnboardingRoute = pathname === "/onboarding";
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isStudentAppRoute =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/plan" ||
    pathname.startsWith("/plan/") ||
    pathname === "/diagnostic" ||
    pathname.startsWith("/diagnostic/") ||
    pathname === "/practice" ||
    pathname.startsWith("/practice/") ||
    pathname === "/mastery" ||
    pathname.startsWith("/mastery/") ||
    pathname === "/chat" ||
    pathname.startsWith("/chat/") ||
    pathname === "/profile" ||
    pathname.startsWith("/profile/");

  if (!user) {
    if (isOnboardingRoute || isAdminRoute || isStudentAppRoute) {
      return "/login";
    }
    return null;
  }

  // Signed-in user visiting login/register
  if (isAuthRoute) {
    return getPostAuthDestination(user);
  }

  // Admin rules
  if (user.role === "admin") {
    if (isOnboardingRoute || isStudentAppRoute) {
      return "/admin";
    }
    return null;
  }

  // Student rules
  if (isAdminRoute) {
    return user.student_id ? "/dashboard" : "/onboarding";
  }

  if (!user.student_id && isStudentAppRoute) {
    return "/onboarding";
  }

  if (user.student_id && isOnboardingRoute) {
    return "/dashboard";
  }

  return null;
}
