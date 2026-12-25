import { z } from "zod";
import { normalizeSkillId } from "@/lib/constants/skillMeta";

/**
 * Matches backend SignalRequest & PlanRejectRequest (backend/app/models/schemas.py).
 */
export const SIGNAL_TYPES = [
  { value: "quiz_score", label: "Quiz Score", recordsEvidence: true },
  { value: "assessment_score", label: "Assessment Score", recordsEvidence: true },
  { value: "project_checkpoint", label: "Project Checkpoint", recordsEvidence: true },
  { value: "resource_completion", label: "Resource Completion", recordsEvidence: false },
  { value: "time_spent", label: "Time Spent", recordsEvidence: false },
  { value: "repeated_errors", label: "Repeated Errors", recordsEvidence: false },
] as const;

export const NON_MASTERY_SIGNAL_TYPES = new Set<string>([
  "resource_completion",
  "time_spent",
  "repeated_errors",
]);

export function signalTypeRecordsEvidence(signalType: string): boolean {
  return !NON_MASTERY_SIGNAL_TYPES.has(signalType);
}

export const signalFormSchema = z.object({
  skill_id: z.string().trim().min(1, "Select a skill.").transform(normalizeSkillId),
  signal_type: z.enum([
    "quiz_score",
    "assessment_score",
    "project_checkpoint",
    "resource_completion",
    "time_spent",
    "repeated_errors",
  ]),
  score: z.coerce
    .number()
    .min(0, "Score must be between 0 and 100.")
    .max(100, "Score must be between 0 and 100."),
  new_target_goal: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  auto_accept: z.boolean().default(false),
});

export type SignalFormValues = z.input<typeof signalFormSchema>;
export type SignalParsedValues = z.output<typeof signalFormSchema>;

export const planRejectSchema = z.object({
  reason: z.string().trim().max(500, "Reason must be at most 500 characters.").optional(),
});

export const planGenerateSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Provide a short reason for generating this roadmap.")
    .max(200, "Reason must be at most 200 characters."),
});
