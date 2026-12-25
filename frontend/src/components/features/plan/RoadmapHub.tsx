"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitCompare,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getPlanInvalidationKeys } from "@/lib/api/invalidations";
import { queryKeys } from "@/lib/api/queryKeys";
import { SEEDED_ACADEMIC_RULE_DEFAULTS } from "@/lib/constants/skillMeta";
import { formatShortDate } from "@/lib/utils/format";
import { PlanStatusBadge } from "@/components/features/plan/PlanBadges";
import { PlanCompareView } from "@/components/features/plan/PlanCompareView";
import { PlanItemCard } from "@/components/features/plan/PlanItemCard";
import { SignalAdaptationModal } from "@/components/features/plan/SignalAdaptationModal";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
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

export function RoadmapHub() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const studentId = user?.student_id;

  const rawTab = searchParams.get("tab");
  const activeTab: "roadmap" | "history" | "compare" =
    rawTab === "history" || rawTab === "compare" ? rawTab : "roadmap";

  const versionParam = Number.parseInt(searchParams.get("version") ?? "", 10);
  const compareAParam = Number.parseInt(searchParams.get("a") ?? "", 10);
  const compareBParam = Number.parseInt(searchParams.get("b") ?? "", 10);

  const [signalOpen, setSignalOpen] = React.useState(false);
  const [generateOpen, setGenerateOpen] = React.useState(false);
  const [generateReason, setGenerateReason] = React.useState("Manual plan regeneration");
  const [generateError, setGenerateError] = React.useState<string | null>(null);
  const [acceptTarget, setAcceptTarget] = React.useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = React.useState<number | null>(null);
  const [rejectReason, setRejectReason] = React.useState("");
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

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
    router.replace(qs ? `/plan?${qs}` : "/plan", { scroll: false });
  };

  // Safe read FIRST: never call GET /plan blindly when history is empty (avoids unwrapped LLM 500).
  const historyQuery = useQuery({
    queryKey: queryKeys.planHistory(studentId ?? ""),
    queryFn: () => api.students.planHistory(studentId!),
    enabled: Boolean(studentId),
  });

  const versions = historyQuery.data?.versions ?? [];
  const activeVersion = versions.find((v) => v.is_active)?.version ?? null;
  const selectedVersion =
    Number.isFinite(versionParam) && versions.some((v) => v.version === versionParam)
      ? versionParam
      : activeVersion ?? versions[0]?.version ?? null;

  const planQuery = useQuery({
    queryKey: queryKeys.plan(studentId ?? "", selectedVersion),
    queryFn: () => api.students.plan(studentId!, selectedVersion ?? undefined),
    enabled: Boolean(studentId) && selectedVersion !== null,
  });

  const invalidateAll = async () => {
    if (!studentId) return;
    await Promise.all(
      getPlanInvalidationKeys(studentId).map((k) =>
        queryClient.invalidateQueries({ queryKey: k }),
      ),
    );
  };

  const generateMutation = useMutation({
    mutationFn: () => {
      if (!studentId) throw new Error("Missing student profile.");
      return api.students.generatePlan(studentId, generateReason);
    },
    onSuccess: async (res) => {
      await invalidateAll();
      setGenerateOpen(false);
      setGenerateError(null);
      updateParams({ tab: null, version: String(res.version) });
      toast.success(
        res.status === "active"
          ? `Baseline roadmap v${res.version} created and activated.`
          : `Proposed roadmap v${res.version} created for your review.`,
      );
    },
    onError: (error) => {
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setGenerateError(error.message);
      } else {
        setGenerateError(
          "Plan generation failed. Verify the LLM provider is configured and try again.",
        );
      }
    },
  });

  const acceptMutation = useMutation({
    mutationFn: (version: number) => api.students.acceptPlan(studentId!, version),
    onSuccess: async (res) => {
      await invalidateAll();
      setAcceptTarget(null);
      updateParams({ tab: null, version: String(res.plan.version) });
      toast.success(`Plan v${res.plan.version} is now active.`);
    },
    onError: (error) => {
      setAcceptTarget(null);
      toast.error(isApiError(error) ? error.message : "Failed to accept plan.");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ version, reason }: { version: number; reason: string }) =>
      api.students.rejectPlan(studentId!, version, reason),
    onSuccess: async (res) => {
      await invalidateAll();
      setRejectTarget(null);
      setRejectReason("");
      toast.success(`Plan v${res.plan.version} marked rejected.`);
    },
    onError: (error) => {
      setRejectTarget(null);
      toast.error(isApiError(error) ? error.message : "Failed to reject plan.");
    },
  });

  if (!studentId) {
    return <Alert variant="warning">Complete onboarding to manage your roadmap.</Alert>;
  }

  if (historyQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (historyQuery.isError) {
    return (
      <Alert variant="danger" title="Could not load roadmap history">
        <Button size="sm" variant="outline" onClick={() => historyQuery.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  // Empty state (no plans yet — never auto-triggers GET /plan!)
  if (versions.length === 0) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">My Learning Roadmap</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            No roadmap versions exist yet for your profile.
          </p>
        </div>

        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4.5 w-4.5 text-[var(--brand-primary)]" aria-hidden="true" />
              Generate your baseline roadmap
            </CardTitle>
            <CardDescription>
              Calls <span className="font-mono">POST /plan/generate</span> explicitly. If no LLM
              key is configured or the provider is unreachable, generation will report an error
              cleanly without modifying your profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {generateError ? (
              <Alert variant="danger">
                {generateError}
                {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="init-plan-reason">Generation reason</Label>
              <Input
                id="init-plan-reason"
                value={generateReason}
                maxLength={200}
                onChange={(e) => setGenerateReason(e.target.value)}
              />
            </div>
            <Button
              onClick={() => {
                setGenerateError(null);
                generateMutation.mutate();
              }}
              disabled={generateMutation.isPending || cooldownSeconds > 0}
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Generating roadmap...
                </>
              ) : cooldownSeconds > 0 ? (
                `Wait ${cooldownSeconds}s`
              ) : (
                "Generate baseline roadmap"
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentPlan = planQuery.data;
  const payload = currentPlan?.plan_payload;
  const validation = payload?.validation;
  const semesters = payload?.semesters ?? [];
  const tradeoffs = payload?.mismatches_and_tradeoffs ?? [];

  const defaultCompareA =
    Number.isFinite(compareAParam) && versions.some((v) => v.version === compareAParam)
      ? compareAParam
      : activeVersion ?? versions[versions.length - 1]?.version ?? null;
  const defaultCompareB =
    Number.isFinite(compareBParam) && versions.some((v) => v.version === compareBParam)
      ? compareBParam
      : versions.find((v) => v.version !== defaultCompareA)?.version ?? null;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[28px] font-semibold tracking-[-0.02em]">
              My Learning Roadmap
            </h1>
            {currentPlan ? <PlanStatusBadge status={currentPlan.status} /> : null}
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Versioned academic plan with explicit review before activating adaptations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select roadmap version"
            value={selectedVersion ?? ""}
            onChange={(e) => updateParams({ version: e.target.value, tab: null })}
            className="h-9 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)]"
          >
            {versions.map((v) => (
              <option key={v.version} value={v.version}>
                v{v.version} · {v.status}
              </option>
            ))}
          </select>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSignalOpen(true)}
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            Submit signal
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setGenerateError(null);
              setGenerateReason("Manual plan regeneration");
              setGenerateOpen(true);
            }}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Regenerate
          </Button>
        </div>
      </div>

      {/* Proposed Decision Banner */}
      {currentPlan && currentPlan.status === "proposed" ? (
        <Alert
          variant="warning"
          title={`Reviewing proposed plan v${currentPlan.version} (your active plan is unchanged)`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {currentPlan.adaptation_metadata?.summary || currentPlan.created_reason}
            </span>
            <div className="flex flex-wrap gap-2">
              {activeVersion !== null && activeVersion !== currentPlan.version ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateParams({
                      tab: "compare",
                      a: String(activeVersion),
                      b: String(currentPlan.version),
                    })
                  }
                >
                  <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                  Compare with v{activeVersion}
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setAcceptTarget(currentPlan.version)}>
                Accept v{currentPlan.version}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setRejectTarget(currentPlan.version)}
              >
                Reject
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      {/* Rejected Banner */}
      {currentPlan && currentPlan.status === "rejected" ? (
        <Alert variant="danger" title={`Plan v${currentPlan.version} was rejected`}>
          {currentPlan.adaptation_metadata?.rejection_reason
            ? `Reason: ${currentPlan.adaptation_metadata.rejection_reason}`
            : "This version cannot be activated."}
        </Alert>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Roadmap views"
        className="inline-flex rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"
      >
        {(
          [
            { id: "roadmap", label: "Roadmap View" },
            { id: "history", label: `Version History (${versions.length})` },
            { id: "compare", label: "Compare Versions" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => updateParams({ tab: tab.id === "roadmap" ? null : tab.id })}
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

      {/* Tab 1: Roadmap View */}
      {activeTab === "roadmap" ? (
        planQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : planQuery.isError || !currentPlan ? (
          <Alert variant="danger">
            Could not load roadmap version v{selectedVersion}.
            <Button
              size="sm"
              variant="outline"
              className="ml-3"
              onClick={() => planQuery.refetch()}
            >
              Retry
            </Button>
          </Alert>
        ) : (
          <div className="space-y-6">
            {/* Goal Summary & Validation */}
            <div className="grid gap-4 lg:grid-cols-12">
              <Card className="lg:col-span-8">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="font-mono text-sm">
                      Version v{currentPlan.version}
                      {currentPlan.parent_version
                        ? ` (from v${currentPlan.parent_version})`
                        : ""}
                    </CardTitle>
                    <PlanStatusBadge status={currentPlan.status} />
                  </div>
                  <CardDescription>{currentPlan.created_reason}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm leading-relaxed">
                  {payload?.goal_summary ? (
                    <div>
                      <p className="text-xs font-medium text-[var(--text-muted)] uppercase">
                        Goal Summary
                      </p>
                      <p className="mt-1 text-[var(--text-primary)]">{payload.goal_summary}</p>
                    </div>
                  ) : null}
                  {payload?.readiness_notes ? (
                    <div>
                      <p className="text-xs font-medium text-[var(--text-muted)] uppercase">
                        Readiness Notes
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {payload.readiness_notes}
                      </p>
                    </div>
                  ) : null}
                  {currentPlan.adaptation_metadata?.reasoning ? (
                    <div className="rounded-[8px] border border-[var(--brand-ai-border)] bg-[var(--brand-ai-soft)] p-3 text-xs">
                      <p className="font-semibold text-[var(--brand-ai)]">Adaptation Reasoning</p>
                      <p className="mt-1 text-[var(--text-secondary)]">
                        {currentPlan.adaptation_metadata.reasoning}
                      </p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              <Card className="lg:col-span-4">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck
                      className={
                        validation?.is_valid
                          ? "h-4 w-4 text-[var(--brand-primary)]"
                          : "h-4 w-4 text-[var(--status-warning)]"
                      }
                      aria-hidden="true"
                    />
                    Rule Validation
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {validation ? (
                    <>
                      <Badge variant={validation.is_valid ? "primary" : "danger"}>
                        {validation.is_valid
                          ? "All deterministic rules passed"
                          : `${validation.errors.length} violation(s) flagged`}
                      </Badge>
                      {validation.errors.length > 0 ? (
                        <ul className="space-y-1.5 text-[var(--status-danger)]">
                          {validation.errors.map((err, i) => (
                            <li key={i} className="rounded-[6px] bg-[var(--status-danger-soft)] p-2">
                              <span className="font-mono font-medium">{err.code}</span>:{" "}
                              {err.message}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {validation.warnings.length > 0 ? (
                        <ul className="space-y-1.5 text-[var(--status-warning)]">
                          {validation.warnings.map((w, i) => (
                            <li key={i} className="rounded-[6px] bg-[var(--status-warning-soft)] p-2">
                              <span className="font-mono font-medium">{w.code}</span>:{" "}
                              {w.message}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-[var(--text-muted)]">No validation object returned.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Mismatches & Tradeoffs */}
            {tradeoffs.length > 0 ? (
              <Alert variant="warning" title="Mismatches & Trade-offs">
                <ul className="list-disc space-y-1 pl-4">
                  {tradeoffs.map((t, idx) => (
                    <li key={idx}>{t}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            {/* Semesters */}
            {semesters.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  This plan version contains no semester items.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-5">
                {semesters.map((sem) => {
                  const totalCredits = sem.items.reduce(
                    (sum, it) => sum + Number(it.credits ?? 0),
                    0,
                  );
                  const totalHours = sem.items.reduce(
                    (sum, it) => sum + Number(it.hours_per_week ?? 0),
                    0,
                  );
                  const exceedsCredits =
                    totalCredits > SEEDED_ACADEMIC_RULE_DEFAULTS.maxCreditsPerSem;

                  return (
                    <Card key={sem.semester_label}>
                      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                        <div>
                          <CardTitle className="text-base">{sem.semester_label}</CardTitle>
                          <CardDescription>
                            {sem.items.length} planned item(s)
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Badge
                            variant={exceedsCredits ? "danger" : "default"}
                            className="font-mono tabular-nums"
                          >
                            {totalCredits} / {SEEDED_ACADEMIC_RULE_DEFAULTS.maxCreditsPerSem} cr
                            (default cap)
                          </Badge>
                          <Badge variant="default" className="font-mono tabular-nums">
                            {totalHours.toFixed(1)} hrs/wk
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {sem.items.map((item, idx) => (
                          <PlanItemCard
                            key={`${item.code_or_id}-${idx}`}
                            item={item}
                          />
                        ))}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : null}

      {/* Tab 2: Version History */}
      {activeTab === "history" ? (
        <Card>
          <CardHeader>
            <CardTitle>Version History</CardTitle>
            <CardDescription>
              Every generated, adapted, superseded, and rejected plan version.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {versions.map((v) => (
              <div
                key={v.version}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                      v{v.version}
                    </span>
                    <PlanStatusBadge status={v.status} />
                    {v.parent_version ? (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        parent v{v.parent_version}
                      </span>
                    ) : null}
                    {v.adaptation_metadata?.trigger?.signal_type ? (
                      <Badge variant="ai" className="text-[10px]">
                        {v.adaptation_metadata.trigger.signal_type}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{v.created_reason}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Created {formatShortDate(v.created_at)}
                    {v.accepted_at ? ` · Accepted ${formatShortDate(v.accepted_at)}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => updateParams({ tab: null, version: String(v.version) })}
                  >
                    View
                  </Button>
                  {activeVersion !== null && activeVersion !== v.version ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateParams({
                          tab: "compare",
                          a: String(activeVersion),
                          b: String(v.version),
                        })
                      }
                    >
                      Compare to active
                    </Button>
                  ) : null}
                  {!v.is_active && v.status !== "rejected" ? (
                    <>
                      <Button size="sm" onClick={() => setAcceptTarget(v.version)}>
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setRejectTarget(v.version)}
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Tab 3: Compare Versions */}
      {activeTab === "compare" ? (
        <PlanCompareView
          studentId={studentId}
          versions={versions}
          versionA={defaultCompareA}
          versionB={defaultCompareB}
          onSelectVersions={(a, b) =>
            updateParams({ tab: "compare", a: String(a), b: String(b) })
          }
        />
      ) : null}

      {/* Generate Plan Modal */}
      <Dialog.Root open={generateOpen} onOpenChange={setGenerateOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-lg font-semibold">
                  Generate New Roadmap Version
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs text-[var(--text-secondary)]">
                  Creates a new <span className="font-mono">proposed</span> version without
                  replacing your currently active plan.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close modal"
                  className="rounded-[6px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-4 space-y-4">
              {generateError ? (
                <Alert variant="danger">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{generateError}</span>
                  </div>
                </Alert>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="gen-reason">Reason (query parameter)</Label>
                <Input
                  id="gen-reason"
                  value={generateReason}
                  maxLength={200}
                  onChange={(e) => setGenerateReason(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setGenerateOpen(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setGenerateError(null);
                    generateMutation.mutate();
                  }}
                  disabled={generateMutation.isPending || cooldownSeconds > 0}
                >
                  {generateMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Generate
                    </>
                  )}
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Accept Confirmation */}
      <ConfirmDialog
        open={acceptTarget !== null}
        onOpenChange={(open) => !open && setAcceptTarget(null)}
        title={`Activate plan v${acceptTarget ?? ""}?`}
        description="Accepting promotes this version to Active and marks the previous active plan as Superseded."
        confirmLabel={`Accept v${acceptTarget ?? ""}`}
        loading={acceptMutation.isPending}
        onConfirm={() => {
          if (acceptTarget !== null) acceptMutation.mutate(acceptTarget);
        }}
      />

      {/* Reject Confirmation */}
      <ConfirmDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setRejectReason("");
          }
        }}
        title={`Reject plan v${rejectTarget ?? ""}?`}
        description="Rejected versions cannot be activated later. Your active roadmap stays unchanged."
        confirmLabel="Reject plan"
        variant="destructive"
        loading={rejectMutation.isPending}
        onConfirm={() => {
          if (rejectTarget !== null) {
            rejectMutation.mutate({ version: rejectTarget, reason: rejectReason });
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="reject-reason">Optional rejection reason</Label>
          <textarea
            id="reject-reason"
            rows={2}
            maxLength={500}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Why are you rejecting this version?"
            className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </ConfirmDialog>

      {/* Signal Modal */}
      <SignalAdaptationModal
        open={signalOpen}
        onOpenChange={setSignalOpen}
        studentId={studentId}
        onAdapted={(newVer) => {
          updateParams({ tab: null, version: String(newVer) });
        }}
      />
    </div>
  );
}
