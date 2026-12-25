import { z } from "zod";
import { normalizeSkillId } from "@/lib/constants/skillMeta";

/**
 * Schema derived from backend/app/models/schemas.py: OnboardStudentRequest
 * Tightened with safe client bounds matching StudentProfileUpdateRequest
 * (e.g., max 168 hrs/wk, non-empty trimmed strings, string-only completed_courses).
 */

export const onboardingStep1Schema = z.object({
  student_id: z
    .string()
    .trim()
    .min(2, "Student ID must be at least 2 characters.")
    .max(50, "Student ID must be at most 50 characters.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Student ID may only contain letters, numbers, hyphens, and underscores.",
    ),
  name: z
    .string()
    .trim()
    .min(1, "Full name is required.")
    .max(100, "Name must be at most 100 characters."),
  branch: z
    .string()
    .trim()
    .min(1, "Branch / department is required.")
    .max(50, "Branch must be at most 50 characters."),
  current_year: z.coerce
    .number()
    .int("Year must be a whole number.")
    .min(1, "Year must be between 1 and 5.")
    .max(5, "Year must be between 1 and 5."),
  current_semester: z.coerce
    .number()
    .int("Semester must be a whole number.")
    .min(1, "Semester must be between 1 and 10.")
    .max(10, "Semester must be between 1 and 10."),
  cgpa: z.coerce
    .number()
    .min(0, "CGPA must be between 0.0 and 10.0.")
    .max(10, "CGPA must be between 0.0 and 10.0."),
});

export const onboardingStep2Schema = z.object({
  target_goal: z
    .string()
    .trim()
    .min(1, "Select or enter a target goal.")
    .max(100, "Target goal must be at most 100 characters."),
  declared_interests: z.array(z.string().trim().min(1).max(60)).default([]),
  weekly_hours_available: z.coerce
    .number()
    .gt(0, "Weekly study hours must be greater than 0.")
    .max(168, "Weekly study hours cannot exceed 168."),
  open_electives_remaining: z
    .union([z.coerce.number().int().min(0).max(20), z.literal("")])
    .optional(),
  credit_headroom_next_sem: z
    .union([z.coerce.number().min(0).max(40), z.literal("")])
    .optional(),
  preferred_formats: z.array(z.string().trim().min(1)).default([]),
  excluded_pairs: z.array(z.tuple([z.string().min(1), z.string().min(1)])).default([]),
});

export const onboardingStep3Schema = z.object({
  // Backend OnboardStudentRequest expects list[str] ONLY (no {code, grade} objects).
  completed_courses: z.array(z.string().trim().min(1)).default([]),
});

export const initialSkillEntrySchema = z.object({
  skill_id: z.string().trim().min(1).transform(normalizeSkillId),
  proficiency_score: z.coerce.number().min(0).max(100),
  // Students cannot self-certify verified evidence; backend forces self_declared (0.3).
  source_type: z.literal("self_declared").default("self_declared"),
});

export const onboardingStep4Schema = z.object({
  initial_skills: z.array(initialSkillEntrySchema).default([]),
});

export const onboardingSchema = onboardingStep1Schema
  .merge(onboardingStep2Schema)
  .merge(onboardingStep3Schema)
  .merge(onboardingStep4Schema);

export type OnboardingFormValues = z.input<typeof onboardingSchema>;
export type OnboardingParsedValues = z.output<typeof onboardingSchema>;
