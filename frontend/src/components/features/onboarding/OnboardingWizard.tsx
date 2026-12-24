"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { getFieldErrorsFromApiError, isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/queryKeys";
import {
  BRANCH_OPTIONS,
  FORMAT_OPTIONS,
  GOAL_OPTIONS,
  SEEDED_ACADEMIC_RULE_DEFAULTS,
  SEEDED_SKILLS,
  SELF_DECLARED_WEIGHT,
  getSkillLabel,
} from "@/lib/constants/skillMeta";
import {
  onboardingSchema,
  type OnboardingFormValues,
} from "@/lib/schemas/onboarding";
import type { OnboardStudentResponse } from "@/types/api";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const STEPS = [
  { id: 1, title: "Identity & Academics", short: "Academics" },
  { id: 2, title: "Goals & Constraints", short: "Goals" },
  { id: 3, title: "Completed Courses", short: "Courses" },
  { id: 4, title: "Initial Skills (Optional)", short: "Skills" },
] as const;

const STEP_FIELDS: Record<number, Array<keyof OnboardingFormValues>> = {
  1: ["student_id", "name", "branch", "current_year", "current_semester", "cgpa"],
  2: [
    "target_goal",
    "weekly_hours_available",
    "open_electives_remaining",
    "credit_headroom_next_sem",
  ],
  3: ["completed_courses"],
  4: ["initial_skills"],
};

