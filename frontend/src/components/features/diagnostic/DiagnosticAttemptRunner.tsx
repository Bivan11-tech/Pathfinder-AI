"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getDiagnosticInvalidationKeys } from "@/lib/api/invalidations";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import {
  clearActiveDiagnosticDraft,
  loadActiveDiagnosticDraft,
} from "@/lib/utils/diagnosticStorage";
import type { DiagnosticSubmitResponse, StartDiagnosticResponse } from "@/types/api";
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
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

export function DiagnosticAttemptRunner({ attemptId }: { attemptId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const studentId = user?.student_id;

  const [draft, setDraft] = React.useState<StartDiagnosticResponse | null>(null);
  const [draftChecked, setDraftChecked] = React.useState(false);
  const [currentIdx, setCurrentIdx] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [timeSpent, setTimeSpent] = React.useState<Record<string, number>>({});
  const [questionEnteredAt, setQuestionEnteredAt] = React.useState<number>(() => Date.now());
  const [submitResult, setSubmitResult] = React.useState<DiagnosticSubmitResponse | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [confirmIncompleteOpen, setConfirmIncompleteOpen] = React.useState(false);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!studentId) return;
    const saved = loadActiveDiagnosticDraft(studentId, attemptId);
    setDraft(saved);
    setDraftChecked(true);
    setQuestionEnteredAt(Date.now());
  }, [studentId, attemptId]);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  // Fetch server detail (used for submitted review OR when no tab draft exists).
  const detailQuery = useQuery({
    queryKey: ["student", studentId ?? "", "diagnostic-detail", attemptId] as const,
    queryFn: () => api.students.diagnosticDetail(studentId!, attemptId),
    enabled: Boolean(studentId) && draftChecked && !draft && !submitResult,
  });

  const activeQuestion = draft?.questions[currentIdx];

  const flushQuestionTime = React.useCallback(
    (qId: string | undefined) => {
      if (!qId) return;
      const elapsedSec = Math.max(0, Math.round((Date.now() - questionEnteredAt) / 1000));
      setTimeSpent((prev) => ({
        ...prev,
        [qId]: (prev[qId] ?? 0) + elapsedSec,
      }));
      setQuestionEnteredAt(Date.now());
    },
    [questionEnteredAt],
  );

  const selectQuestion = React.useCallback(
    (nextIndex: number) => {
      if (!draft) return;
      if (nextIndex < 0 || nextIndex >= draft.questions.length) return;
      flushQuestionTime(draft.questions[currentIdx]?.question_id);
      setCurrentIdx(nextIndex);
    },
    [draft, currentIdx, flushQuestionTime],
  );

  const selectOption = React.useCallback((questionId: string, option: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setSubmitError(null);
  }, []);

  // Keyboard shortcuts 1-4 to pick options on the active MCQ
  React.useEffect(() => {
    if (!activeQuestion || submitResult) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx >= 0 && activeQuestion.options[idx] !== undefined) {
        selectOption(activeQuestion.question_id, activeQuestion.options[idx]!);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeQuestion, submitResult, selectOption]);

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!studentId || !draft) throw new Error("Missing diagnostic attempt.");
      const qId = draft.questions[currentIdx]?.question_id;
      const finalElapsed = qId
        ? Math.max(0, Math.round((Date.now() - questionEnteredAt) / 1000))
        : 0;

      const payloadAnswers = draft.questions
        .filter((q) => Boolean(answers[q.question_id]))
        .map((q) => ({
          question_id: q.question_id,
          submitted_answer: answers[q.question_id]!,
          time_taken_seconds:
            (timeSpent[q.question_id] ?? 0) + (q.question_id === qId ? finalElapsed : 0),
        }));

      return api.students.submitDiagnostic(studentId, {
        attempt_id: draft.attempt_id,
        answers: payloadAnswers,
      });
    },
    onSuccess: async (res) => {
      if (studentId) {
        clearActiveDiagnosticDraft(studentId, attemptId);
        await Promise.all(
          getDiagnosticInvalidationKeys(studentId).map((k) =>
            queryClient.invalidateQueries({ queryKey: k }),
          ),
        );
      }
      setConfirmIncompleteOpen(false);
      setSubmitResult(res);
      toast.success("Diagnostic submitted and graded.");
    },
    onError: (error) => {
      setConfirmIncompleteOpen(false);
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError("Submission failed. Your selected answers are still preserved.");
      }
    },
  });

  const handleRequestSubmit = () => {
    if (!draft) return;
    const answeredCount = draft.questions.filter((q) => Boolean(answers[q.question_id])).length;
    if (answeredCount === 0) {
      setSubmitError("Answer at least one question before submitting.");
      return;
    }
    if (answeredCount < draft.questions.length) {
      setConfirmIncompleteOpen(true);
      return;
    }
    submitMutation.mutate();
  };

  if (!studentId || !draftChecked) {
    return <Skeleton className="h-80 w-full" />;
  }

  // --- Post-submit Immediate Results View ---
  if (submitResult) {
    const skillRows = Object.values(submitResult.skill_summary);
    return (
      <div className="space-y-6">
        <Button asChild variant="ghost" size="sm">
          <Link href="/diagnostic">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to diagnostics
          </Link>
        </Button>

        <Card className="border-[var(--brand-primary-border)]">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-[var(--brand-primary)] uppercase">
                  Graded by server · {submitResult.attempt_id}
                </p>
                <CardTitle className="mt-1 text-3xl font-semibold tracking-[-0.02em] font-mono tabular-nums">
                  {Math.round(submitResult.total_score)}%
                </CardTitle>
                <CardDescription>
                  {submitResult.earned_marks} / {submitResult.total_marks} marks earned
                </CardDescription>
              </div>
              <Badge variant="primary">Verified evidence saved</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {submitResult.plan_status === "skipped_llm_unavailable" ? (
              <Alert variant="warning" title="Roadmap generation skipped (AI unavailable)">
                Your diagnostic scores and skill evidence are safely saved, but automatic
                roadmap generation could not run because the LLM provider is unavailable.
              </Alert>
            ) : submitResult.plan_version !== null ? (
              <Alert variant="info" title={`Roadmap v${submitResult.plan_version} generated`}>
                The backend reported <span className="font-mono">plan_status: {submitResult.plan_status}</span>.
                Note: The first plan activates automatically; subsequent plans may be saved as{" "}
                <span className="font-mono">proposed</span> rather than overwriting your active
                plan.{" "}
                <Link
                  href={`/plan?version=${submitResult.plan_version}`}
                  className="font-medium underline underline-offset-2"
                >
                  Inspect v{submitResult.plan_version}
                </Link>
              </Alert>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {skillRows.map((row) => (
                <div
                  key={row.skill_id}
                  className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {getSkillLabel(row.skill_id)}
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold text-[var(--brand-primary)] tabular-nums">
                    {Math.round(row.score_percentage)}%
                  </p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {row.correct_count}/{row.total_questions} correct ({row.earned_marks}/
                    {row.possible_marks} marks)
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild>
                <Link href="/mastery">
                  Inspect mastery & evidence
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/diagnostic">Take another diagnostic</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Answer Review</CardTitle>
            <CardDescription>Answer keys and explanations revealed after submission.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {submitResult.responses.map((item, idx) => (
              <div
                key={item.question_id}
                className={cn(
                  "rounded-[8px] border p-4 text-sm",
                  item.is_correct
                    ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)]/50"
                    : "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)]/50",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {item.is_correct ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4 text-[var(--status-danger)]" aria-hidden="true" />
                    )}
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      Q{idx + 1} · {item.question_id}
                    </span>
                    <Badge variant="default" className="text-[10px]">
                      {getSkillLabel(item.skill_id)}
                    </Badge>
                  </div>
                  <span className="font-mono text-xs tabular-nums">
                    {item.score} / {item.max_marks} marks
                  </span>
                </div>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Your answer:{" "}
                  <span className="font-medium text-[var(--text-primary)]">
                    {item.submitted_answer}
                  </span>
                  {!item.is_correct ? (
                    <>
                      {" "}· Correct:{" "}
                      <span className="font-medium text-[var(--brand-primary)]">
                        {item.correct_answer}
                      </span>
                    </>
                  ) : null}
                </p>
                {item.explanation ? (
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.explanation}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  // --- Active Quiz Runner (tab draft exists) ---
  if (draft && activeQuestion) {
    const answeredCount = draft.questions.filter((q) => Boolean(answers[q.question_id])).length;
    const unansweredCount = draft.questions.length - answeredCount;
    const selectedAnswer = answers[activeQuestion.question_id] ?? "";

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-mono text-xs text-[var(--text-muted)]">{draft.attempt_id}</p>
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              Question {currentIdx + 1} of {draft.questions.length}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="primary" className="font-mono tabular-nums">
              {answeredCount} / {draft.questions.length} answered
            </Badge>
            <Button asChild variant="ghost" size="sm">
              <Link href="/diagnostic">Exit</Link>
            </Button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
          <div
            className="h-full bg-[var(--brand-primary)] transition-[width]"
            style={{ width: `${(answeredCount / draft.questions.length) * 100}%` }}
          />
        </div>

        {submitError ? (
          <Alert variant="danger">
            {submitError}
            {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
          </Alert>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default" className="font-mono text-[11px]">
                  {activeQuestion.question_id}
                </Badge>
                <Badge variant="primary">{getSkillLabel(activeQuestion.skill_id)}</Badge>
                <Badge variant="neutral">{activeQuestion.difficulty}</Badge>
                <Badge variant="default" className="font-mono tabular-nums">
                  {activeQuestion.marks} marks
                </Badge>
              </div>
              <CardTitle className="mt-2 text-lg leading-relaxed">
                {activeQuestion.question_text}
              </CardTitle>
              <CardDescription>Tip: Press keys 1–4 to choose an option quickly.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {activeQuestion.options.map((opt, idx) => {
                const isSelected = selectedAnswer === opt;
                return (
                  <button
                    key={`${activeQuestion.question_id}-${idx}`}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => selectOption(activeQuestion.question_id, opt)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[8px] border px-4 py-3 text-left text-sm transition-colors cursor-pointer",
                      isSelected
                        ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--text-primary)]"
                        : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs",
                        isSelected
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-text)]"
                          : "border-[var(--border-strong)] text-[var(--text-muted)]",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-5">
                <Button
                  variant="outline"
                  disabled={currentIdx === 0}
                  onClick={() => selectQuestion(currentIdx - 1)}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </Button>

                <div className="flex gap-2">
                  {currentIdx < draft.questions.length - 1 ? (
                    <Button variant="secondary" onClick={() => selectQuestion(currentIdx + 1)}>
                      Next
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button
                    onClick={handleRequestSubmit}
                    disabled={submitMutation.isPending || cooldownSeconds > 0}
                  >
                    {submitMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Grading...
                      </>
                    ) : cooldownSeconds > 0 ? (
                      `Wait ${cooldownSeconds}s`
                    ) : (
                      "Submit assessment"
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 h-fit">
            <CardHeader className="pb-3">
              <CardTitle>Question Navigator</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-5 gap-2">
                {draft.questions.map((q, idx) => {
                  const answered = Boolean(answers[q.question_id]);
                  const isCurrent = idx === currentIdx;
                  return (
                    <button
                      key={q.question_id}
                      type="button"
                      onClick={() => selectQuestion(idx)}
                      aria-label={`Question ${idx + 1}${answered ? " answered" : " unanswered"}`}
                      className={cn(
                        "h-9 rounded-[8px] border font-mono text-xs font-medium transition-colors cursor-pointer",
                        isCurrent
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
                          : answered
                            ? "border-[var(--border-strong)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                            : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-muted)]",
                      )}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        <ConfirmDialog
          open={confirmIncompleteOpen}
          onOpenChange={setConfirmIncompleteOpen}
          title="Submit incomplete assessment?"
          description={`You have ${unansweredCount} unanswered question(s). The backend scores only the ${answeredCount} submitted answer(s). You can return and answer the rest or submit now.`}
          confirmLabel="Submit answered only"
          loading={submitMutation.isPending}
          onConfirm={() => submitMutation.mutate()}
        />
      </div>
    );
  }

  // --- Historical Review or Non-Resumable In-Progress ---
  if (detailQuery.isLoading) {
    return <Skeleton className="h-80 w-full" />;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/diagnostic">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to diagnostics
          </Link>
        </Button>
        <Alert variant="danger" title="Attempt not found">
          Could not load diagnostic attempt <span className="font-mono">{attemptId}</span>.
        </Alert>
      </div>
    );
  }

  const detail = detailQuery.data;

  if (detail.status !== "submitted") {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/diagnostic">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to diagnostics
          </Link>
        </Button>
        <Alert variant="warning" title="This attempt cannot be resumed">
          Attempt <span className="font-mono">{detail.attempt_id}</span> is still marked{" "}
          <span className="font-mono">in_progress</span>, and the backend does not persist
          served questions prior to submission. Start a new diagnostic attempt to continue.
        </Alert>
        <Button asChild>
          <Link href="/diagnostic">Start new diagnostic</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/diagnostic">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to diagnostics
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs text-[var(--text-muted)]">{detail.attempt_id}</p>
              <CardTitle className="mt-1 text-2xl font-mono tabular-nums">
                Score: {detail.total_score !== null ? `${Math.round(detail.total_score)}%` : "—"}
              </CardTitle>
            </div>
            <Badge variant="primary">Submitted review</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {detail.responses.map((item, idx) => (
            <div
              key={item.question_id}
              className={cn(
                "rounded-[8px] border p-4 text-sm",
                item.is_correct
                  ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)]/50"
                  : "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)]/50",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {item.is_correct ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[var(--status-danger)]" aria-hidden="true" />
                  )}
                  <span className="font-mono text-xs text-[var(--text-muted)]">Q{idx + 1}</span>
                  <Badge variant="default" className="text-[10px]">
                    {getSkillLabel(item.skill_id)}
                  </Badge>
                </div>
                <span className="font-mono text-xs tabular-nums">
                  {item.score ?? 0} / {item.max_marks} marks
                  {item.time_taken_seconds !== null ? ` · ${item.time_taken_seconds}s` : ""}
                </span>
              </div>
              <p className="mt-2 font-medium text-[var(--text-primary)]">{item.question_text}</p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                Your answer:{" "}
                <span className="font-medium text-[var(--text-primary)]">
                  {item.submitted_answer}
                </span>
                {!item.is_correct && item.correct_answer ? (
                  <>
                    {" "}· Correct:{" "}
                    <span className="font-medium text-[var(--brand-primary)]">
                      {item.correct_answer}
                    </span>
                  </>
                ) : null}
              </p>
              {item.explanation ? (
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.explanation}
                </p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
