"use client";

import { useAuth } from "@/components/providers/AuthProvider";
import { AppShell } from "@/components/layout/AppShell";
import { PublicNavbar } from "@/components/layout/PublicNavbar";

/**
 * Shared layout for public+authenticated discovery routes (/courses, /resources).
 * Authenticated users keep their persistent sidebar shell; guests see the public navbar.
 */
export function CatalogShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { user, status } = useAuth();

  if (status === "authenticated" && user) {
    return <AppShell title={title}>{children}</AppShell>;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <PublicNavbar />
      <main className="mx-auto max-w-[1320px] px-4 py-10 sm:px-6">{children}</main>
    </div>
  );
}
