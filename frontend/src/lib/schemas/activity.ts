import { z } from "zod";

/**
 * Matches backend CreateLearningActivityRequest & UpdateLearningActivityRequest.
 * Bounds verified from backend/app/models/schemas.py.
 */
export const ACTIVITY_TYPES = [
  "resource_opened",
  "learning_started",
  "learning_completed",
] as const;

export const activityFormSchema = z.object({
  resource_id: z.string().trim().min(1, "Select a learning resource."),
  activity_type: z.enum(ACTIVITY_TYPES),
  duration_minutes: z.coerce
    .number()
    .min(0, "Duration must be 0 or greater.")
    .max(600, "Duration cannot exceed 600 minutes per entry."),
  completed: z.boolean().default(false),
  completion_percentage: z.coerce
    .number()
    .min(0, "Completion must be between 0% and 100%.")
    .max(100, "Completion must be between 0% and 100%."),
});

export type ActivityFormValues = z.input<typeof activityFormSchema>;
export type ActivityParsedValues = z.output<typeof activityFormSchema>;

export function normalizeActivityPayload(values: ActivityParsedValues): ActivityParsedValues {
  if (values.activity_type === "learning_completed" || values.completed) {
    return {
      ...values,
      activity_type: "learning_completed",
      completed: true,
      completion_percentage: 100,
    };
  }
  return values;
}
