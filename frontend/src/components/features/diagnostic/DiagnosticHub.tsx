"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Play, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/queryKeys";
import { SEEDED_SKILLS, getSkillLabel } from "@/lib/constants/skillMeta";
import {
  loadActiveDiagnosticDraft,
  saveActiveDiagnosticDraft,
} from "@/lib/utils/diagnosticStorage";
import { formatShortDate } from "@/lib/utils/format";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export function DiagnosticHub() {
  const { user } = useAuth();
  const router = useRouter();
  const studentId = user?.student_id;

  const [skillId, setSkillId] = React.useState("");
  const [difficulty, setDifficulty] = React.useState("");
  const [limit, setLimit] = React.useState(10);
  const [launchError, setLaunchError] = React.useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: queryKeys.diagnosticHistory(studentId ?? ""),
    queryFn: () => api.students.diagnosticHistory(studentId!),
    enabled: Boolean(studentId),
  });

  // Explicit user-triggered mutation (NEVER auto-fetched!) because GET /diagnostic mutates DB.
  const startMutation = useMutation({
    mutationFn: () =>
      api.students.startDiagnostic(studentId!, {
        skill_id: skillId || undefined,
        difficulty: difficulty || undefined,
        limit,
      }),
    onSuccess: (attempt) => {
      saveActiveDiagnosticDraft(attempt);
      router.push(`/diagnostic/${encodeURIComponent(attempt.attempt_id)}`);
    },
    onError: (error) => {
      const msg = isApiError(error)
        ? error.message
        : "Could not start diagnostic assessment.";
      setLaunchError(msg);
      toast.error(msg);
    },
  });

  if (!studentId) {
    return (
      <Alert variant="warning">Complete onboarding to take diagnostic assessments.</Alert>
    );
  }

  const attempts = historyQuery.data?.attempts ?? [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Diagnostic Assessments
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Server-graded MCQ assessments that record verified skill evidence without exposing
          answer keys prior to submission.
        </p>
      </div>

      {/* Launch Card */}
      <Card className="border-[var(--border-strong)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-[var(--brand-primary)]" aria-hidden="true" />
            Start a New Diagnostic Attempt
          </CardTitle>
          <CardDescription>
            Leave skill blank to prioritize your goal skill gaps round-robin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {launchError ? <Alert variant="danger">{launchError}</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="diag-skill">Skill Focus</Label>
              <select
                id="diag-skill"
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">All gap-prioritized skills</option>
                {SEEDED_SKILLS.map((s) => (
                  <option key={s.skill_id} value={s.skill_id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="diag-diff">Difficulty</Label>
              <select
                id="diag-diff"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">Mixed difficulties</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="diag-limit">Questions</Label>
                <span className="font-mono text-xs font-medium text-[var(--brand-primary)] tabular-nums">
                  {limit}
                </span>
              </div>
              <input
                id="diag-limit"
                type="range"
                min={1}
                max={25}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--brand-primary)]"
              />
            </div>
          </div>

          <Alert variant="info">
            Starting creates a new <span className="font-mono">in_progress</span> attempt on
            the server. Because the backend does not store served questions before submission,
            an attempt can only be continued within this browser tab prior to closing it.
          </Alert>

          <Button
            onClick={() => {
              setLaunchError(null);
              startMutation.mutate();
            }}
            disabled={startMutation.isPending}
          >
            {startMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Starting diagnostic...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                Start diagnostic
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Attempt History */}
      <Card>
        <CardHeader>
          <CardTitle>Attempt History</CardTitle>
          <CardDescription>
            Past submitted attempts show full server-graded review. Unsubmitted attempts from
            earlier sessions cannot be resumed server-side.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : historyQuery.isError ? (
            <Alert variant="danger">
              Could not load diagnostic history.
              <Button
                size="sm"
                variant="outline"
                className="ml-3"
                onClick={() => historyQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : attempts.length === 0 ? (
            <div className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--text-secondary)]">
              No diagnostic attempts recorded yet. Start one above to verify your baseline skills.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Attempt ID</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Date</th>
                    <th className="py-2.5 pr-4 font-medium">Score</th>
                    <th className="py-2.5 pr-4 font-medium">Skills</th>
                    <th className="py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {attempts.map((att) => {
                    const hasTabDraft =
                      att.status === "in_progress" &&
                      Boolean(loadActiveDiagnosticDraft(studentId, att.attempt_id));
                    return (
                      <tr key={att.attempt_id} className="text-xs sm:text-sm">
                        <td className="py-3 pr-4 font-mono text-xs text-[var(--text-primary)]">
                          {att.attempt_id}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={att.status === "submitted" ? "primary" : "warning"}
                          >
                            {att.status === "submitted" ? "Submitted" : "In progress"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs text-[var(--text-muted)]">
                          {formatShortDate(att.submitted_at ?? att.started_at)}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[var(--text-primary)]">
                          {att.total_score !== null ? `${Math.round(att.total_score)}%` : "—"}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(att.skill_scores).map(([sid, pct]) => (
                              <Badge key={sid} variant="default" className="font-mono text-[10px]">
                                {getSkillLabel(sid).split(" ")[0]} {Math.round(pct)}%
                              </Badge>
                            ))}
                            {Object.keys(att.skill_scores).length === 0 ? (
                              <span className="text-xs text-[var(--text-muted)]">—</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          {att.status === "submitted" ? (
                            <Button asChild size="sm" variant="outline">
                              <Link
                                href={`/diagnostic/${encodeURIComponent(att.attempt_id)}`}
                              >
                                View review
                                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </Link>
                            </Button>
                          ) : hasTabDraft ? (
                            <Button asChild size="sm" variant="secondary">
                              <Link
                                href={`/diagnostic/${encodeURIComponent(att.attempt_id)}`}
                              >
                                Continue (this tab)
                              </Link>
                            </Button>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">
                              Incomplete (not resumable)
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
