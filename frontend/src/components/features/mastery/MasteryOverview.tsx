"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { ArrowRight, BookOpen, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { SEEDED_SKILLS, getSkillLabel } from "@/lib/constants/skillMeta";
import { formatShortDate } from "@/lib/utils/format";
import {
  EvidenceProvenanceBadge,
  MasteryLevelBadge,
} from "@/components/shared/MasteryBadges";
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

const EVIDENCE_PAGE_SIZE = 20;

export function MasteryOverview() {
  const { user } = useAuth();
  const studentId = user?.student_id;

  const [evSkillFilter, setEvSkillFilter] = React.useState("");
  const [evSourceFilter, setEvSourceFilter] = React.useState("");
  const [verifiedOnly, setVerifiedOnly] = React.useState(false);
  const [evOffset, setEvOffset] = React.useState(0);

  const masteryQuery = useQuery({
    queryKey: queryKeys.mastery(studentId ?? ""),
    queryFn: () => api.students.mastery(studentId!),
    enabled: Boolean(studentId),
  });

  const evidenceFilters = {
    skill_id: evSkillFilter || undefined,
    source_type: evSourceFilter || undefined,
    verified_only: verifiedOnly || undefined,
    limit: EVIDENCE_PAGE_SIZE,
    offset: evOffset,
  };
  const evidenceQuery = useQuery({
    queryKey: queryKeys.evidence(studentId ?? "", evidenceFilters),
    queryFn: () => api.students.evidence(studentId!, evidenceFilters),
    enabled: Boolean(studentId),
  });

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to view mastery analytics.</Alert>;
  }

  if (masteryQuery.isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (masteryQuery.isError || !masteryQuery.data) {
    return (
      <Alert variant="danger" title="Could not load mastery overview">
        <Button size="sm" variant="outline" onClick={() => masteryQuery.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const { summary, config, skills } = masteryQuery.data;
  const assessedSkills = skills.filter((s) => s.proficiency_score !== null);
  const radarData = assessedSkills.map((s) => ({
    skill: s.skill_name.length > 14 ? `${s.skill_name.slice(0, 13)}…` : s.skill_name,
    score: Math.round(s.proficiency_score ?? 0),
    confidence: Math.round(s.confidence * 100),
  }));

  const sourceDefaults = Object.entries(config.source_reliability_defaults).sort(
    (a, b) => b[1] - a[1],
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Mastery & Evidence
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Evidence provenance, reliability weighting, and completed-course separation returned
          directly by the backend.
        </p>
      </div>

      {/* Summary Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--text-muted)]">Tracked Skills</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {summary.tracked_skills_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--text-muted)]">Assessed</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {summary.assessed_skills_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--text-muted)]">Verified</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[var(--brand-primary)] tabular-nums">
              {summary.verified_skills_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--text-muted)]">Mastered</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[var(--brand-secondary)] tabular-nums">
              {summary.mastered_skills_count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--text-muted)]">Unassessed Course Skills</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[var(--status-warning)] tabular-nums">
              {summary.unassessed_completed_course_skills_count}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Dynamic Weight Legend from Server Config */}
      <Alert variant="info" title={`Evidence Calibration (verified threshold >= ${config.verified_reliability_threshold})`}>
        <div className="space-y-2">
          <p>{config.note}</p>
          <div className="flex flex-wrap gap-1.5">
            {sourceDefaults.map(([source, weight]) => (
              <Badge
                key={source}
                variant={
                  weight >= config.verified_reliability_threshold
                    ? "primary"
                    : weight > 0
                      ? "warning"
                      : "neutral"
                }
                className="font-mono text-[10px]"
              >
                {source}: {weight}
              </Badge>
            ))}
          </div>
        </div>
      </Alert>

      {/* Radar Chart (when >= 3 assessed skills) */}
      {radarData.length >= 3 ? (
        <Card>
          <CardHeader>
            <CardTitle>Assessed Skills Radar</CardTitle>
            <CardDescription>
              Proficiency score (%) overlaid with confidence (%) from evidence weight and depth.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full" role="img" aria-label="Skill mastery radar chart">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="var(--border-default)" />
                  <PolarAngleAxis
                    dataKey="skill"
                    tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
                  />
                  <PolarRadiusAxis
                    domain={[0, 100]}
                    tick={{ fill: "var(--text-muted)", fontSize: 10 }}
                  />
                  <Radar
                    name="Proficiency %"
                    dataKey="score"
                    stroke="var(--brand-primary)"
                    fill="var(--brand-primary)"
                    fillOpacity={0.25}
                  />
                  <Radar
                    name="Confidence %"
                    dataKey="confidence"
                    stroke="var(--brand-ai)"
                    fill="var(--brand-ai)"
                    fillOpacity={0.12}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Skill Cards Grid */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          Skills Breakdown
        </h2>
        {skills.length === 0 ? (
          <Card>
            <CardContent className="space-y-3 p-10 text-center">
              <p className="text-sm text-[var(--text-secondary)]">
                No tracked skills or completed-course skills exist yet.
              </p>
              <Button asChild size="sm">
                <Link href="/diagnostic">Take a diagnostic assessment</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {skills.map((skill) => (
              <Card key={skill.skill_id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <MasteryLevelBadge level={skill.mastery_level} />
                    <EvidenceProvenanceBadge
                      hasVerified={skill.has_verified_evidence}
                      evidenceCount={skill.evidence_count}
                      isCourseOnly={
                        skill.evidence_count === 0 &&
                        skill.covered_by_completed_courses.length > 0
                      }
                    />
                  </div>
                  <CardTitle className="mt-2">{skill.skill_name}</CardTitle>
                  {skill.category ? (
                    <CardDescription>{skill.category}</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent className="mt-auto space-y-3">
                  <div className="flex items-end justify-between gap-2">
                    <span className="font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
                      {skill.proficiency_score !== null
                        ? `${Math.round(skill.proficiency_score)}%`
                        : "—"}
                    </span>
                    <div className="text-right text-xs text-[var(--text-muted)] tabular-nums">
                      <p>
                        Confidence{" "}
                        <span className="font-mono text-[var(--text-primary)]">
                          {Math.round(skill.confidence * 100)}%
                        </span>
                      </p>
                      <p>
                        {skill.verified_evidence_count} verified ·{" "}
                        {skill.self_declared_evidence_count} self-decl.
                      </p>
                    </div>
                  </div>

                  {/* Confidence bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                    <div
                      className="h-full bg-[var(--brand-primary)]"
                      style={{ width: `${Math.round(skill.confidence * 100)}%` }}
                    />
                  </div>

                  {skill.covered_by_completed_courses.length > 0 ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--status-warning)]">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Completed course:{" "}
                        <span className="font-mono">
                          {skill.covered_by_completed_courses.join(", ")}
                        </span>
                      </span>
                    </div>
                  ) : null}

                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href={`/mastery/${encodeURIComponent(skill.skill_id)}`}>
                      Inspect evidence & history
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Raw Evidence Ledger */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-[var(--brand-primary)]" aria-hidden="true" />
              Raw Evidence Ledger
            </CardTitle>
            <CardDescription>
              Every underlying record used to compute mastery scores and confidence.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter evidence by skill"
              value={evSkillFilter}
              onChange={(e) => {
                setEvSkillFilter(e.target.value);
                setEvOffset(0);
              }}
              className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="">All skills</option>
              {SEEDED_SKILLS.map((s) => (
                <option key={s.skill_id} value={s.skill_id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter evidence by source"
              value={evSourceFilter}
              onChange={(e) => {
                setEvSourceFilter(e.target.value);
                setEvOffset(0);
              }}
              className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="">All sources</option>
              {sourceDefaults.map(([src]) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => {
                  setVerifiedOnly(e.target.checked);
                  setEvOffset(0);
                }}
                className="h-3.5 w-3.5 accent-[var(--brand-primary)]"
              />
              Verified only
            </label>
          </div>
        </CardHeader>
        <CardContent>
          {evidenceQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : evidenceQuery.isError ? (
            <Alert variant="danger">Could not load evidence ledger.</Alert>
          ) : evidenceQuery.data?.items.length ? (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2.5 pr-4 font-medium">ID</th>
                      <th className="py-2.5 pr-4 font-medium">Skill</th>
                      <th className="py-2.5 pr-4 font-medium">Source</th>
                      <th className="py-2.5 pr-4 font-medium">Score</th>
                      <th className="py-2.5 pr-4 font-medium">Weight</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {evidenceQuery.data.items.map((ev) => (
                      <tr key={ev.evidence_id} className="text-xs sm:text-sm">
                        <td className="py-3 pr-4 font-mono text-xs text-[var(--text-muted)]">
                          #{ev.evidence_id}
                        </td>
                        <td className="py-3 pr-4 font-medium text-[var(--text-primary)]">
                          {ev.skill_id ? getSkillLabel(ev.skill_id) : "—"}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-[var(--text-secondary)]">
                          {ev.source_type}
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums">
                          {Math.round(ev.proficiency_score)}%
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-[var(--text-secondary)]">
                          {ev.reliability_weight}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge variant={ev.is_verified ? "primary" : "warning"}>
                            {ev.is_verified ? "Verified" : "Unverified"}
                          </Badge>
                        </td>
                        <td className="py-3 text-xs text-[var(--text-muted)]">
                          {formatShortDate(ev.updated_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationControls
                total={evidenceQuery.data.total}
                limit={EVIDENCE_PAGE_SIZE}
                offset={evOffset}
                onChange={setEvOffset}
              />
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">
              No evidence records match the current filters.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
