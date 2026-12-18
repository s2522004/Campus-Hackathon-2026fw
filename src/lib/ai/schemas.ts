import { z } from "zod";

export const goalCategorySchema = z.enum([
  "study",
  "fitness",
  "diet",
  "certification",
  "finance",
  "habit",
  "other",
]);

export const questionsRequestSchema = z.object({
  title: z.string().min(1, "目標タイトルを入力してください").max(150),
  category: goalCategorySchema.default("other"),
  deadline: z.string().nullable().optional(),
  description: z.string().max(1000).optional().default(""),
});

export const aiFollowUpQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  placeholder: z.string(),
  inputType: z.enum(["text", "select"]).default("text"),
  options: z.array(z.string()).optional(),
});

export const questionsResponseSchema = z.object({
  questions: z.array(aiFollowUpQuestionSchema).min(2).max(5),
  source: z.enum(["gemini", "openai", "local-fallback"]),
});

export const planRequestSchema = z.object({
  title: z.string().min(1).max(150),
  category: goalCategorySchema.default("other"),
  deadline: z.string().nullable().optional(),
  description: z.string().max(1000).optional().default(""),
  answers: z.record(z.string(), z.string()),
});

export const aiMilestoneDraftSchema = z.object({
  tempId: z.string(),
  title: z.string().min(1),
  targetDate: z.string().nullable().default(null),
});

export const aiTaskDraftSchema = z.object({
  tempId: z.string(),
  milestoneTempId: z.string().nullable().default(null),
  title: z.string().min(1),
  description: z.string().default(""),
  frequencyType: z.enum(["daily", "weekly", "once", "deadline"]),
  dueDate: z.string().nullable().default(null),
  evaluation: z.object({
    minutes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    difficulty: z.number().int().min(1).max(5),
    contribution: z.number().int().min(1).max(5),
    reason: z.string().max(200).optional(),
  }),
});

export const aiProposedPlanSchema = z.object({
  summary: z.string(),
  coachingNote: z.string(),
  milestones: z.array(aiMilestoneDraftSchema).min(1),
  tasks: z.array(aiTaskDraftSchema).min(1),
  source: z.enum(["gemini", "openai", "local-fallback"]),
});
