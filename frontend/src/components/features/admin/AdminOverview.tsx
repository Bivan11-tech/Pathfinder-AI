"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  DatabaseZap,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/queryKeys";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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

const ADMIN_LINKS = [
  {
    href: "/admin/diagnostics",
    title: "Diagnostic Question Bank",
    description: "Inspect answer keys, edit questions, toggle active status, and AI-generate MCQs.",
    icon: Zap,
  },
  {
    href: "/admin/practice",
    title: "Practice Exercise Bank",
    description: "Curate MCQ/objective exercises, edit expected answers, and AI-generate sets.",
    icon: ClipboardCheck,
  },
  {
    href: "/admin/students",
    title: "Student Inspector",
    description: "Look up any student by exact ID, inspect mastery gaps, and update profiles.",
    icon: Users,
  },
];

export function AdminOverview() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [resetOpen, setResetOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState("");
  const [resetResult, setResetResult] = React.useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: queryKeys.health(),
    queryFn: api.health,
  });

  const resetMutation = useMutation({
    mutationFn: () => api.admin.resetDatabase(),
    onSuccess: async (res) => {
      setResetOpen(false);
      setConfirmText("");
      setResetResult(
        res.detail ? `${res.status}: ${res.detail}` : `Status: ${res.status}`,
      );
      await queryClient.invalidateQueries();
      toast.success("Seed data reset completed.");
    },
    onError: (error) => {
      setResetOpen(false);
      toast.error(isApiError(error) ? error.message : "Reset failed.");
    },
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--brand-ai)]" aria-hidden="true" />
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Admin Console</h1>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          Signed in as <span className="text-[var(--text-primary)]">{user?.email}</span>{" "}
          (<Badge variant="ai">{user?.role}</Badge>). Admin answer keys are never exposed in
          student routes.
        </p>
      </div>

      {/* System Health */}
      <Card>
        <CardHeader>
          <CardTitle>System Health</CardTitle>
          <CardDescription>
            Live status from <span className="font-mono">GET /api/health</span>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[var(--text-muted)]">Overall</p>
            <div className="mt-1">
              <Badge variant={healthQuery.data?.status === "ok" ? "primary" : "danger"}>
                {healthQuery.isLoading ? "Checking..." : healthQuery.data?.status ?? "Unreachable"}
              </Badge>
            </div>
          </div>
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[var(--text-muted)]">Database</p>
            <p className="mt-1 font-mono font-medium">
              {healthQuery.data?.database_connected ? "connected" : "disconnected"}
            </p>
          </div>
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[var(--text-muted)]">LLM Key Present</p>
            <p className="mt-1 font-mono font-medium">
              {String(healthQuery.data?.llm_configured ?? "—")}
            </p>
          </div>
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[var(--text-muted)]">Model</p>
            <p className="mt-1 truncate font-mono font-medium">
              {healthQuery.data?.model ?? "—"}
            </p>
          </div>
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[var(--text-muted)]">Environment</p>
            <p className="mt-1 font-mono font-medium">
              {healthQuery.data?.environment ?? "—"}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Admin Modules */}
      <div className="grid gap-4 md:grid-cols-3">
        {ADMIN_LINKS.map(({ href, title, description, icon: Icon }) => (
          <Card key={href} className="flex flex-col">
            <CardHeader className="pb-3">
              <div className="mb-1 flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)] text-[var(--brand-ai)]">
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href={href}>
                  Open
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Danger Zone: Seed Reset */}
      <Card className="border-[var(--status-danger-border)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[var(--status-danger)]">
            <DatabaseZap className="h-4.5 w-4.5" aria-hidden="true" />
            Danger Zone — Reset Seed Data
          </CardTitle>
          <CardDescription>
            Calls <span className="font-mono">POST /api/admin/reset</span>. Deletes all student
            profiles, evidence, attempts, plans, chats, feedback, and catalog rows, then reloads
            seed data. <strong>Preserves <span className="font-mono">users</span> and{" "}
            <span className="font-mono">refresh_tokens</span>.</strong> Existing student accounts
            will have <span className="font-mono">student_id: null</span> and must re-onboard.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resetResult ? <Alert variant="success">{resetResult}</Alert> : null}
          <Button
            variant="destructive"
            onClick={() => {
              setConfirmText("");
              setResetOpen(true);
            }}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Reset seed data
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={(open) => {
          setResetOpen(open);
          if (!open) setConfirmText("");
        }}
        title="Confirm destructive database reset"
        description="This action permanently deletes all dynamic student records and reloads seed data. User logins are preserved."
        confirmLabel="Confirm RESET"
        variant="destructive"
        loading={resetMutation.isPending}
        onConfirm={() => {
          if (confirmText !== "RESET") {
            toast.error("Type RESET in uppercase to confirm.");
            return;
          }
          resetMutation.mutate();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="admin-reset-confirm">
            Type <span className="font-mono font-semibold">RESET</span> to confirm
          </Label>
          <Input
            id="admin-reset-confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="RESET"
            className="font-mono"
            autoComplete="off"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
