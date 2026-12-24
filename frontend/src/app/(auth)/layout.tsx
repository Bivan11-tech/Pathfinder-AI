import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { RouteGuard } from "@/components/layout/RouteGuard";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RouteGuard>
      <div className="grid min-h-screen bg-[var(--bg-canvas)] lg:grid-cols-12">
        <div className="flex flex-col lg:col-span-7">
          <div className="flex h-[64px] items-center justify-between px-6">
            <Link href="/" aria-label="Back to PathfinderAI home">
              <Logo />
            </Link>
            <ThemeToggle compact />
          </div>
          <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
            {children}
          </div>
        </div>

        <aside className="relative hidden flex-col justify-between overflow-hidden border-l border-[var(--border-default)] bg-[var(--bg-sidebar)] p-10 lg:col-span-5 lg:flex">
          <div
            className="cartographic-grid pointer-events-none absolute inset-0 opacity-20"
            aria-hidden="true"
          />
          <div className="relative space-y-3">
            <p className="font-mono text-xs tracking-wide text-[var(--brand-primary)] uppercase">
              Academic Cartography
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Course completion is not mastery.
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
              Your access token lives only in memory while a rotating tab-scoped refresh
              token restores your session across reloads. Closing the tab clears it.
            </p>
          </div>
          <div className="relative rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <p className="font-mono text-[11px] tracking-wide text-[var(--text-muted)] uppercase">
              Learning Loop
            </p>
            <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
              Assess → Personalise → Learn → Practise → Adapt → Demonstrate Mastery
            </p>
          </div>
        </aside>
      </div>
    </RouteGuard>
  );
}
