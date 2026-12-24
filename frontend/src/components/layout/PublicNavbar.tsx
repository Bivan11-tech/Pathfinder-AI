"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { Logo } from "@/components/layout/Logo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { getPostAuthDestination } from "@/lib/utils/routing";

export function PublicNavbar() {
  const { user, status } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-[64px] max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" aria-label="PathfinderAI home">
            <Logo />
          </Link>
          <nav
            aria-label="Public navigation"
            className="hidden items-center gap-1 sm:flex"
          >
            <Link
              href="/courses"
              className="rounded-[8px] px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              Courses
            </Link>
            <Link
              href="/resources"
              className="rounded-[8px] px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              Resources
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle compact />
          {status === "authenticated" && user ? (
            <Button asChild size="sm">
              <Link href={getPostAuthDestination(user)}>Open Workspace</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">Log in</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
