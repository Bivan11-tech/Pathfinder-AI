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
import { getActivityInvalidationKeys } from "@/lib/api/invalidations";
import {
  ACTIVITY_TYPES,
  activityFormSchema,
  normalizeActivityPayload,
  type ActivityFormValues,
} from "@/lib/schemas/activity";
import { formatActivityTypeLabel } from "@/lib/utils/format";
import type { LearningActivityItem, ResourceItem } from "@/types/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ActivityFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  resources: ResourceItem[];
  initialResourceId?: string;
  editingActivity?: LearningActivityItem | null;
}

export function ActivityFormModal({
  open,
  onOpenChange,
  studentId,
  resources,
  initialResourceId,
  editingActivity,
}: ActivityFormModalProps) {
  const queryClient = useQueryClient();
  const isEditing = Boolean(editingActivity);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const form = useForm<ActivityFormValues>({
    resolver: zodResolver(activityFormSchema),
    defaultValues: {
      resource_id: editingActivity?.resource_id ?? initialResourceId ?? "",
      activity_type:
        (editingActivity?.activity_type as ActivityFormValues["activity_type"]) ??
        "learning_started",
      duration_minutes: editingActivity?.duration_minutes ?? 30,
      completed: editingActivity?.completed ?? false,
      completion_percentage: editingActivity?.completion_percentage ?? 25,
    },
  });

  React.useEffect(() => {
    if (open) {
      setSubmitError(null);
      form.reset({
        resource_id: editingActivity?.resource_id ?? initialResourceId ?? resources[0]?.resource_id ?? "",
        activity_type:
          (editingActivity?.activity_type as ActivityFormValues["activity_type"]) ??
          "learning_started",
        duration_minutes: editingActivity?.duration_minutes ?? 30,
        completed: editingActivity?.completed ?? false,
        completion_percentage: editingActivity?.completion_percentage ?? 25,
      });
    }
  }, [open, editingActivity, initialResourceId, resources, form]);

  const activityType = form.watch("activity_type");
  const completed = form.watch("completed");
  const lockedToComplete = activityType === "learning_completed" || Boolean(completed);

  const mutation = useMutation({
    mutationFn: async (values: ActivityFormValues) => {
      const parsed = activityFormSchema.parse(values);
      const normalized = normalizeActivityPayload(parsed);

      if (editingActivity) {
        return api.students.updateActivity(studentId, editingActivity.activity_id, {
          activity_type: normalized.activity_type,
          duration_minutes: normalized.duration_minutes,
          completed: normalized.completed,
          completion_percentage: normalized.completion_percentage,
        });
      }

      return api.students.createActivity(studentId, {
        resource_id: normalized.resource_id,
        activity_type: normalized.activity_type,
        duration_minutes: normalized.duration_minutes,
        completed: normalized.completed,
        completion_percentage: normalized.completion_percentage,
      });
    },
    onSuccess: async () => {
      // Explicitly invalidate dashboard, progress, and activities — NEVER mastery/evidence.
      const keys = getActivityInvalidationKeys(studentId);
      await Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: key })));
      toast.success(isEditing ? "Activity updated." : "Study activity logged.");
      onOpenChange(false);
    },
    onError: (error) => {
      setSubmitError(
        isApiError(error)
          ? error.message
          : "Could not save activity. Your draft is preserved.",
      );
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmitError(null);
    mutation.mutate(values);
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-overlay)]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-lg font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {isEditing ? "Edit learning activity" : "Log learning activity"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-[var(--text-secondary)]">
                Tracks study effort only. Does not create verified skill mastery evidence.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close modal"
                className="rounded-[6px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
            {submitError ? <Alert variant="danger">{submitError}</Alert> : null}

            <div className="space-y-1.5">
              <Label htmlFor="act-resource">Resource</Label>
              <select
                id="act-resource"
                disabled={isEditing}
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] disabled:opacity-60"
                {...form.register("resource_id")}
              >
                {resources.length === 0 ? (
                  <option value={editingActivity?.resource_id ?? initialResourceId ?? ""}>
                    {editingActivity?.resource_id ?? initialResourceId ?? "No resources"}
                  </option>
                ) : (
                  resources.map((r) => (
                    <option key={r.resource_id} value={r.resource_id}>
                      {r.resource_id} — {r.title}
                    </option>
                  ))
                )}
              </select>
              {form.formState.errors.resource_id?.message ? (
                <p className="text-xs text-[var(--status-danger)]">
                  {form.formState.errors.resource_id.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="act-type">Activity Type</Label>
              <select
                id="act-type"
                className="flex h-10 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)]"
                {...form.register("activity_type", {
                  onChange: (e) => {
                    if (e.target.value === "learning_completed") {
                      form.setValue("completed", true);
                      form.setValue("completion_percentage", 100);
                    }
                  },
                })}
              >
                {ACTIVITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {formatActivityTypeLabel(type)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="act-duration">Duration (minutes)</Label>
                <Input
                  id="act-duration"
                  type="number"
                  min={0}
                  max={600}
                  step="1"
                  className="font-mono tabular-nums"
                  {...form.register("duration_minutes")}
                />
                {form.formState.errors.duration_minutes?.message ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {form.formState.errors.duration_minutes.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="act-pct">Completion (%)</Label>
                <Input
                  id="act-pct"
                  type="number"
                  min={0}
                  max={100}
                  step="5"
                  disabled={lockedToComplete}
                  className="font-mono tabular-nums"
                  {...form.register("completion_percentage")}
                />
                {form.formState.errors.completion_percentage?.message ? (
                  <p className="text-xs text-[var(--status-danger)]">
                    {form.formState.errors.completion_percentage.message}
                  </p>
                ) : null}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(completed)}
                onChange={(e) => {
                  const isChecked = e.target.checked;
                  form.setValue("completed", isChecked);
                  if (isChecked) {
                    form.setValue("activity_type", "learning_completed");
                    form.setValue("completion_percentage", 100);
                  }
                }}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
              <span>Mark resource as completed (sets 100%)</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : isEditing ? (
                  "Save changes"
                ) : (
                  "Log activity"
                )}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
