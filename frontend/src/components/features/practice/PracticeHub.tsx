"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock, RotateCcw } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { SEEDED_SKILLS, getSkillLabel } from "@/lib/constants/skillMeta";
import { formatShortDate } from "@/lib/utils/format";
import { PaginationControls } from "@/components/shared/PaginationControls";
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
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const PAGE_SIZE = 12;

export function PracticeHub() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentId = user?.student_id;

  const activeTab = searchParams.get("tab") === "history" ? "history" : "queue";
  const skillId = searchParams.get("skill_id") ?? "";
  const difficulty = searchParams.get("difficulty") ?? "";
  const questionType = searchParams.get("question_type") ?? "";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const updateParams = (patch: Record<string, string | null>, resetOffset = true) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    if (resetOffset) next.delete("offset");
    const qs = next.toString();
    router.replace(qs ? `/practice?${qs}` : "/practice", { scroll: false });
  };

  const queueFilters = {
    skill_id: skillId || undefined,
    difficulty: difficulty || undefined,
    question_type: questionType || undefined,
    limit: PAGE_SIZE,
    offset,
  };

  const queueQuery = useQuery({
    queryKey: queryKeys.practiceQueue(studentId ?? "", queueFilters),
    queryFn: () => api.students.practiceQueue(studentId!, queueFilters),
    enabled: Boolean(studentId) && activeTab === "queue",
  });

  const historyQuery = useQuery({
    queryKey: queryKeys.practiceHistory(studentId ?? "", skillId || null),
    queryFn: () => api.students.practiceHistory(studentId!, skillId || undefined),
    enabled: Boolean(studentId) && activeTab === "history",
  });

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to access practice exercises.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Practice Engine
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Gap-prioritized MCQ and objective-text exercises graded on the server. No arbitrary
          code execution is supported.
        </p>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Practice sections"
        className="inline-flex rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "queue"}
          onClick={() => updateParams({ tab: null })}
          className={cn(
            "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
            activeTab === "queue"
              ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          Practice Queue
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          onClick={() => updateParams({ tab: "history" })}
          className={cn(
            "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
            activeTab === "history"
              ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          Attempt History
        </button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <select
            aria-label="Filter by skill"
            value={skillId}
            onChange={(e) => updateParams({ skill_id: e.target.value || null })}
            className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
          >
            <option value="">All gap-prioritized skills</option>
            {SEEDED_SKILLS.map((s) => (
              <option key={s.skill_id} value={s.skill_id}>
                {s.name}
              </option>
            ))}
          </select>

          {activeTab === "queue" ? (
            <>
              <select
                aria-label="Filter by difficulty"
                value={difficulty}
                onChange={(e) => updateParams({ difficulty: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">All difficulties</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>

              <select
                aria-label="Filter by question type"
                value={questionType}
                onChange={(e) => updateParams({ question_type: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">MCQ & Objective</option>
                <option value="mcq">MCQ only</option>
                <option value="objective">Objective text only</option>
              </select>
            </>
          ) : null}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.replace(activeTab === "history" ? "/practice?tab=history" : "/practice")}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
        </CardContent>
      </Card>

      {activeTab === "queue" ? (
        queueQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : queueQuery.isError ? (
          <Alert variant="danger">
            Could not load practice exercises.
            <Button size="sm" variant="outline" className="ml-3" onClick={() => queueQuery.refetch()}>
              Retry
            </Button>
          </Alert>
        ) : queueQuery.data?.items.length ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {queueQuery.data.items.map((ex) => (
                <Card key={ex.exercise_id} className="flex flex-col">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="primary" className="uppercase text-[10px]">
                        {ex.question_type}
                      </Badge>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {ex.estimated_minutes}m
                      </span>
                    </div>
                    <CardTitle className="mt-1">{ex.title}</CardTitle>
                    <CardDescription className="line-clamp-2">{ex.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="default">{getSkillLabel(ex.skill_id)}</Badge>
                      <Badge variant="neutral">{ex.difficulty}</Badge>
                      <Badge variant="default" className="font-mono tabular-nums">
                        {ex.max_score} pts
                      </Badge>
                    </div>
                    <Button asChild variant="secondary" size="sm" className="w-full">
                      <Link href={`/practice/${encodeURIComponent(ex.exercise_id)}`}>
                        Start practice
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
            <PaginationControls
              total={queueQuery.data.total}
              limit={PAGE_SIZE}
              offset={offset}
              onChange={(nextOffset) =>
                updateParams({ offset: nextOffset > 0 ? String(nextOffset) : null }, false)
              }
            />
          </>
        ) : (
          <Card>
            <CardContent className="p-10 text-center text-sm text-[var(--text-secondary)]">
              No active practice exercises match these filters.
            </CardContent>
          </Card>
        )
      ) : historyQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : historyQuery.isError ? (
        <Alert variant="danger">Could not load practice attempt history.</Alert>
      ) : historyQuery.data?.attempts.length ? (
        <Card>
          <CardContent className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Exercise</th>
                    <th className="py-2.5 pr-4 font-medium">Skill</th>
                    <th className="py-2.5 pr-4 font-medium">Attempt</th>
                    <th className="py-2.5 pr-4 font-medium">Score</th>
                    <th className="py-2.5 pr-4 font-medium">Date</th>
                    <th className="py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {historyQuery.data.attempts.map((att) => (
                    <tr key={att.attempt_id} className="text-xs sm:text-sm">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[var(--text-primary)]">{att.title}</p>
                        {att.feedback ? (
                          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-muted)]">
                            {att.feedback}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant="default" className="text-[11px]">
                          {getSkillLabel(att.skill_id)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-[var(--text-secondary)]">
                        #{att.attempt_number}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums">
                        <Badge variant={att.score >= att.max_score ? "primary" : "danger"}>
                          {att.score} / {att.max_score}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-xs text-[var(--text-muted)]">
                        {formatShortDate(att.created_at)}
                      </td>
                      <td className="py-3 text-right">
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/practice/${encodeURIComponent(att.exercise_id)}`}>
                            Retry
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-10 text-center text-sm text-[var(--text-secondary)]">
            No practice attempts submitted yet.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
