import { axes } from "../../domain/progression/conditions";

// Guide generation at the provider. Zod still validates references, dates and rewards.
function object(properties: Record<string, object>) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
const text = { type: "string" };
const optionalText = { type: ["string", "null"] };
const rating = { type: "integer", minimum: 1, maximum: 5 };

export const geminiPlan = object({
  suggestedSize: { type: "string", enum: ["XS","S","M","L","XL"] },
  summary: text,
  coachingNote: text,
  milestones: { type: "array", minItems: 1, items: object({
    tempId: text, title: text, targetDate: optionalText,
  }) },
  tasks: { type: "array", minItems: 1, items: object({
    tempId: text, milestoneTempId: optionalText, title: text, description: text,
    frequencyType: { type: "string", enum: ["daily", "weekly", "once", "deadline"] },
    dueDate: optionalText,
    proposedConditionTags: { type: "array", items: {
      type: "string", enum: axes.filter(axis => axis !== "goalEngagement"),
    } },
    evaluation: object({
      minutes: { type: "integer", minimum: 0 }, difficulty: rating, contribution: rating, reason: text,
    }),
  }) },
});
