import { z } from "zod";
import { axes, type ConditionAxis } from "../../domain/progression/conditions";

const text = z.string().trim().min(1);
const date = z.string().date().nullable();
const source = z.enum(["gemini", "openai", "local-fallback"]);
const id = text.refine(value => !(value in Object.prototype));
const unique = (values: string[]) => new Set(values).size === values.length;

export const goalCategorySchema = z.enum([
  "study", "fitness", "diet", "certification", "finance", "habit", "other",
]);

export const questionsRequestSchema = z.object({
  externalProvider: z.enum(["gemini", "openai"]).optional(),
  title: text.max(150),
  category: goalCategorySchema.default("other"),
  deadline: date.optional(),
  description: z.string().max(1000).optional().default(""),
}).strict();

export const planRequestSchema = questionsRequestSchema.extend({
  answers: z.record(id, z.string()),
  questionLabels: z.record(id, text).optional(),
  criterion: z.string().max(300).optional(),
});

export const aiFollowUpQuestionSchema = z.object({
  id, question: text, placeholder: z.string(),
  inputType: z.enum(["text", "select"]).default("text"),
  options: z.array(text).optional(),
}).strict().refine(q => q.inputType !== "select" ||
  (q.options && q.options.length >= 2 && unique(q.options)), "選択肢を確認してください");

export const questionsResponseSchema = z.object({
  questions: z.array(aiFollowUpQuestionSchema).min(2).max(5),
  source,
}).strict().refine(data => unique(data.questions.map(q => q.id)), "質問IDが重複しています");

export const aiMilestoneDraftSchema = z.object({
  tempId: id, title: text, targetDate: date.default(null),
}).strict();

const evaluation = z.object({
  minutes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  difficulty: z.number().int().min(1).max(5),
  contribution: z.number().int().min(1).max(5),
  reason: z.string().max(200).optional(),
}).strict();

const tags = z.array(z.custom<ConditionAxis>(tag => axes.includes(tag as ConditionAxis))).refine(unique);
const task = z.object({
  tempId: id, milestoneTempId: id.nullable().default(null),
  title: text, description: z.string().default(""),
  frequencyType: z.enum(["daily", "weekly", "once", "deadline"]),
  dueDate: date.default(null),
  proposedConditionTags: tags.refine(values => !values.includes("goalEngagement")).optional(),
  evaluation,
}).strict();

function checkPlan(plan: { milestones: { tempId: string }[];
  tasks: { tempId: string; milestoneTempId: string | null; frequencyType: string; dueDate: string | null }[] },
  ctx: z.RefinementCtx) {
  const ids = new Set(plan.milestones.map(m => m.tempId));
  if (ids.size !== plan.milestones.length || !unique(plan.tasks.map(t => t.tempId))) {
    ctx.addIssue({ code: "custom", message: "計画内のIDが重複しています。" });
  }
  for (const t of plan.tasks) {
    if (t.milestoneTempId !== null && !ids.has(t.milestoneTempId)) {
      ctx.addIssue({ code: "custom", message: "タスクの中間目標を選び直してください。" });
    }
    if (t.frequencyType === "deadline" && !t.dueDate) {
      ctx.addIssue({ code: "custom", message: "期限付きタスクに期限を入力してください。" });
    }
  }
}

export const aiTaskDraftSchema = task.extend({
  evaluation: evaluation.extend({ reason: text.max(200) }),
});
export const aiProposedPlanSchema = z.object({
  suggestedSize: z.enum(["XS","S","M","L","XL"]).optional(),
  summary: text, coachingNote: text,
  milestones: z.array(aiMilestoneDraftSchema).min(1),
  tasks: z.array(aiTaskDraftSchema).min(1),
  source,
}).strict().superRefine(checkPlan);

// Only the editor may attach the original evaluation or remove all milestones.
export const editedPlanSchema = z.object({
  milestones: z.array(aiMilestoneDraftSchema),
  tasks: z.array(task.extend({ conditionTags: tags.optional(), proposedEvaluation: evaluation.optional() })).min(1),
}).strict().superRefine(checkPlan);
