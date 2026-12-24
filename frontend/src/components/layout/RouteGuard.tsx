"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/AuthProvider";
import { resolveAuthRedirect } from "@/lib/utils/routing";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Client-side UX route guard.
 * Security note: Backend APIs enforce real authentication & ownership authorization.
 */
export function RouteGuard({ children }: { children: React.ReactNode }) {
  const { user, status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const redirectTarget =
    status === "loading" ? null : resolveAuthRedirect(user, pathname);

  React.useEffect(() => {
    if (redirectTarget) {
      router.replace(redirectTarget);
    }
  }, [redirectTarget, router]);

  if (status === "loading" || redirectTarget) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-6">
        <div className="w-full max-w-sm space-y-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-24 w-full" />
          <p className="text-xs text-[var(--text-muted)]">
            {status === "loading"
              ? "Restoring your session..."
              : "Redirecting to the appropriate workspace..."}
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
