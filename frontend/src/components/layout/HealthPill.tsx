"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { cn } from "@/lib/utils/cn";

/**
 * Displays honest backend health from GET /api/health.
 * NOTE: llm_configured only reflects whether LLM_API_KEY is set on the server,
 * NOT live LLM provider reachability — so we label it "AI Configured", not "AI Online".
 */
export function HealthPill({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: queryKeys.health(),
    queryFn: api.health,
    staleTime: 60_000,
    refetchInterval: 120_000,
  });

  if (isLoading) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-muted)]" />
        <span>Checking status</span>
      </span>
    );
  }

  if (isError || !data) {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--status-danger)]"
        title="Could not reach the backend /api/health endpoint."
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-danger)]" />
        <span>API Unreachable</span>
      </span>
    );
  }

  if (!data.database_connected || data.status !== "ok") {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--status-danger)]"
        title="Backend responded, but database connectivity reported degraded."
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-danger)]" />
        <span>DB Degraded</span>
      </span>
    );
  }

  const aiConfigured = data.llm_configured;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        aiConfigured
          ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
          : "border-[var(--status-warning-border)] bg-[var(--status-warning-soft)] text-[var(--status-warning)]",
      )}
      title={
        aiConfigured
          ? `Database connected. Server reports LLM key configured (${data.model}). Provider uptime is not live-probed.`
          : "Database connected. LLM API key is not configured; AI features run in fallback/unavailable mode."
      }
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          aiConfigured ? "bg-[var(--brand-primary)]" : "bg-[var(--status-warning)]",
        )}
      />
      <span>
        {aiConfigured
          ? compact
            ? "AI Configured"
            : "API Healthy · AI Configured"
          : compact
            ? "Fallback Mode"
            : "API Healthy · Fallback Mode"}
      </span>
    </span>
  );
}
