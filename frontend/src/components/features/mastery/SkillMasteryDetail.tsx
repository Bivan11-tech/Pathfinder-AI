"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowLeft, ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { formatShortDate } from "@/lib/utils/format";
import {
  EvidenceProvenanceBadge,
  MasteryLevelBadge,
} from "@/components/shared/MasteryBadges";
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

export function SkillMasteryDetail({ skillId }: { skillId: string }) {
  const { user } = useAuth();
  const studentId = user?.student_id;

  const skillQuery = useQuery({
    queryKey: queryKeys.masterySkill(studentId ?? "", skillId),
    queryFn: () => api.students.masterySkill(studentId!, skillId),
    enabled: Boolean(studentId),
  });

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to inspect skill mastery.</Alert>;
  }

  if (skillQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (skillQuery.isError || !skillQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/mastery">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to mastery
          </Link>
        </Button>
        <Alert variant="danger" title="Skill not found">
          Could not load mastery detail for <span className="font-mono">{skillId}</span>.
        </Alert>
      </div>
    );
  }

  const skill = skillQuery.data;
  const chartData = skill.historical_progression.map((pt, idx) => ({
    label: pt.created_at ? formatShortDate(pt.created_at) : `#${idx + 1}`,
    score: Math.round(pt.mastery_score),
    confidence: Math.round(pt.confidence * 100),
  }));

  const action = skill.recommended_next_action;
  const actionHref =
    action.action_type === "take_diagnostic" || action.action_type === "verify_skill"
      ? "/diagnostic"
      : action.action_type === "study_and_practice"
        ? `/resources?tab=recommended&skill_id=${encodeURIComponent(skill.skill_id)}`
        : action.action_type === "advance_practice"
          ? `/practice?skill_id=${encodeURIComponent(skill.skill_id)}`
          : "/dashboard";

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/mastery">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to mastery
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <MasteryLevelBadge level={skill.mastery_level} />
              <EvidenceProvenanceBadge
                hasVerified={skill.has_verified_evidence}
                evidenceCount={skill.evidence_count}
                isCourseOnly={
                  skill.evidence_count === 0 &&
                  skill.covered_by_completed_courses.length > 0
                }
              />
              <Badge variant="default" className="font-mono text-[11px]">
                {skill.skill_id}
              </Badge>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
              Confidence {Math.round(skill.confidence * 100)}%
            </span>
          </div>
          <CardTitle className="mt-2 text-2xl tracking-[-0.02em]">{skill.skill_name}</CardTitle>
          <CardDescription>
            {skill.category ? `${skill.category} · ` : ""}
            Weighted proficiency score:{" "}
            <span className="font-mono text-[var(--text-primary)]">
              {skill.proficiency_score !== null ? `${Math.round(skill.proficiency_score)}%` : "Unassessed"}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">{action.title}</p>
              <p className="text-xs text-[var(--text-secondary)]">{action.reason}</p>
            </div>
            <Button asChild size="sm">
              <Link href={actionHref}>
                Continue
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Historical Progression Line Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Historical Progression</CardTitle>
          <CardDescription>
            Snapshots recorded by the server after assessments and practice attempts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              No historical snapshots recorded for this skill yet.
            </p>
          ) : (
            <div className="h-[240px] w-full" role="img" aria-label="Skill progression chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid stroke="var(--border-default)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fill: "var(--text-secondary)", fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: "var(--text-muted)", fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="Mastery %"
                    stroke="var(--brand-primary)"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="confidence"
                    name="Confidence %"
                    stroke="var(--brand-ai)"
                    strokeDasharray="4 4"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Source Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Source Breakdown</CardTitle>
            <CardDescription>Contribution by evidence source type.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {Object.keys(skill.source_breakdown).length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No evidence sources yet.</p>
            ) : (
              Object.entries(skill.source_breakdown).map(([src, vals]) => (
                <div
                  key={src}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-mono font-medium text-[var(--text-primary)]">{src}</p>
                    <p className="text-[var(--text-muted)] tabular-nums">
                      {vals.count} entry(s) · total weight {vals.total_weight}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[var(--brand-primary)]">
                    {vals.weighted_average_score !== null
                      ? `${Math.round(vals.weighted_average_score)}%`
                      : "—"}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Assessment Results */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Assessment Results</CardTitle>
            <CardDescription>Combined diagnostic and practice outcomes.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!skill.recent_assessment_results?.length ? (
              <p className="text-sm text-[var(--text-muted)]">No graded attempts recorded yet.</p>
            ) : (
              skill.recent_assessment_results.map((res, idx) => (
                <div
                  key={`${res.source}-${res.reference_id}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    {res.is_correct ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4 text-[var(--status-danger)]" aria-hidden="true" />
                    )}
                    <div>
                      <p className="font-mono text-[var(--text-primary)]">{res.source}</p>
                      <p className="text-[var(--text-muted)]">{formatShortDate(res.timestamp)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums">
                      {Math.round(res.score_percentage)}%
                    </span>
                    {res.source === "diagnostic_quiz" ? (
                      <Link
                        href={`/diagnostic/${encodeURIComponent(res.reference_id)}`}
                        className="text-[var(--brand-primary)] hover:underline"
                      >
                        Review
                      </Link>
                    ) : res.exercise_id ? (
                      <Link
                        href={`/practice/${encodeURIComponent(res.exercise_id)}`}
                        className="text-[var(--brand-primary)] hover:underline"
                      >
                        Retry
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Raw Evidence Records */}
      <Card>
        <CardHeader>
          <CardTitle>Skill Evidence Records</CardTitle>
        </CardHeader>
        <CardContent>
          {!skill.evidence_records?.length ? (
            <p className="text-sm text-[var(--text-muted)]">No raw evidence rows stored.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4 font-medium">ID</th>
                    <th className="py-2 pr-4 font-medium">Source</th>
                    <th className="py-2 pr-4 font-medium">Score</th>
                    <th className="py-2 pr-4 font-medium">Weight</th>
                    <th className="py-2 pr-4 font-medium">Verified</th>
                    <th className="py-2 font-medium">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)] text-xs">
                  {skill.evidence_records.map((ev) => (
                    <tr key={ev.evidence_id}>
                      <td className="py-2.5 pr-4 font-mono text-[var(--text-muted)]">
                        #{ev.evidence_id}
                      </td>
                      <td className="py-2.5 pr-4 font-mono">{ev.source_type}</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {Math.round(ev.proficiency_score)}%
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">
                        {ev.reliability_weight}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={ev.is_verified ? "primary" : "warning"}>
                          {ev.is_verified ? "Yes" : "No"}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-[var(--text-muted)]">
                        {formatShortDate(ev.updated_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
