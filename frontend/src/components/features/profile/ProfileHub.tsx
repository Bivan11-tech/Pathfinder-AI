"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LogOut, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getProfileInvalidationKeys } from "@/lib/api/invalidations";
import { queryKeys } from "@/lib/api/queryKeys";
import { BRANCH_OPTIONS, GOAL_OPTIONS } from "@/lib/constants/skillMeta";
import {
  FEEDBACK_TYPES,
  feedbackSchema,
  profileUpdateSchema,
  type FeedbackFormValues,
  type ProfileUpdateFormValues,
} from "@/lib/schemas/profile";
import { formatShortDate } from "@/lib/utils/format";
import type { StudentProfileUpdateResponse } from "@/types/api";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const FB_PAGE_SIZE = 10;

function PlanImpactTag() {
  return (
    <Badge variant="ai" className="px-1.5 py-0 text-[10px]">
      Plan impact
    </Badge>
  );
}

export function ProfileHub() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const studentId = user?.student_id;

  const rawTab = searchParams.get("tab");
  const activeTab: "profile" | "feedback" | "account" =
    rawTab === "feedback" || rawTab === "account" ? rawTab : "profile";

  const [interestDraft, setInterestDraft] = React.useState("");
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [saveResult, setSaveResult] = React.useState<StudentProfileUpdateResponse | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);
  const [fbFilterType, setFbFilterType] = React.useState("");
  const [fbOffset, setFbOffset] = React.useState(0);
  const [fbError, setFbError] = React.useState<string | null>(null);
  const [logoutAllOpen, setLogoutAllOpen] = React.useState(false);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `/profile?${qs}` : "/profile", { scroll: false });
  };

  const profileQuery = useQuery({
    queryKey: queryKeys.profile(studentId ?? ""),
    queryFn: () => api.students.profile(studentId!),
    enabled: Boolean(studentId),
  });

  const profileForm = useForm<ProfileUpdateFormValues>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      name: "",
      branch: "",
      current_year: 1,
      current_semester: 1,
      cgpa: 7,
      target_goal: "SDE",
      weekly_hours_available: 10,
      declared_interests: [],
      replan: false,
    },
  });

  React.useEffect(() => {
    if (profileQuery.data) {
      const p = profileQuery.data;
      profileForm.reset({
        name: p.name,
        branch: p.branch,
        current_year: p.current_year,
        current_semester: p.current_semester,
        cgpa: p.cgpa,
        target_goal: p.target_goal,
        weekly_hours_available: p.weekly_hours_available,
        declared_interests: p.declared_interests ?? [],
        replan: false,
      });
    }
  }, [profileQuery.data, profileForm]);

  const interests = profileForm.watch("declared_interests") ?? [];

  const updateProfileMutation = useMutation({
    mutationFn: async (values: ProfileUpdateFormValues) => {
      const parsed = profileUpdateSchema.parse(values);
      return api.students.updateProfile(studentId!, {
        name: parsed.name,
        branch: parsed.branch,
        current_year: parsed.current_year,
        current_semester: parsed.current_semester,
        cgpa: parsed.cgpa,
        target_goal: parsed.target_goal,
        weekly_hours_available: parsed.weekly_hours_available,
        declared_interests: parsed.declared_interests,
        replan: parsed.replan,
      });
    },
    onSuccess: async (res) => {
      setSaveResult(res);
      setProfileError(null);
      if (studentId) {
        await Promise.all(
          getProfileInvalidationKeys(
            studentId,
            res.replan_status === "replanned",
          ).map((k) => queryClient.invalidateQueries({ queryKey: k })),
        );
      }
      toast.success("Profile saved.");
    },
    onError: (error) => {
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setProfileError(error.message);
      } else {
        setProfileError("Could not update profile.");
      }
    },
  });

  // Feedback
  const fbFilters = {
    feedback_type: fbFilterType || undefined,
    limit: FB_PAGE_SIZE,
    offset: fbOffset,
  };
  const feedbackQuery = useQuery({
    queryKey: queryKeys.feedback(studentId ?? "", fbFilters),
    queryFn: () => api.students.feedbackList(studentId!, fbFilters),
    enabled: Boolean(studentId) && activeTab === "feedback",
  });

  const fbForm = useForm<FeedbackFormValues>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: {
      feedback_type: "learning_resource",
      reference_id: "",
      rating: 5,
      comment: "",
    },
  });
  const fbRating = Number(fbForm.watch("rating") ?? 5);

  const submitFeedbackMutation = useMutation({
    mutationFn: async (values: FeedbackFormValues) => {
      const parsed = feedbackSchema.parse(values);
      return api.students.submitFeedback(studentId!, {
        feedback_type: parsed.feedback_type,
        reference_id: parsed.reference_id,
        rating: parsed.rating,
        comment: parsed.comment || null,
      });
    },
    onSuccess: async () => {
      setFbError(null);
      fbForm.reset({
        feedback_type: fbForm.getValues("feedback_type"),
        reference_id: "",
        rating: 5,
        comment: "",
      });
      await queryClient.invalidateQueries({
        queryKey: ["student", studentId ?? "", "feedback"],
      });
      toast.success("Feedback submitted.");
    },
    onError: (error) => {
      setFbError(isApiError(error) ? error.message : "Failed to submit feedback.");
    },
  });

  const handleLogout = async (allDevices: boolean) => {
    setLogoutAllOpen(false);
    await logout({ allDevices });
    router.replace("/login");
  };

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to edit your profile.</Alert>;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">
          Profile, Feedback & Account
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage your academic constraints, submitted ratings, theme, and session security.
        </p>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="inline-flex flex-wrap rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"
      >
        {(
          [
            { id: "profile", label: "Academic Profile" },
            { id: "feedback", label: "My Feedback" },
            { id: "account", label: "Account & Security" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => updateParams({ tab: tab.id === "profile" ? null : tab.id })}
            className={cn(
              "rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              activeTab === tab.id
                ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Academic Profile */}
      {activeTab === "profile" ? (
        profileQuery.isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : profileQuery.isError ? (
          <Alert variant="danger">Could not load your student profile.</Alert>
        ) : (
          <Card className="max-w-3xl">
            <CardHeader>
              <CardTitle>Academic Profile</CardTitle>
              <CardDescription>
                Fields marked <span className="font-medium text-[var(--brand-ai)]">Plan impact</span>{" "}
                trigger roadmap regeneration only when you opt into replan below.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={profileForm.handleSubmit((v) => {
                  if (cooldownSeconds > 0) return;
                  setProfileError(null);
                  updateProfileMutation.mutate(v);
                })}
                noValidate
                className="space-y-5"
              >
                {profileError ? (
                  <Alert variant="danger">
                    {profileError}
                    {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
                  </Alert>
                ) : null}

                {saveResult ? (
                  <Alert
                    variant={
                      saveResult.replan_status === "skipped_llm_unavailable"
                        ? "warning"
                        : "success"
                    }
                    title={`Saved — replan_status: ${saveResult.replan_status}`}
                  >
                    {saveResult.replan_status === "replanned" && saveResult.replanned_version ? (
                      <span>
                        Updated fields: {saveResult.updated_fields.join(", ")}.{" "}
                        <Link
                          href={`/plan?version=${saveResult.replanned_version}`}
                          className="font-medium underline"
                        >
                          View roadmap v{saveResult.replanned_version}
                        </Link>
                      </span>
                    ) : saveResult.replan_status === "skipped_no_plan_impact" ? (
                      "Profile saved. No plan-impacting fields changed, so replanning was skipped."
                    ) : saveResult.replan_status === "skipped_llm_unavailable" ? (
                      "Profile saved, but replanning was skipped because the LLM provider is unavailable."
                    ) : (
                      `Updated fields: ${saveResult.updated_fields.join(", ") || "none"}.`
                    )}
                  </Alert>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="prof-name">Full Name</Label>
                    <Input id="prof-name" {...profileForm.register("name")} />
                    {profileForm.formState.errors.name?.message ? (
                      <p className="text-xs text-[var(--status-danger)]">
                        {profileForm.formState.errors.name.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-branch">Branch</Label>
                      <PlanImpactTag />
                    </div>
                    <select
                      id="prof-branch"
                      className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                      {...profileForm.register("branch")}
                    >
                      {BRANCH_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      {profileQuery.data?.branch &&
                      !BRANCH_OPTIONS.includes(
                        profileQuery.data.branch as (typeof BRANCH_OPTIONS)[number],
                      ) ? (
                        <option value={profileQuery.data.branch}>
                          {profileQuery.data.branch}
                        </option>
                      ) : null}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-year">Year (1–5)</Label>
                      <PlanImpactTag />
                    </div>
                    <Input
                      id="prof-year"
                      type="number"
                      min={1}
                      max={5}
                      className="font-mono tabular-nums"
                      {...profileForm.register("current_year")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-sem">Semester (1–10)</Label>
                      <PlanImpactTag />
                    </div>
                    <Input
                      id="prof-sem"
                      type="number"
                      min={1}
                      max={10}
                      className="font-mono tabular-nums"
                      {...profileForm.register("current_semester")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-cgpa">CGPA (0–10)</Label>
                      <PlanImpactTag />
                    </div>
                    <Input
                      id="prof-cgpa"
                      type="number"
                      step="0.01"
                      min={0}
                      max={10}
                      className="font-mono tabular-nums"
                      {...profileForm.register("cgpa")}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-hours">Weekly Hours (1–168)</Label>
                      <PlanImpactTag />
                    </div>
                    <Input
                      id="prof-hours"
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={168}
                      className="font-mono tabular-nums"
                      {...profileForm.register("weekly_hours_available")}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="prof-goal">Target Goal</Label>
                      <PlanImpactTag />
                    </div>
                    <Input
                      id="prof-goal"
                      list="goal-suggestions"
                      {...profileForm.register("target_goal")}
                    />
                    <datalist id="goal-suggestions">
                      {GOAL_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {/* Interests */}
                <div className="space-y-2">
                  <Label htmlFor="prof-interest">Declared Interests</Label>
                  <div className="flex gap-2">
                    <Input
                      id="prof-interest"
                      value={interestDraft}
                      onChange={(e) => setInterestDraft(e.target.value)}
                      placeholder="Add an interest..."
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const trimmed = interestDraft.trim();
                          if (trimmed && !interests.includes(trimmed)) {
                            profileForm.setValue("declared_interests", [...interests, trimmed]);
                          }
                          setInterestDraft("");
                        }
                      }}
                    />
                    <Button
                      variant="secondary"
                      onClick={() => {
                        const trimmed = interestDraft.trim();
                        if (trimmed && !interests.includes(trimmed)) {
                          profileForm.setValue("declared_interests", [...interests, trimmed]);
                        }
                        setInterestDraft("");
                      }}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {interests.map((tag) => (
                      <Badge key={tag} variant="default" className="gap-1">
                        {tag}
                        <button
                          type="button"
                          onClick={() =>
                            profileForm.setValue(
                              "declared_interests",
                              interests.filter((t) => t !== tag),
                            )
                          }
                          aria-label={`Remove ${tag}`}
                          className="cursor-pointer hover:text-[var(--status-danger)]"
                        >
                          ×
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Replan Opt-in */}
                <label className="flex items-start gap-2.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                    {...profileForm.register("replan")}
                  />
                  <span className="text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">
                      Regenerate roadmap if plan-impacting fields change
                    </strong>{" "}
                    (defaults to off; server reports exact{" "}
                    <span className="font-mono">replan_status</span>).
                  </span>
                </label>

                <Button
                  type="submit"
                  disabled={updateProfileMutation.isPending || cooldownSeconds > 0}
                >
                  {updateProfileMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Saving...
                    </>
                  ) : cooldownSeconds > 0 ? (
                    `Wait ${cooldownSeconds}s`
                  ) : (
                    "Save profile"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        )
      ) : null}

      {/* Tab 2: My Feedback */}
      {activeTab === "feedback" ? (
        <div className="space-y-6">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>Submit Feedback</CardTitle>
              <CardDescription>
                Rate a roadmap recommendation, resource, AI buddy session, or practice exercise.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={fbForm.handleSubmit((v) => submitFeedbackMutation.mutate(v))}
                noValidate
                className="space-y-4"
              >
                {fbError ? <Alert variant="danger">{fbError}</Alert> : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pf-fb-type">Feedback Type</Label>
                    <select
                      id="pf-fb-type"
                      className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                      {...fbForm.register("feedback_type")}
                    >
                      {FEEDBACK_TYPES.map((ft) => (
                        <option key={ft.value} value={ft.value}>
                          {ft.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pf-fb-ref">Reference ID</Label>
                    <Input
                      id="pf-fb-ref"
                      placeholder="e.g., RES01, plan_v1, sess_..."
                      className="font-mono"
                      {...fbForm.register("reference_id")}
                    />
                    {fbForm.formState.errors.reference_id?.message ? (
                      <p className="text-xs text-[var(--status-danger)]">
                        {fbForm.formState.errors.reference_id.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Rating (1–5)</Label>
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Feedback rating">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={fbRating === star}
                        aria-label={`${star} star${star > 1 ? "s" : ""}`}
                        onClick={() => fbForm.setValue("rating", star)}
                        className="rounded-[6px] p-1 hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                      >
                        <Star
                          className={cn(
                            "h-6 w-6",
                            star <= fbRating
                              ? "fill-[var(--status-warning)] text-[var(--status-warning)]"
                              : "text-[var(--text-muted)]",
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pf-fb-comment">Comment (Optional)</Label>
                  <textarea
                    id="pf-fb-comment"
                    rows={3}
                    maxLength={1000}
                    className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    {...fbForm.register("comment")}
                  />
                </div>

                <Button type="submit" disabled={submitFeedbackMutation.isPending}>
                  {submitFeedbackMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Submitting...
                    </>
                  ) : (
                    "Submit feedback"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Submitted Feedback History</CardTitle>
              <select
                aria-label="Filter feedback by type"
                value={fbFilterType}
                onChange={(e) => {
                  setFbFilterType(e.target.value);
                  setFbOffset(0);
                }}
                className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">All types</option>
                {FEEDBACK_TYPES.map((ft) => (
                  <option key={ft.value} value={ft.value}>
                    {ft.label}
                  </option>
                ))}
              </select>
            </CardHeader>
            <CardContent>
              {feedbackQuery.isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : feedbackQuery.isError ? (
                <Alert variant="danger">Could not load feedback history.</Alert>
              ) : feedbackQuery.data?.items.length ? (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    {feedbackQuery.data.items.map((fb) => (
                      <div
                        key={fb.feedback_id}
                        className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="default" className="font-mono text-[10px]">
                              {fb.feedback_type}
                            </Badge>
                            <span className="font-mono text-[var(--text-primary)]">
                              {fb.reference_id}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--status-warning)] tabular-nums">
                              {fb.rating} / 5
                            </span>
                            <span className="text-[var(--text-muted)]">
                              {formatShortDate(fb.created_at)}
                            </span>
                          </div>
                        </div>
                        {fb.comment ? (
                          <p className="mt-2 text-[var(--text-secondary)]">{fb.comment}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  <PaginationControls
                    total={feedbackQuery.data.total}
                    limit={FB_PAGE_SIZE}
                    offset={fbOffset}
                    onChange={setFbOffset}
                  />
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">
                  No feedback submitted yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tab 3: Account & Security */}
      {activeTab === "account" ? (
        <div className="grid gap-6 max-w-3xl">
          <Card>
            <CardHeader>
              <CardTitle>Account Information</CardTitle>
              <CardDescription>Verified from <span className="font-mono">GET /api/auth/me</span></CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">User ID</span>
                <span className="font-mono text-xs">{user?.user_id}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Email</span>
                <span>{user?.email}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Role</span>
                <Badge variant="primary">{user?.role}</Badge>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Linked Student ID</span>
                <span className="font-mono text-xs">{user?.student_id ?? "—"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Created</span>
                <span className="text-xs text-[var(--text-muted)]">
                  {formatShortDate(user?.created_at)}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Switch between Obsidian Dark, Light Companion, or System.</CardDescription>
            </CardHeader>
            <CardContent>
              <ThemeToggle />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Session & Sign Out</CardTitle>
              <CardDescription>
                Access tokens live in memory; rotating refresh tokens live in tab-scoped{" "}
                <span className="font-mono">sessionStorage</span> (Option A).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => handleLogout(false)}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out this device
              </Button>
              <Button variant="destructive" onClick={() => setLogoutAllOpen(true)}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out all devices
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={logoutAllOpen}
        onOpenChange={setLogoutAllOpen}
        title="Sign out of all devices?"
        description="This revokes all active refresh tokens for your account on the server."
        confirmLabel="Sign out all devices"
        variant="destructive"
        onConfirm={() => handleLogout(true)}
      />
    </div>
  );
}
