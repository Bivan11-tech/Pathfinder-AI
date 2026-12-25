"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GitBranch,
  GraduationCap,
  Map,
  ShieldCheck,
  Target,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { normalizeSkillId } from "@/lib/constants/skillMeta";
import {
  formatActivityTypeLabel,
  formatMinutes,
  formatRelativeDate,
} from "@/lib/utils/format";
import { SkillProficiencyChart } from "@/components/features/dashboard/SkillProficiencyChart";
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

function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string;
  subtext: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "primary" | "warning" | "default";
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
          <Icon
            className={
              accent === "primary"
                ? "h-4 w-4 text-[var(--brand-primary)]"
                : accent === "warning"
                  ? "h-4 w-4 text-[var(--status-warning)]"
                  : "h-4 w-4 text-[var(--text-muted)]"
            }
            aria-hidden="true"
          />
        </div>
        <p className="mt-2 font-mono text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums leading-tight">
          {value}
        </p>
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">{subtext}</p>
      </CardContent>
    </Card>
  );
}

export function StudentDashboard() {
  const { user } = useAuth();
  const studentId = user?.student_id;

  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(studentId ?? ""),
    queryFn: () => api.students.dashboard(studentId!),
    enabled: Boolean(studentId),
  });

  if (!studentId) {
    return (
      <Alert variant="warning" title="No student profile linked">
        Complete onboarding to unlock your dashboard.
      </Alert>
    );
  }

  if (dashboardQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-8" />
          <Skeleton className="h-96 lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <Alert variant="danger" title="Unable to load dashboard">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            {dashboardQuery.error instanceof Error
              ? dashboardQuery.error.message
              : "Could not load your student dashboard."}
          </span>
          <Button size="sm" variant="outline" onClick={() => dashboardQuery.refetch()}>
            Retry
          </Button>
        </div>
      </Alert>
    );
  }

  const {
    student,
    active_plan,
    skill_proficiencies,
    skill_gaps,
    mastery_summary,
    recent_activities,
    recent_adaptations,
    recommended_next_actions,
  } = dashboardQuery.data;

  const proposedAdaptation = recent_adaptations.find((a) => a.status === "proposed");
  const totalAssessments =
    mastery_summary.submitted_diagnostics_count + mastery_summary.practice_attempts_count;
  const upcomingItems =
    active_plan?.plan_payload.semesters?.flatMap((sem) =>
      (sem.items ?? []).map((item) => ({ ...item, semester_label: sem.semester_label })),
    ) ?? [];

  return (
    <div className="space-y-6">
      {proposedAdaptation ? (
        <Alert
          variant="warning"
          title={`Proposed roadmap v${proposedAdaptation.version} awaits review`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {proposedAdaptation.adaptation_metadata?.summary ||
                proposedAdaptation.created_reason}
            </span>
            <Link
              href={`/plan?version=${proposedAdaptation.version}`}
              className="font-medium underline underline-offset-2"
            >
              Review plan
            </Link>
          </div>
        </Alert>
      ) : null}

      {/* Welcome Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {student.name}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span>{student.branch}</span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              Year {student.current_year} · Sem {student.current_semester}
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              CGPA {student.cgpa.toFixed(2)}
            </span>
            <Badge variant="primary">{student.target_goal}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/courses?view=eligible">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              Eligible courses
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/resources?tab=recommended">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Recommended resources
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI Row — zero fabricated numbers */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Avg Proficiency"
          value={
            mastery_summary.average_proficiency_score !== null
              ? `${Math.round(mastery_summary.average_proficiency_score)}%`
              : "—"
          }
          subtext={
            mastery_summary.tracked_skills_count > 0
              ? `Across ${mastery_summary.tracked_skills_count} tracked skill(s)`
              : "Unassessed — no scored evidence yet"
          }
          icon={Target}
          accent={mastery_summary.average_proficiency_score !== null ? "primary" : "default"}
        />
        <StatCard
          label="Verified Skills"
          value={`${mastery_summary.verified_skills_count}`}
          subtext={
            mastery_summary.self_declared_only_skills_count > 0
              ? `${mastery_summary.self_declared_only_skills_count} self-declared only`
              : mastery_summary.tracked_skills_count > 0
                ? "All tracked skills verified"
                : "No evidence recorded"
          }
          icon={ShieldCheck}
          accent={mastery_summary.verified_skills_count > 0 ? "primary" : "warning"}
        />
        <StatCard
          label="Assessments Done"
          value={`${totalAssessments}`}
          subtext={`${mastery_summary.submitted_diagnostics_count} diagnostic · ${mastery_summary.practice_attempts_count} practice`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Logged Study Time"
          value={
            mastery_summary.total_logged_minutes > 0
              ? formatMinutes(mastery_summary.total_logged_minutes)
              : "0m"
          }
          subtext={`${mastery_summary.completed_activities_count} completed · effort only, not mastery`}
          icon={Clock}
        />
      </div>

      {/* Main Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Recommended Next Actions */}
          <Card>
            <CardHeader>
              <CardTitle>Recommended Next Actions</CardTitle>
              <CardDescription>
                Generated directly by the backend from your actual gaps, plan status, and logs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {recommended_next_actions.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No urgent next actions reported right now.
                </p>
              ) : (
                recommended_next_actions.map((action, idx) => {
                  const skillParam = action.skill_id
                    ? `&skill_id=${encodeURIComponent(normalizeSkillId(action.skill_id))}`
                    : "";
                  const href =
                    action.action_type === "take_diagnostic"
                      ? "/diagnostic"
                      : action.action_type === "generate_plan"
                        ? "/plan"
                        : action.action_type === "close_skill_gap"
                          ? `/resources?tab=recommended${skillParam}`
                          : action.action_type === "start_learning"
                            ? "/resources?tab=recommended"
                            : null;
                  const unavailableLabel = "Coming soon";

                  return (
                    <div
                      key={`${action.action_type}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {action.title}
                        </p>
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {action.reason}
                        </p>
                      </div>
                      {href ? (
                        <Button asChild size="sm" variant="secondary">
                          <Link href={href}>
                            Open
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      ) : (
                        <Badge variant="neutral">{unavailableLabel}</Badge>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <SkillProficiencyChart
            proficiencies={skill_proficiencies}
            gaps={skill_gaps}
          />
        </div>

        {/* Right Rail */}
        <div className="space-y-6 lg:col-span-4">
          {/* Active Roadmap Snapshot */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Map className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                  Active Roadmap
                </CardTitle>
                {active_plan ? (
                  <Badge variant="primary" className="font-mono">
                    v{active_plan.version}
                  </Badge>
                ) : (
                  <Badge variant="neutral">None</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {!active_plan ? (
                <div className="space-y-3 text-sm text-[var(--text-secondary)]">
                  <p>No active learning plan exists yet for your profile.</p>
                  <Button asChild size="sm" variant="secondary">
                    <Link href="/plan">Open roadmap setup</Link>
                  </Button>
                </div>
              ) : (
                <>
                  {active_plan.plan_payload.goal_summary ? (
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {active_plan.plan_payload.goal_summary}
                    </p>
                  ) : null}
                  {upcomingItems.length > 0 ? (
                    <ul className="space-y-2">
                      {upcomingItems.slice(0, 3).map((item, idx) => (
                        <li
                          key={`${item.code_or_id}-${idx}`}
                          className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[var(--brand-primary)]">
                              {item.code_or_id}
                            </span>
                            <span className="text-[var(--text-muted)]">
                              {item.semester_label}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate font-medium text-[var(--text-primary)]">
                            {item.title}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Full roadmap viewer and version diffs arrive in Phase 4.
                  </p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Recent Adaptations */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[var(--status-warning)]" aria-hidden="true" />
                Recent Adaptations
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recent_adaptations.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No roadmap adaptations recorded yet.
                </p>
              ) : (
                recent_adaptations.map((ad) => (
                  <div
                    key={ad.version}
                    className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-[var(--text-primary)]">
                        v{ad.version}
                      </span>
                      <Badge
                        variant={
                          ad.status === "active"
                            ? "primary"
                            : ad.status === "proposed"
                              ? "warning"
                              : ad.status === "rejected"
                                ? "danger"
                                : "neutral"
                        }
                        className="text-[10px]"
                      >
                        {ad.status}
                      </Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[var(--text-secondary)]">
                      {ad.created_reason}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {formatRelativeDate(ad.created_at)}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Recent Activities */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                Recent Activity
              </CardTitle>
              <Link
                href="/resources?tab=activity"
                className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
              >
                Log / View
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recent_activities.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No study activities logged yet. Use Resources to record study time.
                </p>
              ) : (
                recent_activities.slice(0, 5).map((act) => (
                  <div
                    key={act.activity_id}
                    className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[var(--text-primary)]">
                        {act.resource_id}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        {formatActivityTypeLabel(act.activity_type)} ·{" "}
                        {formatRelativeDate(act.created_at)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <p className="text-[var(--text-primary)]">
                        {formatMinutes(act.duration_minutes)}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {Math.round(act.completion_percentage)}%
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
