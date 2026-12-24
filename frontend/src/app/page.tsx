"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  GitCompare,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import { PublicNavbar } from "@/components/layout/PublicNavbar";
import { HealthPill } from "@/components/layout/HealthPill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const LEARNING_LOOP = [
  { step: "01", title: "Assess", detail: "Server-graded diagnostic MCQs establish baseline gaps." },
  { step: "02", title: "Personalise", detail: "Rule-validated roadmaps respect prerequisites & credits." },
  { step: "03", title: "Learn", detail: "Targeted resources separate effort from verified skill." },
  { step: "04", title: "Practise", detail: "MCQ & objective checks record weighted evidence." },
  { step: "05", title: "Adapt", detail: "Signal-driven proposals show diffs before acceptance." },
  { step: "06", title: "Mastery", detail: "Confidence reflects reliability weight & evidence depth." },
];

const TRUST_PILLARS = [
  {
    icon: ShieldCheck,
    title: "Honest Evidence Weighting",
    description:
      "Self-declared skills carry 0.3 reliability weight. Course completions satisfy prerequisites but never fabricate skill mastery.",
    accent: "primary" as const,
  },
  {
    icon: GraduationCap,
    title: "Deterministic Rule Validation",
    description:
      "Every generated roadmap is validated server-side against prerequisites, semester offerings, CGPA caps, and credit limits.",
    accent: "default" as const,
  },
  {
    icon: GitCompare,
    title: "Versioned Plan Adaptations",
    description:
      "Updates create proposed roadmap versions with clear added, removed, and modified diffs so you approve changes intentionally.",
    accent: "warning" as const,
  },
  {
    icon: Sparkles,
    title: "Context-Aware AI Buddy",
    description:
      "Isolated chat sessions grounded in your actual goals, gaps, and active plan — with graceful fallback when AI is unavailable.",
    accent: "ai" as const,
  },
];

