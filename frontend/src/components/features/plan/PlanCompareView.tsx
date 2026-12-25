"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import type { PlanVersionSummary } from "@/types/api";
import { PlanStatusBadge } from "@/components/features/plan/PlanBadges";
import { PlanItemCard } from "@/components/features/plan/PlanItemCard";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function formatDiffValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function PlanCompareView({
  studentId,
  versions,
  versionA,
  versionB,
  onSelectVersions,
}: {
  studentId: string;
  versions: PlanVersionSummary[];
  versionA: number | null;
  versionB: number | null;
  onSelectVersions: (a: number, b: number) => void;
}) {
  const canCompare = versionA !== null && versionB !== null && versionA !== versionB;

  const compareQuery = useQuery({
    queryKey: queryKeys.planCompare(studentId, versionA ?? 0, versionB ?? 0),
    queryFn: () => api.students.comparePlans(studentId, versionA!, versionB!),
    enabled: canCompare,
  });

  if (versions.length < 2) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-[var(--text-secondary)]">
          At least two roadmap versions are needed to compare differences.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Pickers */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex items-center gap-2">
            <label htmlFor="compare-a" className="text-xs text-[var(--text-muted)]">
              Baseline (A):
            </label>
            <select
              id="compare-a"
              value={versionA ?? ""}
              onChange={(e) => {
                const nextA = Number(e.target.value);
                if (versionB !== null) onSelectVersions(nextA, versionB);
              }}
              className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)]"
            >
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version} ({v.status})
                </option>
              ))}
            </select>
          </div>

          <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />

          <div className="flex items-center gap-2">
            <label htmlFor="compare-b" className="text-xs text-[var(--text-muted)]">
              Target (B):
            </label>
            <select
              id="compare-b"
              value={versionB ?? ""}
              onChange={(e) => {
                const nextB = Number(e.target.value);
                if (versionA !== null) onSelectVersions(versionA, nextB);
              }}
              className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)]"
            >
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version} ({v.status})
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {!canCompare ? (
        <Alert variant="info">Select two different versions to compare.</Alert>
      ) : compareQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : compareQuery.isError || !compareQuery.data ? (
        <Alert variant="danger">Could not compare the selected plan versions.</Alert>
      ) : (
        <div className="space-y-5">
          {/* Summary */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold">
                    v{compareQuery.data.version_a.version}
                  </span>
                  <PlanStatusBadge status={compareQuery.data.version_a.status} />
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  <span className="font-mono text-sm font-semibold">
                    v{compareQuery.data.version_b.version}
                  </span>
                  <PlanStatusBadge status={compareQuery.data.version_b.status} />
                </div>
                {compareQuery.data.goal_summary_changed ? (
                  <Badge variant="warning">Goal summary changed</Badge>
                ) : null}
              </div>
              <CardTitle className="mt-1">{compareQuery.data.summary}</CardTitle>
              <CardDescription>
                Exact structural diff returned by{" "}
                <span className="font-mono">
                  GET /plan/compare/{compareQuery.data.version_a.version}/
                  {compareQuery.data.version_b.version}
                </span>
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="primary" className="font-mono tabular-nums">
                  +{compareQuery.data.changes.added.length} added
                </Badge>
                <Badge variant="danger" className="font-mono tabular-nums">
                  -{compareQuery.data.changes.removed.length} removed
                </Badge>
                <Badge variant="warning" className="font-mono tabular-nums">
                  ~{compareQuery.data.changes.modified.length} modified
                </Badge>
              </div>

              {compareQuery.data.version_b.adaptation_metadata?.reasoning ? (
                <div className="rounded-[8px] border border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)] p-3.5 text-xs leading-relaxed">
                  <p className="font-semibold text-[var(--brand-ai)]">
                    Backend adaptation reasoning (v{compareQuery.data.version_b.version})
                  </p>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    {compareQuery.data.version_b.adaptation_metadata.reasoning}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Added */}
          {compareQuery.data.changes.added.length > 0 ? (
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--brand-primary)]">
                Added Items ({compareQuery.data.changes.added.length})
              </h3>
              <div className="space-y-2.5">
                {compareQuery.data.changes.added.map((it, idx) => (
                  <div key={`${it.semester_label}-${it.code_or_id}-${idx}`} className="space-y-1">
                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                      {it.semester_label}
                    </p>
                    <PlanItemCard item={it} tone="added" />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Removed */}
          {compareQuery.data.changes.removed.length > 0 ? (
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--status-danger)]">
                Removed Items ({compareQuery.data.changes.removed.length})
              </h3>
              <div className="space-y-2.5">
                {compareQuery.data.changes.removed.map((it, idx) => (
                  <div key={`${it.semester_label}-${it.code_or_id}-${idx}`} className="space-y-1">
                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                      {it.semester_label}
                    </p>
                    <PlanItemCard item={it} tone="removed" />
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Modified */}
          {compareQuery.data.changes.modified.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Modified Items ({compareQuery.data.changes.modified.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {compareQuery.data.changes.modified.map((mod, idx) => (
                  <div
                    key={`${mod.semester_label}-${mod.code_or_id}-${idx}`}
                    className="rounded-[8px] border border-[var(--status-warning-border)] bg-[var(--status-warning-soft)]/30 p-3.5"
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="warning" className="font-mono">
                        ~ Modified
                      </Badge>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {mod.code_or_id}
                      </span>
                      <span className="text-[var(--text-muted)]">{mod.semester_label}</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--border-default)] text-[var(--text-muted)]">
                          <tr>
                            <th className="py-1.5 pr-3 font-medium">Field</th>
                            <th className="py-1.5 pr-3 font-medium">From (v{versionA})</th>
                            <th className="py-1.5 font-medium">To (v{versionB})</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-default)]">
                          {Object.entries(mod.changes).map(([field, diff]) => (
                            <tr key={field}>
                              <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">
                                {field}
                              </td>
                              <td className="py-2 pr-3 text-[var(--status-danger)]">
                                {formatDiffValue(diff.from)}
                              </td>
                              <td className="py-2 text-[var(--brand-primary)]">
                                {formatDiffValue(diff.to)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {compareQuery.data.changes.added.length === 0 &&
          compareQuery.data.changes.removed.length === 0 &&
          compareQuery.data.changes.modified.length === 0 ? (
            <Alert variant="info">No item differences were reported between these versions.</Alert>
          ) : null}
        </div>
      )}
    </div>
  );
}
