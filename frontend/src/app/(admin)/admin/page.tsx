"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const healthQuery = useQuery({
    queryKey: queryKeys.health(),
    queryFn: api.health,
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--brand-ai)]" aria-hidden="true" />
          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Admin Console
          </h2>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          Signed in as <span className="text-[var(--text-primary)]">{user?.email}</span>{" "}
          (<Badge variant="ai">{user?.role}</Badge>).
        </p>
      </div>

      <Alert variant="info" title="Phase 1 routing check active">
        Diagnostic/practice bank curation, AI item generation, student lookup, and
        explicitly confirmed seed reset are scheduled for Phase 6.
      </Alert>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>System Health</CardTitle>
          <CardDescription>Live response from <span className="font-mono">GET /api/health</span></CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Status</span>
            <Badge variant={healthQuery.data?.status === "ok" ? "primary" : "danger"}>
              {healthQuery.isLoading ? "Checking..." : healthQuery.data?.status ?? "Unreachable"}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Database</span>
            <span className="font-mono text-xs text-[var(--text-primary)]">
              {healthQuery.data?.database_connected ? "connected" : "disconnected"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">LLM Configured</span>
            <span className="font-mono text-xs text-[var(--text-primary)]">
              {String(healthQuery.data?.llm_configured ?? "—")}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Model</span>
            <span className="font-mono text-xs text-[var(--text-primary)]">
              {healthQuery.data?.model ?? "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-secondary)]">Environment</span>
            <span className="font-mono text-xs text-[var(--text-primary)]">
              {healthQuery.data?.environment ?? "—"}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