export default function LandingPage() {
  const coursesQuery = useQuery({
    queryKey: queryKeys.courses.list({ limit: 3 }),
    queryFn: () => api.courses.list({ limit: 3 }),
  });

  const resourcesQuery = useQuery({
    queryKey: queryKeys.resources.list({ limit: 3 }),
    queryFn: () => api.resources.list({ limit: 3 }),
  });

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <PublicNavbar />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-[var(--border-default)]">
          <div
            className="cartographic-grid pointer-events-none absolute inset-0 opacity-25"
            aria-hidden="true"
          />
          <div className="relative mx-auto grid max-w-[1320px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-24">
            <div className="space-y-6 lg:col-span-7">
              <Badge variant="primary">Academic Cartography · Evidence-First</Badge>
              <h1 className="max-w-2xl text-4xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] sm:text-5xl">
                Adaptive academic planning backed by{" "}
                <span className="text-[var(--brand-primary)]">verified mastery</span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
                PathfinderAI maps your real course eligibility, diagnostic evidence, and
                skill gaps into versioned semester roadmaps — with zero fabricated streaks
                and transparent provenance on every score.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/register">
                    Start your assessment
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/courses">Browse course catalog</Link>
                </Button>
              </div>
            </div>

            {/* Honest illustrative model card (clearly labeled as example schema) */}
            <div className="lg:col-span-5">
              <Card className="border-[var(--border-strong)] bg-[var(--bg-surface)]">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                      How Evidence Provenance Works
                    </CardTitle>
                    <Badge variant="neutral">Example</Badge>
                  </div>
                  <CardDescription>
                    Every skill tracks reliability weight instead of treating completion as mastery.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between rounded-[8px] border border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Diagnostic Assessment
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Server-graded MCQ evidence
                      </p>
                    </div>
                    <Badge variant="primary" className="font-mono tabular-nums">
                      weight 1.0
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-[8px] border border-[var(--brand-primary-border)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Practice Exercise
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Objective or MCQ check
                      </p>
                    </div>
                    <Badge variant="primary" className="font-mono tabular-nums">
                      weight 0.7
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-[8px] border border-[var(--status-warning-border)] bg-[var(--status-warning-soft)] px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Self-Declared Skill
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Needs verification check
                      </p>
                    </div>
                    <Badge variant="warning" className="font-mono tabular-nums">
                      weight 0.3
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-[8px] border border-dashed border-[var(--status-neutral-border)] bg-[var(--status-neutral-soft)] px-3.5 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Course Completion Only
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Unlocks prerequisites only
                      </p>
                    </div>
                    <Badge variant="neutral" className="font-mono tabular-nums">
                      weight 0.0
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* 6-step Learning Loop */}
        <section className="mx-auto max-w-[1320px] px-4 py-14 sm:px-6">
          <div className="mb-8 space-y-2">
            <p className="font-mono text-xs tracking-wide text-[var(--brand-primary)] uppercase">
              Closed Learning Loop
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.02em]">
              Six disciplined stages from baseline to mastery
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {LEARNING_LOOP.map((item) => (
              <Card key={item.step} className="bg-[var(--bg-surface)]">
                <CardContent className="space-y-2 p-5">
                  <span className="font-mono text-xs font-medium text-[var(--brand-primary)] tabular-nums">
                    {item.step}
                  </span>
                  <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.detail}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Trust Pillars */}
        <section className="border-y border-[var(--border-default)] bg-[var(--bg-sidebar)]">
          <div className="mx-auto max-w-[1320px] px-4 py-14 sm:px-6">
            <div className="mb-8 space-y-2">
              <h2 className="text-2xl font-semibold tracking-[-0.02em]">
                Built for academic honesty
              </h2>
              <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
                The backend enforces grading, prerequisites, mastery confidence, and plan
                validation. The interface renders those facts transparently.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {TRUST_PILLARS.map(({ icon: Icon, title, description, accent }) => (
                <Card key={title} className="bg-[var(--bg-surface)]">
                  <CardHeader>
                    <div className="mb-1 flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]">
                      <Icon
                        className={
                          accent === "primary"
                            ? "h-4.5 w-4.5 text-[var(--brand-primary)]"
                            : accent === "warning"
                              ? "h-4.5 w-4.5 text-[var(--status-warning)]"
                              : accent === "ai"
                                ? "h-4.5 w-4.5 text-[var(--brand-ai)]"
                                : "h-4.5 w-4.5 text-[var(--text-primary)]"
                        }
                        aria-hidden="true"
                      />
                    </div>
                    <CardTitle>{title}</CardTitle>
                    <CardDescription>{description}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Public Catalog Preview (Live API) */}
        <section className="mx-auto max-w-[1320px] space-y-10 px-4 py-14 sm:px-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold tracking-[-0.02em]">
                  Course catalog preview
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Live sample from the public catalog endpoint.
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/courses">
                  Explore all courses
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            {coursesQuery.isLoading ? (
              <div className="grid gap-4 md:grid-cols-3">
                <Skeleton className="h-36 w-full" />
                <Skeleton className="h-36 w-full" />
                <Skeleton className="h-36 w-full" />
              </div>
            ) : coursesQuery.isError ? (
              <Card>
                <CardContent className="p-6 text-sm text-[var(--text-secondary)]">
                  Unable to load courses from the API right now. Make sure the backend server is
                  running and try again.
                </CardContent>
              </Card>
            ) : coursesQuery.data?.items.length ? (
              <div className="grid gap-4 md:grid-cols-3">
                {coursesQuery.data.items.map((course) => (
                  <Card key={course.course_code} className="flex flex-col">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="default" className="font-mono">
                          {course.course_code}
                        </Badge>
                        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                          {course.credits} cr
                        </span>
                      </div>
                      <CardTitle className="mt-1">{course.title}</CardTitle>
                    </CardHeader>
                    <CardContent className="mt-auto flex flex-wrap gap-1.5 text-xs text-[var(--text-secondary)]">
                      <Badge variant="neutral">{course.course_type}</Badge>
                      <Badge variant="default">{course.department}</Badge>
                      {course.semester_offered ? (
                        <Badge variant="default">{course.semester_offered} sem</Badge>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="p-6 text-sm text-[var(--text-secondary)]">
                  No courses are seeded in the catalog yet.
                </CardContent>
              </Card>
            )}
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold tracking-[-0.02em]">
                  Learning resources preview
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Open courseware and curated practice sets indexed for recommendations.
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/resources">
                  Explore all resources
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>

            {resourcesQuery.isLoading ? (
              <div className="grid gap-4 md:grid-cols-3">
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : resourcesQuery.isError ? (
              <Card>
                <CardContent className="p-6 text-sm text-[var(--text-secondary)]">
                  Unable to load learning resources right now.
                </CardContent>
              </Card>
            ) : resourcesQuery.data?.items.length ? (
              <div className="grid gap-4 md:grid-cols-3">
                {resourcesQuery.data.items.map((res) => (
                  <Card key={res.resource_id} className="flex flex-col">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="primary" className="gap-1">
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          {res.source_type}
                        </Badge>
                        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                          {res.estimated_hours}h
                        </span>
                      </div>
                      <CardTitle className="mt-1">{res.title}</CardTitle>
                    </CardHeader>
                    <CardContent className="mt-auto flex flex-wrap gap-1.5">
                      <Badge variant="default">
                        {res.skill_name ?? getSkillLabel(res.skill_id)}
                      </Badge>
                      <Badge variant="neutral">{res.difficulty}</Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="p-6 text-sm text-[var(--text-secondary)]">
                  No learning resources are seeded yet.
                </CardContent>
              </Card>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-sidebar)]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <p className="text-xs text-[var(--text-muted)]">
            PathfinderAI — Adaptive Academic Planning & Verified Mastery
          </p>
          <HealthPill />
        </div>
      </footer>
    </div>
  );
}