export function OnboardingWizard() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [step, setStep] = React.useState(1);
  const [interestDraft, setInterestDraft] = React.useState("");
  const [courseSearch, setCourseSearch] = React.useState("");
  const [pairA, setPairA] = React.useState("");
  const [pairB, setPairB] = React.useState("");
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<OnboardStudentResponse | null>(null);
  const [skillScores, setSkillScores] = React.useState<Record<string, number | null>>({});

  const coursesQuery = useQuery({
    queryKey: queryKeys.courses.list({ limit: 100 }),
    queryFn: () => api.courses.list({ limit: 100 }),
  });

  const form = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      student_id: "",
      name: "",
      branch: "Computer Science & Engineering",
      current_year: 2,
      current_semester: 3,
      cgpa: 7.5,
      target_goal: "SDE",
      declared_interests: [],
      weekly_hours_available: 12,
      open_electives_remaining: "",
      credit_headroom_next_sem: "",
      preferred_formats: ["MIT_OCW", "Practice_Set"],
      excluded_pairs: [],
      completed_courses: [],
      initial_skills: [],
    },
    mode: "onBlur",
  });

  const cgpaVal = Number(form.watch("cgpa"));
  const targetGoal = form.watch("target_goal");
  const interests = form.watch("declared_interests") ?? [];
  const preferredFormats = form.watch("preferred_formats") ?? [];
  const excludedPairs = form.watch("excluded_pairs") ?? [];
  const completedCourses = form.watch("completed_courses") ?? [];

  const availableCourses = coursesQuery.data?.items ?? [];
  const filteredCourses = availableCourses.filter((c) => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.course_code.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.department.toLowerCase().includes(q)
    );
  });

  const goNext = async () => {
    setSubmitError(null);
    const fields = STEP_FIELDS[step];
    const valid = fields ? await form.trigger(fields) : true;
    if (!valid) return;
    setStep((prev) => Math.min(4, prev + 1));
  };

  const goBack = () => {
    setSubmitError(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const addInterest = () => {
    const trimmed = interestDraft.trim();
    if (!trimmed) return;
    if (!interests.includes(trimmed)) {
      form.setValue("declared_interests", [...interests, trimmed], { shouldDirty: true });
    }
    setInterestDraft("");
  };

  const toggleFormat = (fmt: string) => {
    const exists = preferredFormats.includes(fmt);
    form.setValue(
      "preferred_formats",
      exists ? preferredFormats.filter((item) => item !== fmt) : [...preferredFormats, fmt],
      { shouldDirty: true },
    );
  };

  const addExcludedPair = () => {
    if (!pairA || !pairB || pairA === pairB) return;
    const exists = excludedPairs.some(
      ([a, b]) => (a === pairA && b === pairB) || (a === pairB && b === pairA),
    );
    if (!exists) {
      form.setValue("excluded_pairs", [...excludedPairs, [pairA, pairB]], {
        shouldDirty: true,
      });
    }
    setPairA("");
    setPairB("");
  };

  const toggleCompletedCourse = (code: string) => {
    const exists = completedCourses.includes(code);
    form.setValue(
      "completed_courses",
      exists ? completedCourses.filter((c) => c !== code) : [...completedCourses, code],
      { shouldDirty: true },
    );
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    const constraints: Record<string, unknown> = {};
    if (values.open_electives_remaining !== "" && values.open_electives_remaining !== undefined) {
      constraints.open_electives_remaining = Number(values.open_electives_remaining);
    }
    if (values.credit_headroom_next_sem !== "" && values.credit_headroom_next_sem !== undefined) {
      constraints.credit_headroom_next_sem = Number(values.credit_headroom_next_sem);
    }
    if (values.excluded_pairs && values.excluded_pairs.length > 0) {
      constraints.excluded_pairs = values.excluded_pairs;
    }

    const preferences: Record<string, unknown> = {};
    if (values.preferred_formats && values.preferred_formats.length > 0) {
      preferences.formats = values.preferred_formats;
      preferences.preferred_formats = values.preferred_formats;
    }

    const initialSkills = Object.entries(skillScores)
      .filter((entry): entry is [string, number] => entry[1] !== null && entry[1] !== undefined)
      .map(([skill_id, score]) => ({
        skill_id,
        proficiency_score: Math.min(100, Math.max(0, Number(score))),
        source_type: "self_declared" as const,
      }));

    try {
      const response = await api.students.onboard({
        student_id: values.student_id.trim(),
        name: values.name.trim(),
        branch: values.branch.trim(),
        current_year: Number(values.current_year),
        current_semester: Number(values.current_semester),
        cgpa: Number(values.cgpa),
        // Backend strictly requires string[] course codes on onboard.
        completed_courses: values.completed_courses ?? [],
        target_goal: values.target_goal.trim(),
        declared_interests: values.declared_interests ?? [],
        weekly_hours_available: Number(values.weekly_hours_available),
        constraints,
        preferences,
        initial_skills: initialSkills,
      });

      await refreshUser();
      setResult(response);
      toast.success("Student profile created successfully.");
    } catch (error) {
      if (isApiError(error)) {
        const fieldErrors = getFieldErrorsFromApiError(error);
        for (const [key, msg] of Object.entries(fieldErrors)) {
          if (key in form.getValues()) {
            form.setError(key as keyof OnboardingFormValues, { message: msg });
          }
        }
        setSubmitError(error.message);
      } else {
        setSubmitError("Could not complete onboarding. Your draft is preserved — try again.");
      }
    }
  });

  if (result) {
    return (
      <Card className="mx-auto w-full max-w-2xl border-[var(--brand-primary-border)]">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl tracking-[-0.02em]">
            Profile ready — <span className="font-mono">{result.student_id}</span>
          </CardTitle>
          <CardDescription>
            Target goal: <span className="font-medium text-[var(--text-primary)]">{result.target_goal}</span>.
            The server computed your initial baseline below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Eligible Courses</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--brand-primary)] tabular-nums">
                {result.eligible_course_count}
              </p>
            </div>
            <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Skill Gaps Detected</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--status-warning)] tabular-nums">
                {result.gaps.length}
              </p>
            </div>
            <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Self-Declared Skills</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {Object.keys(result.proficiencies).length}
              </p>
            </div>
          </div>

          {result.gaps.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium tracking-wide text-[var(--text-muted)] uppercase">
                Priority Skill Gaps (Server Calculated)
              </p>
              <div className="space-y-2">
                {result.gaps.map((gap) => (
                  <div
                    key={gap.skill_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--text-primary)]">
                        {getSkillLabel(gap.skill_id)}
                      </span>
                      {gap.unverified ? (
                        <Badge variant="warning">Unverified</Badge>
                      ) : null}
                    </div>
                    <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                      {gap.current_score} / {gap.target_score} (gap {gap.gap})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <Alert variant="info">
            Self-declared skills carry reliability weight {SELF_DECLARED_WEIGHT}. Verified
            diagnostic assessments and practice grading will be added in Phase 3.
          </Alert>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button onClick={() => router.replace("/dashboard")}>
              Go to dashboard
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button asChild variant="outline">
              <Link href="/courses">Explore course catalog</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      {/* Progress Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Set up your student profile
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Completing setup unlocks your personalized workspace and catalog eligibility.
            </p>
          </div>
          <Badge variant="neutral" className="font-mono">
            Step {step} / 4
          </Badge>
        </div>

        <ol className="grid grid-cols-4 gap-2" aria-label="Onboarding steps">
          {STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <li
                key={s.id}
                className={cn(
                  "rounded-[8px] border px-3 py-2 text-xs transition-colors",
                  current
                    ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                    : done
                      ? "border-[var(--border-strong)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]",
                )}
              >
                <div className="flex items-center gap-1.5 font-medium">
                  <span className="font-mono tabular-nums">
                    {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : `0${s.id}`}
                  </span>
                  <span className="hidden sm:inline">{s.short}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{STEPS[step - 1]?.title}</CardTitle>
          <CardDescription>
            {step === 1 && "Basic identity and current academic standing."}
            {step === 2 && "Target goal, study capacity, and planning preferences."}
            {step === 3 &&
              "Select course codes you have already completed so prerequisites are satisfied."}
            {step === 4 &&
              "Optionally estimate your starting comfort level for seeded skills."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={onSubmit} noValidate className="space-y-6">
            {submitError ? (
              <Alert variant="danger" title="Could not save profile">
                {submitError}
              </Alert>
            ) : null}

            {/* Step 1 */}
            {step === 1 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="onb-student-id">Student ID</Label>
                  <Input
                    id="onb-student-id"
                    placeholder="S2026_01"
                    className="font-mono"
                    aria-invalid={Boolean(form.formState.errors.student_id)}
                    {...form.register("student_id")}
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Must be unique across PathfinderAI (letters, numbers, `-`, `_`).
                  </p>
                  {form.formState.errors.student_id?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.student_id.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-name">Full Name</Label>
                  <Input
                    id="onb-name"
                    placeholder="Ananya Verma"
                    aria-invalid={Boolean(form.formState.errors.name)}
                    {...form.register("name")}
                  />
                  {form.formState.errors.name?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.name.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onb-branch">Branch / Department</Label>
                  <select
                    id="onb-branch"
                    className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                    {...form.register("branch")}
                  >
                    {BRANCH_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  {form.formState.errors.branch?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.branch.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-year">Current Year (1–5)</Label>
                  <Input
                    id="onb-year"
                    type="number"
                    min={1}
                    max={5}
                    className="font-mono tabular-nums"
                    {...form.register("current_year")}
                  />
                  {form.formState.errors.current_year?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.current_year.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onb-sem">Current Semester (1–10)</Label>
                  <Input
                    id="onb-sem"
                    type="number"
                    min={1}
                    max={10}
                    className="font-mono tabular-nums"
                    {...form.register("current_semester")}
                  />
                  {form.formState.errors.current_semester?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.current_semester.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="onb-cgpa">CGPA (0.0–10.0)</Label>
                    {Number.isFinite(cgpaVal) ? (
                      <Badge
                        variant={
                          cgpaVal >= SEEDED_ACADEMIC_RULE_DEFAULTS.minCgpaMinor
                            ? "primary"
                            : "warning"
                        }
                        className="font-mono tabular-nums"
                      >
                        {cgpaVal >= SEEDED_ACADEMIC_RULE_DEFAULTS.minCgpaMinor
                          ? `Meets seeded Minor threshold (>= ${SEEDED_ACADEMIC_RULE_DEFAULTS.minCgpaMinor})`
                          : `Below seeded Minor threshold (${SEEDED_ACADEMIC_RULE_DEFAULTS.minCgpaMinor})`}
                      </Badge>
                    ) : null}
                  </div>
                  <Input
                    id="onb-cgpa"
                    type="number"
                    step="0.01"
                    min={0}
                    max={10}
                    className="font-mono tabular-nums"
                    {...form.register("cgpa")}
                  />
                  {form.formState.errors.cgpa?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.cgpa.message}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Step 2 */}
            {step === 2 ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label>Target Goal</Label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {GOAL_OPTIONS.map((goal) => {
                      const selected = targetGoal === goal.value;
                      return (
                        <button
                          key={goal.value}
                          type="button"
                          onClick={() =>
                            form.setValue("target_goal", goal.value, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                          aria-pressed={selected}
                          className={cn(
                            "rounded-[8px] border p-3.5 text-left transition-colors cursor-pointer",
                            selected
                              ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)]"
                              : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]",
                          )}
                        >
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            {goal.label}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">
                            {goal.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  <div className="pt-1">
                    <Label htmlFor="onb-custom-goal" className="text-xs text-[var(--text-secondary)]">
                      Or enter a custom goal label
                    </Label>
                    <Input
                      id="onb-custom-goal"
                      className="mt-1"
                      placeholder="e.g., SDE, Higher_Studies, ML Engineer"
                      {...form.register("target_goal")}
                    />
                  </div>
                  {form.formState.errors.target_goal?.message ? (
                    <p className="text-xs text-[var(--status-danger)]">
                      {form.formState.errors.target_goal.message}
                    </p>
                  ) : null}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-hours">Weekly Study Hours</Label>
                    <Input
                      id="onb-hours"
                      type="number"
                      min={1}
                      max={168}
                      step="0.5"
                      className="font-mono tabular-nums"
                      {...form.register("weekly_hours_available")}
                    />
                    {form.formState.errors.weekly_hours_available?.message ? (
                      <p className="text-xs text-[var(--status-danger)]">
                        {form.formState.errors.weekly_hours_available.message}
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-electives">Open Electives Left</Label>
                    <Input
                      id="onb-electives"
                      type="number"
                      min={0}
                      max={20}
                      placeholder="Optional"
                      className="font-mono tabular-nums"
                      {...form.register("open_electives_remaining")}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="onb-headroom">Credit Headroom</Label>
                    <Input
                      id="onb-headroom"
                      type="number"
                      min={0}
                      max={40}
                      placeholder="Optional"
                      className="font-mono tabular-nums"
                      {...form.register("credit_headroom_next_sem")}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Preferred Resource Formats</Label>
                  <div className="flex flex-wrap gap-2">
                    {FORMAT_OPTIONS.map((fmt) => {
                      const active = preferredFormats.includes(fmt);
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => toggleFormat(fmt)}
                          aria-pressed={active}
                          className={cn(
                            "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                              : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]",
                          )}
                        >
                          {fmt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="onb-interest-input">Declared Interests</Label>
                  <div className="flex gap-2">
                    <Input
                      id="onb-interest-input"
                      placeholder="e.g., distributed systems, machine learning"
                      value={interestDraft}
                      onChange={(e) => setInterestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addInterest();
                        }
                      }}
                    />
                    <Button variant="secondary" onClick={addInterest}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add
                    </Button>
                  </div>
                  {interests.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {interests.map((tag) => (
                        <Badge key={tag} variant="default" className="gap-1 pr-1.5">
                          {tag}
                          <button
                            type="button"
                            onClick={() =>
                              form.setValue(
                                "declared_interests",
                                interests.filter((t) => t !== tag),
                              )
                            }
                            aria-label={`Remove interest ${tag}`}
                            className="hover:text-[var(--status-danger)] cursor-pointer"
                          >
                            ×
                          </button>
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>

                {availableCourses.length >= 2 ? (
                  <div className="space-y-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                    <Label>Excluded Course Pairs (Optional)</Label>
                    <p className="text-xs text-[var(--text-muted)]">
                      Mark two courses that should not be scheduled in the same semester.
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        aria-label="First excluded course"
                        value={pairA}
                        onChange={(e) => setPairA(e.target.value)}
                        className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-mono text-[var(--text-primary)]"
                      >
                        <option value="">Course A</option>
                        {availableCourses.map((c) => (
                          <option key={c.course_code} value={c.course_code}>
                            {c.course_code}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-[var(--text-muted)]">with</span>
                      <select
                        aria-label="Second excluded course"
                        value={pairB}
                        onChange={(e) => setPairB(e.target.value)}
                        className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-mono text-[var(--text-primary)]"
                      >
                        <option value="">Course B</option>
                        {availableCourses.map((c) => (
                          <option key={c.course_code} value={c.course_code}>
                            {c.course_code}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={addExcludedPair}
                        disabled={!pairA || !pairB || pairA === pairB}
                      >
                        Add pair
                      </Button>
                    </div>
                    {excludedPairs.length > 0 ? (
                      <div className="flex flex-wrap gap-2 pt-2">
                        {excludedPairs.map(([a, b]) => (
                          <Badge key={`${a}-${b}`} variant="warning" className="gap-1.5 font-mono">
                            {a} ≠ {b}
                            <button
                              type="button"
                              onClick={() =>
                                form.setValue(
                                  "excluded_pairs",
                                  excludedPairs.filter((p) => !(p[0] === a && p[1] === b)),
                                )
                              }
                              aria-label={`Remove excluded pair ${a} and ${b}`}
                              className="cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Step 3 */}
            {step === 3 ? (
              <div className="space-y-4">
                <Alert variant="info" title="Course completion does not verify mastery">
                  Completed courses satisfy prerequisites in the catalog, but skill mastery
                  can only be verified through assessments. Onboarding accepts course codes only
                  (grades are not stored during initial setup).
                </Alert>

                <Input
                  placeholder="Search courses by code or title..."
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  aria-label="Search completed courses"
                />

                {coursesQuery.isLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : coursesQuery.isError ? (
                  <Alert variant="warning">
                    Could not load the course catalog right now. You can still finish onboarding
                    with no completed courses and update them later.
                  </Alert>
                ) : (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {filteredCourses.map((course) => {
                      const checked = completedCourses.includes(course.course_code);
                      return (
                        <button
                          key={course.course_code}
                          type="button"
                          onClick={() => toggleCompletedCourse(course.course_code)}
                          aria-pressed={checked}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-[8px] border px-3.5 py-2.5 text-left transition-colors cursor-pointer",
                            checked
                              ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)]"
                              : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]",
                          )}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                                {course.course_code}
                              </span>
                              <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                {course.title}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {course.department} · {course.course_type} · {course.credits} credits
                            </p>
                          </div>
                          <span
                            className={cn(
                              "flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border",
                              checked
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-text)]"
                                : "border-[var(--border-strong)]",
                            )}
                          >
                            {checked ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                          </span>
                        </button>
                      );
                    })}
                    {filteredCourses.length === 0 ? (
                      <p className="py-6 text-center text-sm text-[var(--text-muted)]">
                        No courses match &ldquo;{courseSearch}&rdquo;.
                      </p>
                    ) : null}
                  </div>
                )}

                {completedCourses.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-xs text-[var(--text-muted)]">Selected:</span>
                    {completedCourses.map((code) => (
                      <Badge key={code} variant="primary" className="font-mono">
                        {code}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Step 4 */}
            {step === 4 ? (
              <div className="space-y-4">
                <Alert variant="warning" title="Self-declared evidence (weight 0.3)">
                  <span className="inline-flex items-center gap-1">
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Students cannot self-certify verified scores during onboarding.
                  </span>{" "}
                  All sliders submitted here are stored strictly as{" "}
                  <span className="font-mono">self_declared</span> with reliability weight{" "}
                  <span className="font-mono">{SELF_DECLARED_WEIGHT}</span>. Leave any skill
                  unset to keep it unassessed.
                </Alert>

                <div className="space-y-3">
                  {SEEDED_SKILLS.map((skill) => {
                    const value = skillScores[skill.skill_id] ?? null;
                    const enabled = value !== null;
                    return (
                      <div
                        key={skill.skill_id}
                        className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-[var(--text-primary)]">
                                {skill.name}
                              </span>
                              <Badge variant="default" className="text-[10px]">
                                {skill.category}
                              </Badge>
                              {enabled ? (
                                <Badge variant="warning" className="font-mono text-[10px]">
                                  Self-Declared ({SELF_DECLARED_WEIGHT})
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                              {skill.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {enabled ? (
                              <>
                                <span className="w-12 text-right font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                                  {value}%
                                </span>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setSkillScores((prev) => ({
                                      ...prev,
                                      [skill.skill_id]: null,
                                    }))
                                  }
                                >
                                  Clear
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setSkillScores((prev) => ({
                                    ...prev,
                                    [skill.skill_id]: 50,
                                  }))
                                }
                              >
                                Estimate
                              </Button>
                            )}
                          </div>
                        </div>

                        {enabled ? (
                          <div className="mt-3">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={value}
                              aria-label={`${skill.name} self-declared proficiency`}
                              onChange={(e) =>
                                setSkillScores((prev) => ({
                                  ...prev,
                                  [skill.skill_id]: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-[var(--status-warning)]"
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Footer Actions */}
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4">
              {step > 1 ? (
                <Button variant="outline" onClick={goBack}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
              ) : (
                <span />
              )}

              {step < 4 ? (
                <Button onClick={goNext}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Creating profile...
                    </>
                  ) : (
                    <>
                      Complete setup
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
