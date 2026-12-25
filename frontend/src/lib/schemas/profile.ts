import { z } from "zod";

/**
 * Matches backend StudentProfileUpdateRequest, CreateFeedbackRequest, and ChatRequest
 * (backend/app/models/schemas.py).
 */

export const PLAN_IMPACTING_FIELDS = [
  "branch",
  "current_year",
  "current_semester",
  "cgpa",
  "completed_courses",
  "target_goal",
  "weekly_hours_available",
  "constraints",
  "preferences",
] as const;

export const profileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(100, "Name must be at most 100 characters."),
  branch: z
    .string()
    .trim()
    .min(1, "Branch is required.")
    .max(50, "Branch must be at most 50 characters."),
  current_year: z.coerce.number().int().min(1, "Year 1–5.").max(5, "Year 1–5."),
  current_semester: z.coerce
    .number()
    .int()
    .min(1, "Semester 1–10.")
    .max(10, "Semester 1–10."),
  cgpa: z.coerce.number().min(0, "CGPA 0.0–10.0.").max(10, "CGPA 0.0–10.0."),
  target_goal: z
    .string()
    .trim()
    .min(1, "Target goal is required.")
    .max(100, "Target goal must be at most 100 characters."),
  weekly_hours_available: z.coerce
    .number()
    .gt(0, "Must be greater than 0.")
    .max(168, "Cannot exceed 168 hrs/week."),
  declared_interests: z.array(z.string().trim().min(1).max(60)).default([]),
  replan: z.boolean().default(false),
});

export type ProfileUpdateFormValues = z.input<typeof profileUpdateSchema>;

export const FEEDBACK_TYPES = [
  { value: "roadmap_recommendation", label: "Roadmap Recommendation" },
  { value: "learning_resource", label: "Learning Resource" },
  { value: "ai_buddy", label: "AI Learning Buddy" },
  { value: "practice_question", label: "Practice Question" },
] as const;

export const feedbackSchema = z.object({
  feedback_type: z.enum([
    "roadmap_recommendation",
    "learning_resource",
    "ai_buddy",
    "practice_question",
  ]),
  reference_id: z
    .string()
    .trim()
    .min(1, "Reference ID is required.")
    .max(100, "Reference ID must be at most 100 characters."),
  rating: z.coerce
    .number()
    .int("Select a rating from 1 to 5.")
    .min(1, "Select a rating from 1 to 5.")
    .max(5, "Select a rating from 1 to 5."),
  comment: z.string().trim().max(1000, "Comment must be at most 1000 characters.").optional(),
});

export type FeedbackFormValues = z.input<typeof feedbackSchema>;

export const chatMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Enter a message.")
    .max(4000, "Message must be at most 4000 characters."),
});
