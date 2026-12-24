"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Logo } from "@/components/layout/Logo";
import { RouteGuard } from "@/components/layout/RouteGuard";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { OnboardingWizard } from "@/components/features/onboarding/OnboardingWizard";
import { Button } from "@/components/ui/button";

export default function OnboardingPage() {
  const { logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <RouteGuard>
      <div className="min-h-screen bg-[var(--bg-canvas)]">
        <header className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
          <div className="mx-auto flex h-[60px] max-w-[1320px] items-center justify-between px-4 sm:px-6">
            <Link href="/">
              <Logo />
            </Link>
            <div className="flex items-center gap-2">
              <ThemeToggle compact />
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1320px] px-4 py-10 sm:px-6">
          <OnboardingWizard />
        </main>
      </div>
    </RouteGuard>
  );
}
