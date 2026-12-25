import { z } from "zod";

/**
 * Matches backend admin schemas (backend/app/models/schemas.py).
 */
export const adminGenerateDiagnosticSchema = z.object({
  skill_id: z.string().trim().min(1, "Select a skill."),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  count: z.coerce.number().int().min(1).max(10),
  topic_hint: z.string().trim().max(300).optional(),
  activate_immediately: z.boolean().default(true),
});

export const adminGeneratePracticeSchema = z.object({
  skill_id: z.string().trim().min(1, "Select a skill."),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  question_type: z.enum(["mcq", "objective"]),
  count: z.coerce.number().int().min(1).max(10),
  topic_hint: z.string().trim().max(300).optional(),
  activate_immediately: z.boolean().default(true),
});

export const adminStudentUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  branch: z.string().trim().min(1, "Branch is required.").max(50),
  current_year: z.coerce.number().int().min(1).max(5),
  current_semester: z.coerce.number().int().min(1).max(10),
  cgpa: z.coerce.number().min(0).max(10),
  target_goal: z.string().trim().min(1, "Target goal is required.").max(100),
  weekly_hours_available: z.coerce.number().gt(0).max(168),
  // CRITICAL: Defaults to false (opposite of backend default true) to prevent accidental unwrapped LLM 500s.
  replan: z.boolean().default(false),
});

export type AdminGenerateDiagnosticValues = z.input<typeof adminGenerateDiagnosticSchema>;
export type AdminGeneratePracticeValues = z.input<typeof adminGeneratePracticeSchema>;
export type AdminStudentUpdateValues = z.input<typeof adminStudentUpdateSchema>;
