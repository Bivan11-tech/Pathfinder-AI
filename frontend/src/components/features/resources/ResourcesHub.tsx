"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import {
  FORMAT_OPTIONS,
  SEEDED_SKILLS,
  getSkillLabel,
} from "@/lib/constants/skillMeta";
import {
  formatActivityTypeLabel,
  formatMinutes,
  formatShortDate,
  getSafeExternalUrl,
} from "@/lib/utils/format";
import type { LearningActivityItem, ResourceItem } from "@/types/api";
import { ActivityFormModal } from "@/components/features/resources/ActivityFormModal";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const PAGE_SIZE = 12;

export function ResourcesHub() {
  const { user, status } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const studentId = status === "authenticated" && user?.role !== "admin" ? user?.student_id : null;

  const rawTab = searchParams.get("tab");
  const activeTab: "browse" | "recommended" | "activity" =
    studentId && (rawTab === "recommended" || rawTab === "activity")
      ? rawTab
      : "browse";

  const qParam = searchParams.get("q") ?? "";
  const skillId = searchParams.get("skill_id") ?? "";
  const difficulty = searchParams.get("difficulty") ?? "";
  const sourceType = searchParams.get("source_type") ?? "";
  const formatFilter = searchParams.get("format") ?? "";
  const sortBy = searchParams.get("sort_by") ?? "resource_id";
  const sortOrder = (searchParams.get("sort_order") === "desc" ? "desc" : "asc") as "asc" | "desc";
  const actTypeFilter = searchParams.get("activity_type") ?? "";
  const actCompletedFilter = searchParams.get("completed") ?? "";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const [searchDraft, setSearchDraft] = React.useState(qParam);
  React.useEffect(() => {
    setSearchDraft(qParam);
  }, [qParam]);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [initialResourceId, setInitialResourceId] = React.useState<string | undefined>(undefined);
  const [editingActivity, setEditingActivity] = React.useState<LearningActivityItem | null>(null);

  const updateParams = React.useCallback(
    (patch: Record<string, string | null>, resetOffset = true) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(patch)) {
        if (!val) next.delete(key);
        else next.set(key, val);
      }
      if (resetOffset) next.delete("offset");
      const qs = next.toString();
      router.replace(qs ? `/resources?${qs}` : "/resources", { scroll: false });
    },
    [router, searchParams],
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      if (activeTab === "browse" && searchDraft.trim() !== qParam.trim()) {
        updateParams({ q: searchDraft.trim() || null });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchDraft, qParam, activeTab, updateParams]);

  // All resources (also feeds the Activity modal select dropdown)
  const allResourcesForModalQuery = useQuery({
    queryKey: queryKeys.resources.list({ limit: 100 }),
    queryFn: () => api.resources.list({ limit: 100 }),
    enabled: Boolean(studentId),
  });

  const browseFilters = {
    q: qParam || undefined,
    skill_id: skillId || undefined,
    difficulty: difficulty || undefined,
    source_type: sourceType || undefined,
    sort_by: sortBy,
    sort_order: sortOrder,
    limit: PAGE_SIZE,
    offset,
  };
  const browseQuery = useQuery({
    queryKey: queryKeys.resources.list(browseFilters),
    queryFn: () => api.resources.list(browseFilters),
    enabled: activeTab === "browse",
  });

  const recFilters = {
    skill_id: skillId || undefined,
    difficulty: difficulty || undefined,
    format: formatFilter || undefined,
    limit: 12,
  };
  const recQuery = useQuery({
    queryKey: queryKeys.recommendedResources(studentId ?? "", recFilters),
    queryFn: () => api.students.recommendedResources(studentId!, recFilters),
    enabled: Boolean(studentId) && activeTab === "recommended",
  });

  const actFilters = {
    activity_type: actTypeFilter || undefined,
    completed:
      actCompletedFilter === "true"
        ? true
        : actCompletedFilter === "false"
          ? false
          : undefined,
    limit: PAGE_SIZE,
    offset,
  };
  const activitiesQuery = useQuery({
    queryKey: queryKeys.activities(studentId ?? "", actFilters),
    queryFn: () => api.students.activities(studentId!, actFilters),
    enabled: Boolean(studentId) && activeTab === "activity",
  });

  const progressQuery = useQuery({
    queryKey: queryKeys.progress(studentId ?? ""),
    queryFn: () => api.students.progress(studentId!),
    enabled: Boolean(studentId) && activeTab === "activity",
  });

  const openLogModal = (resourceId?: string) => {
    setEditingActivity(null);
    setInitialResourceId(resourceId);
    setModalOpen(true);
  };

  const openEditModal = (activity: LearningActivityItem) => {
    setEditingActivity(activity);
    setInitialResourceId(activity.resource_id);
    setModalOpen(true);
  };

  const renderResourceCard = (res: ResourceItem & { rationale?: string; similarity?: number | null }) => {
    const safeUrl = getSafeExternalUrl(res.url);
    return (
      <Card key={res.resource_id} className="flex flex-col">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="primary">{res.source_type}</Badge>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {res.estimated_hours}h
            </span>
          </div>
          <CardTitle className="mt-1">{res.title}</CardTitle>
        </CardHeader>
        <CardContent className="mt-auto space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="default">
              {res.skill_name ?? getSkillLabel(res.skill_id)}
            </Badge>
            <Badge variant="neutral">{res.difficulty}</Badge>
          </div>

          {res.rationale ? (
            <div className="rounded-[8px] border border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)]">
              <p className="mb-0.5 inline-flex items-center gap-1 font-medium text-[var(--brand-ai)]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Why recommended
              </p>
              <p className="text-[var(--text-secondary)]">{res.rationale}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {safeUrl ? (
              <Button asChild variant="outline" size="sm" className="flex-1">
                <a href={safeUrl} target="_blank" rel="noopener noreferrer">
                  Open
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </Button>
            ) : (
              <Badge variant="danger">Unsafe URL blocked</Badge>
            )}
            <Button asChild variant="ghost" size="sm">
              <Link href={`/resources/${encodeURIComponent(res.resource_id)}`}>
                Details
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
            {studentId ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openLogModal(res.resource_id)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Log
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Learning Resources
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Discover curated courseware, personalized gap recommendations, and track study effort.
          </p>
        </div>

        {studentId ? (
          <Button size="sm" onClick={() => openLogModal()}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Log activity
          </Button>
        ) : null}
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Resources sections"
        className="flex flex-wrap gap-1 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 w-fit"
      >
        {studentId ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "recommended"}
            onClick={() => updateParams({ tab: "recommended" })}
            className={cn(
              "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              activeTab === "recommended"
                ? "bg-[var(--brand-ai-soft)] text-[var(--brand-ai)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            Recommended For You
          </button>
        ) : null}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "browse"}
          onClick={() => updateParams({ tab: null })}
          className={cn(
            "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
            activeTab === "browse"
              ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
          )}
        >
          Browse All
        </button>
        {studentId ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "activity"}
            onClick={() => updateParams({ tab: "activity" })}
            className={cn(
              "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              activeTab === "activity"
                ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            My Activity & Progress
          </button>
        ) : null}
      </div>

      {/* Tab: Recommended */}
      {activeTab === "recommended" && studentId ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
              <select
                aria-label="Filter recommendations by skill"
                value={skillId}
                onChange={(e) => updateParams({ skill_id: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">All gap skills</option>
                {SEEDED_SKILLS.map((s) => (
                  <option key={s.skill_id} value={s.skill_id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter recommendations by difficulty"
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
                aria-label="Filter recommendations by format"
                value={formatFilter}
                onChange={(e) => updateParams({ format: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">Preferred / any format</option>
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </CardContent>
          </Card>

          {recQuery.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-52 w-full" />
              <Skeleton className="h-52 w-full" />
              <Skeleton className="h-52 w-full" />
            </div>
          ) : recQuery.isError ? (
            <Alert variant="danger" title="Could not load recommendations">
              <Button size="sm" variant="outline" onClick={() => recQuery.refetch()}>
                Retry
              </Button>
            </Alert>
          ) : recQuery.data?.items.length ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {recQuery.data.items.map(renderResourceCard)}
            </div>
          ) : (
            <Card>
              <CardContent className="space-y-2 p-10 text-center text-sm text-[var(--text-secondary)]">
                <p>No resources matched your gap filters.</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Note: The seeded catalog currently covers DSA, DBMS, and Discrete Math.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      {/* Tab: Browse All */}
      {activeTab === "browse" ? (
        <div className="space-y-5">
          <Card>
            <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative sm:col-span-2">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Search title, ID, or provider..."
                  aria-label="Search resources"
                  className="pl-9"
                />
              </div>

              <select
                aria-label="Filter by skill"
                value={skillId}
                onChange={(e) => updateParams({ skill_id: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">All skills</option>
                {SEEDED_SKILLS.map((s) => (
                  <option key={s.skill_id} value={s.skill_id}>
                    {s.name}
                  </option>
                ))}
              </select>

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
                aria-label="Filter by source type"
                value={sourceType}
                onChange={(e) => updateParams({ source_type: e.target.value || null })}
                className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value="">All providers</option>
                <option value="MIT_OCW">MIT_OCW</option>
                <option value="NPTEL">NPTEL</option>
                <option value="Practice_Set">Practice_Set</option>
              </select>

              <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5">
                <select
                  aria-label="Sort resources by"
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [sb, so] = e.target.value.split(":");
                    updateParams({ sort_by: sb ?? "resource_id", sort_order: so ?? "asc" });
                  }}
                  className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="resource_id:asc">Sort: ID (A→Z)</option>
                  <option value="title:asc">Sort: Title (A→Z)</option>
                  <option value="estimated_hours:asc">Sort: Duration (Low→High)</option>
                  <option value="estimated_hours:desc">Sort: Duration (High→Low)</option>
                  <option value="difficulty:asc">Sort: Difficulty</option>
                </select>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchDraft("");
                    router.replace("/resources", { scroll: false });
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset filters
                </Button>
              </div>
            </CardContent>
          </Card>

          {browseQuery.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </div>
          ) : browseQuery.isError ? (
            <Alert variant="danger" title="Failed to load resources">
              <Button size="sm" variant="outline" onClick={() => browseQuery.refetch()}>
                Retry
              </Button>
            </Alert>
          ) : browseQuery.data?.items.length ? (
            <>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {browseQuery.data.items.map(renderResourceCard)}
              </div>
              <PaginationControls
                total={browseQuery.data.total}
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
                No resources matched your filters.
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      {/* Tab: My Activity & Progress */}
      {activeTab === "activity" && studentId ? (
        <div className="space-y-6">
          <Alert variant="info" title="Effort tracking is not skill mastery">
            {progressQuery.data?.note ??
              "Logging study time records learning effort only and does not create verified skill mastery evidence."}
          </Alert>

          {/* Progress KPI Row */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-[var(--text-secondary)]">Total Logged Time</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {progressQuery.isLoading
                    ? "—"
                    : formatMinutes(progressQuery.data?.total_logged_minutes ?? 0)}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {progressQuery.data?.activity_count ?? 0} total log entries
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-[var(--text-secondary)]">Completed Resources</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[var(--brand-primary)] tabular-nums">
                  {progressQuery.isLoading
                    ? "—"
                    : progressQuery.data?.completed_resources_count ?? 0}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  of {progressQuery.data?.distinct_resources_count ?? 0} started
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-[var(--text-secondary)]">Skills Touched</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {progressQuery.isLoading
                    ? "—"
                    : progressQuery.data?.by_skill.length ?? 0}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  via logged learning resources
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Chart by Skill */}
          {progressQuery.data && progressQuery.data.by_skill.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Logged Minutes by Skill</CardTitle>
                <CardDescription>Aggregated directly from your saved activity entries.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-[220px] w-full" role="img" aria-label="Logged study minutes by skill">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={progressQuery.data.by_skill.map((s) => ({
                        skill: getSkillLabel(s.skill_id),
                        minutes: s.total_minutes,
                      }))}
                    >
                      <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="skill" tick={{ fill: "var(--text-secondary)", fontSize: 12 }} />
                      <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} unit="m" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-strong)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar dataKey="minutes" fill="var(--brand-primary)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Activity History Table */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Activity History</CardTitle>
                <CardDescription>Edit any entry to update duration or completion status.</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter activities by type"
                  value={actTypeFilter}
                  onChange={(e) => updateParams({ activity_type: e.target.value || null })}
                  className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">All types</option>
                  <option value="resource_opened">Opened</option>
                  <option value="learning_started">Started</option>
                  <option value="learning_completed">Completed</option>
                </select>
                <select
                  aria-label="Filter activities by completion"
                  value={actCompletedFilter}
                  onChange={(e) => updateParams({ completed: e.target.value || null })}
                  className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">Any status</option>
                  <option value="true">Completed only</option>
                  <option value="false">In progress only</option>
                </select>
              </div>
            </CardHeader>
            <CardContent>
              {activitiesQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : activitiesQuery.isError ? (
                <Alert variant="danger">Failed to load activity history.</Alert>
              ) : activitiesQuery.data?.items.length ? (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                        <tr>
                          <th className="py-2.5 pr-4 font-medium">Resource</th>
                          <th className="py-2.5 pr-4 font-medium">Type</th>
                          <th className="py-2.5 pr-4 font-medium">Duration</th>
                          <th className="py-2.5 pr-4 font-medium">Progress</th>
                          <th className="py-2.5 pr-4 font-medium">Logged</th>
                          <th className="py-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-default)]">
                        {activitiesQuery.data.items.map((act) => (
                          <tr key={act.activity_id} className="text-xs sm:text-sm">
                            <td className="py-3 pr-4 font-mono text-[var(--text-primary)]">
                              <Link
                                href={`/resources/${encodeURIComponent(act.resource_id)}`}
                                className="hover:text-[var(--brand-primary)] hover:underline"
                              >
                                {act.resource_id}
                              </Link>
                            </td>
                            <td className="py-3 pr-4">
                              <Badge variant={act.completed ? "primary" : "default"}>
                                {formatActivityTypeLabel(act.activity_type)}
                              </Badge>
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-[var(--text-secondary)]">
                              {formatMinutes(act.duration_minutes)}
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-[var(--text-secondary)]">
                              {Math.round(act.completion_percentage)}%
                            </td>
                            <td className="py-3 pr-4 text-xs text-[var(--text-muted)]">
                              {formatShortDate(act.created_at)}
                            </td>
                            <td className="py-3 text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditModal(act)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <PaginationControls
                    total={activitiesQuery.data.total}
                    limit={PAGE_SIZE}
                    offset={offset}
                    onChange={(nextOffset) =>
                      updateParams({ offset: nextOffset > 0 ? String(nextOffset) : null }, false)
                    }
                  />
                </div>
              ) : (
                <div className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--text-secondary)]">
                  No learning activities logged yet. Click &ldquo;Log activity&rdquo; to record your first study session.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {studentId ? (
        <ActivityFormModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          studentId={studentId}
          resources={allResourcesForModalQuery.data?.items ?? []}
          initialResourceId={initialResourceId}
          editingActivity={editingActivity}
        />
      ) : null}
    </div>
  );
}
