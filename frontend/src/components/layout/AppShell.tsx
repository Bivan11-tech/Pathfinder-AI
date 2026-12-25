"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Target,
  User,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Logo } from "@/components/layout/Logo";
import { HealthPill } from "@/components/layout/HealthPill";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  available: boolean;
  phaseNote?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const STUDENT_NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true },
    ],
  },
  {
    title: "Catalog (Public)",
    items: [
      { label: "Courses", href: "/courses", icon: GraduationCap, available: true },
      { label: "Resources", href: "/resources", icon: BookOpen, available: true },
    ],
  },
  {
    title: "Learning Loop",
    items: [
      { label: "Diagnostic", href: "/diagnostic", icon: Zap, available: true },
      { label: "Practice", href: "/practice", icon: ClipboardCheck, available: true },
      { label: "Mastery & Evidence", href: "/mastery", icon: Target, available: true },
      { label: "My Roadmap", href: "/plan", icon: Map, available: true },
    ],
  },
  {
    title: "Support",
    items: [
      { label: "AI Learning Buddy", href: "/chat", icon: MessageSquare, available: true },
      { label: "Profile & Feedback", href: "/profile", icon: User, available: true },
    ],
  },
];

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: "Administration",
    items: [
      { label: "Admin Overview", href: "/admin", icon: ShieldCheck, available: true },
      { label: "Diagnostic Bank", href: "/admin/diagnostics", icon: Zap, available: true },
      { label: "Practice Bank", href: "/admin/practice", icon: ClipboardCheck, available: true },
      { label: "Student Inspector", href: "/admin/students", icon: User, available: true },
      { label: "Courses (Public)", href: "/courses", icon: GraduationCap, available: true },
      { label: "Resources (Public)", href: "/resources", icon: BookOpen, available: true },
    ],
  },
];

function SidebarContent({
  collapsed,
  pathname,
  onNavigate,
  onToggleCollapse,
  isAdmin,
  userEmail,
  studentId,
  onLogout,
  loggingOut,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
  isAdmin: boolean;
  userEmail: string;
  studentId: string | null;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  const groups = isAdmin ? ADMIN_NAV_GROUPS : STUDENT_NAV_GROUPS;

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
      <div
        className={cn(
          "flex h-[60px] shrink-0 items-center border-b border-[var(--border-default)] px-4",
          collapsed ? "justify-center px-2" : "justify-between",
        )}
      >
        <Link href={isAdmin ? "/admin" : "/dashboard"} onClick={onNavigate}>
          <Logo collapsed={collapsed} />
        </Link>
        {onToggleCollapse && !collapsed ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="h-8 w-8"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      <nav
        aria-label="Workspace navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        {groups.map((group) => (
          <div key={group.title} className="space-y-1">
            {!collapsed ? (
              <p className="px-2.5 pb-1 text-[11px] font-medium tracking-wide text-[var(--text-muted)] uppercase">
                {group.title}
              </p>
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" &&
                  item.href !== "/admin" &&
                  pathname.startsWith(`${item.href}/`));

              if (!item.available) {
                return (
                  <div
                    key={item.href}
                    title={
                      collapsed
                        ? `${item.label} (scheduled for Phase ${item.phaseNote?.slice(1)})`
                        : `Scheduled for Phase ${item.phaseNote?.slice(1)}`
                    }
                    aria-disabled="true"
                    className={cn(
                      "flex items-center rounded-[8px] px-2.5 py-2 text-sm text-[var(--text-muted)] opacity-70",
                      collapsed ? "justify-center" : "justify-between gap-2",
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed ? (
                        <span className="truncate">{item.label}</span>
                      ) : null}
                    </span>
                    {!collapsed && item.phaseNote ? (
                      <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
                        {item.phaseNote}
                      </Badge>
                    ) : null}
                  </div>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm font-medium transition-colors",
                    collapsed ? "justify-center" : "",
                    isActive
                      ? "border border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                      : "border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-[var(--border-default)] p-3">
        {onToggleCollapse && collapsed ? (
          <div className="flex justify-center">
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="h-8 w-8"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {!collapsed ? (
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
            <p className="truncate text-xs font-medium text-[var(--text-primary)]">
              {userEmail}
            </p>
            <div className="mt-1 flex items-center gap-2">
              <Badge variant={isAdmin ? "ai" : "primary"} className="text-[10px]">
                {isAdmin ? "Admin" : "Student"}
              </Badge>
              {studentId ? (
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {studentId}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        <div
          className={cn(
            "flex items-center gap-2",
            collapsed ? "flex-col" : "justify-between",
          )}
        >
          <ThemeToggle compact={collapsed} />
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "sm"}
            onClick={onLogout}
            disabled={loggingOut}
            aria-label="Sign out"
            title="Sign out"
            className="text-[var(--text-secondary)] hover:text-[var(--status-danger)]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {!collapsed ? <span>Sign out</span> : null}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);

  const isAdmin = user?.role === "admin";

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
    router.replace("/login");
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)]">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-[var(--border-default)] lg:block transition-[width] duration-200",
          collapsed ? "w-[72px]" : "w-[248px]",
        )}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent
            collapsed={collapsed}
            pathname={pathname}
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
            isAdmin={isAdmin}
            userEmail={user?.email ?? ""}
            studentId={user?.student_id ?? null}
            onLogout={handleLogout}
            loggingOut={loggingOut}
          />
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 w-[268px] border-r border-[var(--border-default)] bg-[var(--bg-sidebar)] shadow-[var(--shadow-overlay)] lg:hidden"
          >
            <Dialog.Title className="sr-only">Navigation Menu</Dialog.Title>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 z-10 rounded-[6px] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent
              collapsed={false}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
              isAdmin={isAdmin}
              userEmail={user?.email ?? ""}
              studentId={user?.student_id ?? null}
              onLogout={handleLogout}
              loggingOut={loggingOut}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between gap-4 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </Button>
            <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <HealthPill compact />
            <div className="hidden sm:block lg:hidden">
              <ThemeToggle compact />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
