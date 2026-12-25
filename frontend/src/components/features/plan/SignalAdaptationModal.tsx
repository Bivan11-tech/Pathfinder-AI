"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { getSignalInvalidationKeys } from "@/lib/api/invalidations";
import { GOAL_OPTIONS, SEEDED_SKILLS } from "@/lib/constants/skillMeta";
import {
  SIGNAL_TYPES,
  signalFormSchema,
  signalTypeRecordsEvidence,
  type SignalFormValues,
} from "@/lib/schemas/plan";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SignalAdaptationModal({
  open,
  onOpenChange,
  studentId,
  onAdapted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  onAdapted: (newVersion: number, status: string) => void;
}) {
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  const form = useForm<SignalFormValues>({
    resolver: zodResolver(signalFormSchema),
    defaultValues: {
      skill_id: "dsa",
      signal_type: "quiz_score",
      score: 65,
      new_target_goal: "",
      notes: "",
      auto_accept: false,
    },
  });

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const signalType = form.watch("signal_type");
  const recordsEvidence = signalTypeRecordsEvidence(signalType);

  const mutation = useMutation({
    mutationFn: async (values: SignalFormValues) => {
      const parsed = signalFormSchema.parse(values);
      return api.students.submitSignal(studentId, {
        skill_id: parsed.skill_id,
        signal_type: parsed.signal_type,
        score: parsed.score,
        new_target_goal: parsed.new_target_goal?.trim() || null,
        notes: parsed.notes?.trim() || "",
        auto_accept: parsed.auto_accept,
      });
    },
    onSuccess: async (res, variables) => {
      const recEv = signalTypeRecordsEvidence(variables.signal_type);
      await Promise.all(
        getSignalInvalidationKeys(studentId, recEv).map((k) =>
          queryClient.invalidateQueries({ queryKey: k }),
        ),
      );
      toast.success(
        `Adaptation v${res.adaptation.version} created (${res.adaptation.status}).`,
      );
      onAdapted(res.adaptation.version, res.adaptation.status);
      onOpenChange(false);
    },
    onError: (error) => {
      if (isApiError(error)) {
        if (error.status === 429) {
          setCooldownSeconds(error.retryAfterSeconds ?? 30);
        }
        setSubmitError(error.message);
      } else {
        setSubmitError("Failed to generate adapted roadmap. Your draft is preserved.");
      }
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    if (cooldownSeconds > 0) return;
    setSubmitError(null);
    mutation.mutate(values);
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-[var(--text-primary)]">
                Submit Adaptation Signal
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-[var(--text-secondary)]">
                Triggers a rule-validated roadmap adaptation via{" "}
                <span className="font-mono">POST /signals</span>. Defaults to{" "}
                <span className="font-mono">proposed</span> so your active plan stays intact.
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

          <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
            {submitError ? (
              <Alert variant="danger">
                {submitError}
                {cooldownSeconds > 0 ? ` Try again in ${cooldownSeconds}s.` : ""}
              </Alert>
            ) : null}

            {!recordsEvidence ? (
              <Alert variant="warning" title="Non-mastery signal">
                <span className="font-mono">{signalType}</span> does{" "}
                <strong>not</strong> create skill mastery evidence on the backend. It only
                provides adaptation context.
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sig-skill">Skill</Label>
                <select
                  id="sig-skill"
                  className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  {...form.register("skill_id")}
                >
                  {SEEDED_SKILLS.map((s) => (
                    <option key={s.skill_id} value={s.skill_id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sig-type">Signal Type</Label>
                <select
                  id="sig-type"
                  className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                  {...form.register("signal_type")}
                >
                  {SIGNAL_TYPES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label} {st.recordsEvidence ? "(evidence)" : "(no evidence)"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="sig-score">Score / Signal Value (0–100)</Label>
                <span className="font-mono text-xs text-[var(--brand-primary)] tabular-nums">
                  {form.watch("score")}
                </span>
              </div>
              <Input
                id="sig-score"
                type="number"
                min={0}
                max={100}
                step="1"
                className="font-mono tabular-nums"
                {...form.register("score")}
              />
              {form.formState.errors.score?.message ? (
                <p className="text-xs text-[var(--status-danger)]">
                  {form.formState.errors.score.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sig-goal">Change Target Goal (Optional)</Label>
              <select
                id="sig-goal"
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                {...form.register("new_target_goal")}
              >
                <option value="">Keep current goal</option>
                {GOAL_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sig-notes">Notes (Optional)</Label>
              <textarea
                id="sig-notes"
                rows={3}
                maxLength={500}
                placeholder="Context for why you are adapting your roadmap..."
                className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                {...form.register("notes")}
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--brand-primary)]"
                {...form.register("auto_accept")}
              />
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Auto-accept new version</strong>{" "}
                (unchecked by default — creates a <span className="font-mono">proposed</span>{" "}
                version so you can compare diffs before activating).
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={mutation.isPending || cooldownSeconds > 0}
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Adapting plan...
                  </>
                ) : cooldownSeconds > 0 ? (
                  `Wait ${cooldownSeconds}s`
                ) : (
                  "Submit signal"
                )}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
