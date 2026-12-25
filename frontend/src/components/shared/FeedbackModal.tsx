"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Star, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import {
  FEEDBACK_TYPES,
  feedbackSchema,
  type FeedbackFormValues,
} from "@/lib/schemas/profile";
import type { FeedbackType } from "@/types/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils/cn";

export function FeedbackModal({
  open,
  onOpenChange,
  studentId,
  defaultType,
  defaultReferenceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  defaultType: FeedbackType;
  defaultReferenceId: string;
}) {
  const queryClient = useQueryClient();
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const form = useForm<FeedbackFormValues>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: {
      feedback_type: defaultType,
      reference_id: defaultReferenceId,
      rating: 5,
      comment: "",
    },
  });

  React.useEffect(() => {
    if (open) {
      setSubmitError(null);
      form.reset({
        feedback_type: defaultType,
        reference_id: defaultReferenceId,
        rating: 5,
        comment: "",
      });
    }
  }, [open, defaultType, defaultReferenceId, form]);

  const rating = Number(form.watch("rating") ?? 0);

  const mutation = useMutation({
    mutationFn: async (values: FeedbackFormValues) => {
      const parsed = feedbackSchema.parse(values);
      return api.students.submitFeedback(studentId, {
        feedback_type: parsed.feedback_type,
        reference_id: parsed.reference_id,
        rating: parsed.rating,
        comment: parsed.comment || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["student", studentId, "feedback"],
      });
      toast.success("Feedback submitted.");
      onOpenChange(false);
    },
    onError: (error) => {
      setSubmitError(
        isApiError(error) ? error.message : "Failed to submit feedback.",
      );
    },
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold">Submit Feedback</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-[var(--text-secondary)]">
                Rate quality (1–5) and optionally add a comment.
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

          <form
            onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
            className="mt-4 space-y-4"
          >
            {submitError ? <Alert variant="danger">{submitError}</Alert> : null}

            <div className="space-y-1.5">
              <Label htmlFor="fb-type">Category</Label>
              <select
                id="fb-type"
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                {...form.register("feedback_type")}
              >
                {FEEDBACK_TYPES.map((ft) => (
                  <option key={ft.value} value={ft.value}>
                    {ft.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fb-ref">Reference ID</Label>
              <Input id="fb-ref" className="font-mono" {...form.register("reference_id")} />
              {form.formState.errors.reference_id?.message ? (
                <p className="text-xs text-[var(--status-danger)]">
                  {form.formState.errors.reference_id.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label>Rating (1–5)</Label>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star > 1 ? "s" : ""}`}
                    onClick={() => form.setValue("rating", star)}
                    className="rounded-[6px] p-1 hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  >
                    <Star
                      className={cn(
                        "h-6 w-6",
                        star <= rating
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
              <Label htmlFor="fb-comment">Comment (Optional)</Label>
              <textarea
                id="fb-comment"
                rows={3}
                maxLength={1000}
                placeholder="What was helpful or could be improved?"
                className="flex w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                {...form.register("comment")}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Sending...
                  </>
                ) : (
                  "Submit feedback"
                )}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
