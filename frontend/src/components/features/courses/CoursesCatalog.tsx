"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RotateCcw, Search } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import {
  SEEDED_ACADEMIC_RULE_DEFAULTS,
  SEEDED_SKILLS,
  getSkillLabel,
} from "@/lib/constants/skillMeta";
import type { CourseItem } from "@/types/api";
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

export function CoursesCatalog() {
  const { user, status } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const studentId = status === "authenticated" && user?.role !== "admin" ? user?.student_id : null;

  const viewParam = searchParams.get("view") === "eligible" && studentId ? "eligible" : "all";
  const qParam = searchParams.get("q") ?? "";
  const department = searchParams.get("department") ?? "";
  const courseType = searchParams.get("course_type") ?? "";
  const semester = searchParams.get("semester") ?? "";
  const skillId = searchParams.get("skill_id") ?? "";
  const sortBy = searchParams.get("sort_by") ?? "course_code";
  const sortOrder = (searchParams.get("sort_order") === "desc" ? "desc" : "asc") as "asc" | "desc";
  const targetSemester = searchParams.get("target_semester") ?? "";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const [searchDraft, setSearchDraft] = React.useState(qParam);
  React.useEffect(() => {
    setSearchDraft(qParam);
  }, [qParam]);

  const updateParams = React.useCallback(
    (patch: Record<string, string | null>, resetOffset = true) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(patch)) {
        if (!val) next.delete(key);
        else next.set(key, val);
      }
      if (resetOffset) next.delete("offset");
      const qs = next.toString();
      router.replace(qs ? `/courses?${qs}` : "/courses", { scroll: false });
    },
    [router, searchParams],
  );

  // Debounce search text into URL param
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchDraft.trim() !== qParam.trim()) {
        updateParams({ q: searchDraft.trim() || null });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchDraft, qParam, updateParams]);

  const catalogFilters = {
    q: qParam || undefined,
    department: department || undefined,
    course_type: courseType || undefined,
    semester: semester || undefined,
    skill_id: skillId || undefined,
    sort_by: sortBy,
    sort_order: sortOrder,
    limit: PAGE_SIZE,
    offset,
  };

  const coursesQuery = useQuery({
    queryKey: queryKeys.courses.list(catalogFilters),
    queryFn: () => api.courses.list(catalogFilters),
    enabled: viewParam === "all",
  });

  const eligibleQuery = useQuery({
    queryKey: queryKeys.eligibleCourses(studentId ?? "", targetSemester || null),
    queryFn: () => api.students.eligibleCourses(studentId!, targetSemester || undefined),
    enabled: Boolean(studentId),
  });

  const eligibleCodes = React.useMemo(
    () => new Set((eligibleQuery.data?.items ?? []).map((c) => c.course_code)),
    [eligibleQuery.data],
  );
  const completedCodes = React.useMemo(
    () => new Set(eligibleQuery.data?.completed_course_codes ?? []),
    [eligibleQuery.data],
  );

  const renderEligibilityBadge = (courseCode: string) => {
    if (!studentId || !eligibleQuery.data) return null;
    if (completedCodes.has(courseCode)) {
      return <Badge variant="neutral">Completed</Badge>;
    }
    if (eligibleCodes.has(courseCode)) {
      return <Badge variant="primary">Eligible</Badge>;
    }
    return (
      <Badge
        variant="warning"
        title="Not returned by server eligible-courses check. The backend does not expose per-course rejection reason codes."
      >
        Not in eligible list
      </Badge>
    );
  };

  const clearFilters = () => {
    setSearchDraft("");
    router.replace(viewParam === "eligible" ? "/courses?view=eligible" : "/courses", {
      scroll: false,
    });
  };

  const renderCourseCard = (course: CourseItem) => (
    <Card
      key={course.course_code}
      className="flex flex-col transition-colors hover:border-[var(--border-strong)]"
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="default" className="font-mono">
              {course.course_code}
            </Badge>
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              {course.credits} cr
            </span>
          </div>
          {renderEligibilityBadge(course.course_code)}
        </div>
        <CardTitle className="mt-1">{course.title}</CardTitle>
        <CardDescription className="line-clamp-2">{course.syllabus_text}</CardDescription>
      </CardHeader>

      <CardContent className="mt-auto space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="default">{course.department}</Badge>
          <Badge variant="neutral">{course.course_type}</Badge>
          <Badge variant="default">{course.mode}</Badge>
          {course.semester_offered ? (
            <Badge variant="default">{course.semester_offered} sem</Badge>
          ) : null}
        </div>

        {course.skills.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {course.skills.map((sk) => (
              <Badge key={sk.skill_id} variant="primary" className="text-[11px]">
                {sk.name || getSkillLabel(sk.skill_id)}
              </Badge>
            ))}
          </div>
        ) : null}

        {course.prerequisites.length > 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Prereq:{" "}
            <span className="font-mono text-[var(--text-secondary)]">
              {course.prerequisites
                .map((p) => `${p.prereq_course_code}${p.logic_group === "OR" ? " (OR)" : ""}`)
                .join(", ")}
            </span>
          </p>
        ) : null}

        <Button asChild variant="outline" size="sm" className="w-full">
          <Link href={`/courses/${encodeURIComponent(course.course_code)}`}>
            View details
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );

  const activeItems =
    viewParam === "eligible" ? eligibleQuery.data?.items ?? [] : coursesQuery.data?.items ?? [];
  const isLoading = viewParam === "eligible" ? eligibleQuery.isLoading : coursesQuery.isLoading;
  const isError = viewParam === "eligible" ? eligibleQuery.isError : coursesQuery.isError;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Course Catalog
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Seeded default rule context: max{" "}
            <span className="font-mono">{SEEDED_ACADEMIC_RULE_DEFAULTS.maxCreditsPerSem}</span>{" "}
            cr/sem, Minor CGPA &ge;{" "}
            <span className="font-mono">{SEEDED_ACADEMIC_RULE_DEFAULTS.minCgpaMinor}</span>, max{" "}
            <span className="font-mono">{SEEDED_ACADEMIC_RULE_DEFAULTS.maxOnlineCredits}</span>{" "}
            online cr.
          </p>
        </div>

        {studentId ? (
          <div
            role="tablist"
            aria-label="Course view mode"
            className="inline-flex rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewParam === "all"}
              onClick={() => updateParams({ view: null })}
              className={cn(
                "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                viewParam === "all"
                  ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              All Courses
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewParam === "eligible"}
              onClick={() => updateParams({ view: "eligible" })}
              className={cn(
                "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                viewParam === "eligible"
                  ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              Eligible For Me
              {eligibleQuery.data ? (
                <span className="ml-1.5 font-mono tabular-nums">
                  ({eligibleQuery.data.total})
                </span>
              ) : null}
            </button>
          </div>
        ) : null}
      </div>

      {/* Filters */}
      {viewParam === "all" ? (
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative sm:col-span-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search code or title..."
                aria-label="Search courses"
                className="pl-9"
              />
            </div>

            <select
              aria-label="Filter by department"
              value={department}
              onChange={(e) => updateParams({ department: e.target.value || null })}
              className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="">All departments</option>
              <option value="CSE">CSE</option>
              <option value="MATH">MATH</option>
            </select>

            <select
              aria-label="Filter by course type"
              value={courseType}
              onChange={(e) => updateParams({ course_type: e.target.value || null })}
              className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="">All types</option>
              <option value="Core">Core</option>
              <option value="Minor">Minor</option>
              <option value="Open Elective">Open Elective</option>
            </select>

            <select
              aria-label="Filter by semester"
              value={semester}
              onChange={(e) => updateParams({ semester: e.target.value || null })}
              className="h-10 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="">All semesters</option>
              <option value="Odd">Odd</option>
              <option value="Even">Even</option>
              <option value="Both">Both</option>
            </select>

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

            <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-6">
              <select
                aria-label="Sort courses by"
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [sb, so] = e.target.value.split(":");
                  updateParams({ sort_by: sb ?? "course_code", sort_order: so ?? "asc" });
                }}
                className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value="course_code:asc">Sort: Code (A→Z)</option>
                <option value="course_code:desc">Sort: Code (Z→A)</option>
                <option value="title:asc">Sort: Title (A→Z)</option>
                <option value="credits:desc">Sort: Credits (High→Low)</option>
                <option value="department:asc">Sort: Department</option>
              </select>
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset filters
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Showing server-verified eligible courses for your profile (prerequisites, completed
              courses, and Minor CGPA rules applied).
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="eligible-sem" className="text-xs text-[var(--text-muted)]">
                Target semester:
              </label>
              <select
                id="eligible-sem"
                value={targetSemester}
                onChange={(e) => updateParams({ target_semester: e.target.value || null })}
                className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
              >
                <option value="">Any semester</option>
                <option value="Odd">Odd</option>
                <option value="Even">Even</option>
              </select>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      ) : isError ? (
        <Alert variant="danger" title="Failed to load courses">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Could not fetch courses from the server.</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                viewParam === "eligible" ? eligibleQuery.refetch() : coursesQuery.refetch()
              }
            >
              Retry
            </Button>
          </div>
        </Alert>
      ) : activeItems.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-10 text-center">
            <p className="text-sm text-[var(--text-secondary)]">
              {viewParam === "eligible"
                ? "No eligible courses were returned for the selected semester."
                : "No courses matched your current filters."}
            </p>
            {viewParam === "all" ? (
              <Button size="sm" variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activeItems.map(renderCourseCard)}
          </div>
          {viewParam === "all" && coursesQuery.data ? (
            <PaginationControls
              total={coursesQuery.data.total}
              limit={PAGE_SIZE}
              offset={offset}
              onChange={(nextOffset) =>
                updateParams({ offset: nextOffset > 0 ? String(nextOffset) : null }, false)
              }
            />
          ) : null}
        </>
      )}
    </div>
  );
}
