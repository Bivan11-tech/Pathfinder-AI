"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lightbulb,
  Loader2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getPracticeInvalidationKeys } from "@/lib/api/invalidations";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import type { PracticeSubmitResponse } from "@/types/api";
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

export function PracticeRunner({ exerciseId }: { exerciseId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const studentId = user?.student_id;

  const [answer, setAnswer] = React.useState("");
  const [showHint, setShowHint] = React.useState(false);
  const [result, setResult] = React.useState<PracticeSubmitResponse | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const exerciseQuery = useQuery({
    queryKey: ["practice", "detail", exerciseId] as const,
    queryFn: () => api.practice.publicDetail(exerciseId),
  });

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!studentId) throw new Error("Missing student profile.");
      return api.students.submitPractice(studentId, exerciseId, answer.trim());
    },
    onSuccess: async (res) => {
      setResult(res);
      if (studentId) {
        await Promise.all(
          getPracticeInvalidationKeys(studentId).map((k) =>
            queryClient.invalidateQueries({ queryKey: k }),
          ),
        );
      }
      toast.success(res.is_correct ? "Correct answer graded!" : "Attempt graded.");
    },
    onError: (error) => {
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError("Could not grade attempt. Your answer is preserved.");
      }
    },
  });

  if (exerciseQuery.isLoading) {
    return <Skeleton className="h-80 w-full" />;
  }

  if (exerciseQuery.isError || !exerciseQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/practice">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to practice queue
          </Link>
        </Button>
        <Alert variant="danger" title="Exercise not found">
          Could not load exercise <span className="font-mono">{exerciseId}</span>.
        </Alert>
      </div>
    );
  }

  const ex = exerciseQuery.data;
  const options = Array.isArray(ex.content?.options)
    ? ex.content.options.map(String)
    : [];
  const prompt = ex.content?.prompt ? String(ex.content.prompt) : ex.description;
  const hint = ex.content?.hint ? String(ex.content.hint) : null;
  const isMcq = ex.question_type.toLowerCase() === "mcq";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) {
      setSubmitError("Enter or select an answer before submitting.");
      return;
    }
    setSubmitError(null);
    submitMutation.mutate();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/practice">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to practice queue
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="font-mono text-[11px]">
              {ex.exercise_id}
            </Badge>
            <Badge variant="primary">{getSkillLabel(ex.skill_id)}</Badge>
            <Badge variant="neutral">{ex.difficulty}</Badge>
            <Badge variant="default" className="uppercase text-[10px]">
              {ex.question_type}
            </Badge>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {ex.estimated_minutes}m · {ex.max_score} pts
            </span>
          </div>
          <CardTitle className="mt-2 text-xl">{ex.title}</CardTitle>
          <CardDescription>{ex.description}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed text-[var(--text-primary)]">
            {prompt}
          </div>

          {hint ? (
            <div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowHint((prev) => !prev)}
              >
                <Lightbulb className="h-3.5 w-3.5 text-[var(--status-warning)]" aria-hidden="true" />
                {showHint ? "Hide hint" : "Show hint"}
              </Button>
              {showHint ? (
                <p className="mt-2 rounded-[8px] border border-[var(--status-warning-border)] bg-[var(--status-warning-soft)] px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
                  Hint: {hint}
                </p>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {submitError ? (
              <Alert variant="danger">
                {submitError}
                {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
              </Alert>
            ) : null}

            {isMcq && options.length > 0 ? (
              <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
                {options.map((opt, idx) => {
                  const selected = answer === opt;
                  return (
                    <button
                      key={`${opt}-${idx}`}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setAnswer(opt);
                        setSubmitError(null);
                      }}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-[8px] border px-4 py-3 text-left text-sm transition-colors cursor-pointer",
                        selected
                          ? "border-[var(--brand-primary-border)] bg-[var(--brand-primary-soft)] text-[var(--text-primary)]"
                          : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs",
                          selected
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
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="practice-answer">Your Objective Answer</Label>
                <Input
                  id="practice-answer"
                  value={answer}
                  maxLength={500}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    setSubmitError(null);
                  }}
                  placeholder="Enter your short exact answer..."
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={submitMutation.isPending || !studentId || cooldownSeconds > 0}
              >
                {submitMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Grading...
                  </>
                ) : cooldownSeconds > 0 ? (
                  `Wait ${cooldownSeconds}s`
                ) : (
                  "Submit answer"
                )}
              </Button>
              {result ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setAnswer("");
                    setResult(null);
                    setSubmitError(null);
                  }}
                >
                  Try again
                </Button>
              ) : null}
            </div>
          </form>

          {result ? (
            <Alert
              variant={result.is_correct ? "success" : "danger"}
              title={
                result.is_correct
                  ? `Correct — ${result.score} / ${result.max_score} (${Math.round(result.score_percentage)}%)`
                  : `Incorrect — ${result.score} / ${result.max_score} (${Math.round(result.score_percentage)}%)`
              }
            >
              <div className="space-y-1.5">
                <p>{result.feedback}</p>
                <p className="flex flex-wrap items-center gap-2 text-xs opacity-90">
                  {result.is_correct ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="font-mono">Attempt #{result.attempt_number}</span>
                  {result.evidence_recorded ? (
                    <span>
                      · Evidence recorded (weight{" "}
                      <span className="font-mono">{result.evidence_weight}</span>)
                    </span>
                  ) : null}
                </p>
              </div>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
