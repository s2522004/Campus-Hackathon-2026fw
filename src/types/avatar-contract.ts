// P0 review draft. No dependency on React, renderer, Supabase or private catalogs.
import { z } from "zod";
import { animationIds } from "../domain/avatar/animationCatalog";
export type { AnimationId } from "../domain/avatar/animationCatalog";
export type { AssetManifest } from "../domain/avatar/assetContract";

const id = z.string().min(1);
const count = z.number().int().safe().nonnegative();
const score = count.max(100);
const conditions = z.object({
  overall: score, hygiene: score, grooming: score, vitality: score,
  roomCleanliness: score, goalEngagement: score,
}).strict().readonly();
export type Conditions = z.infer<typeof conditions>;

const ids = z.array(id).readonly();
export const growthSchema = z.object({
  contractVersion: z.literal(1), userId: id, stateVersion: count,
  totalExp: count, level: count.min(1).max(100), currentLevelExp: count,
  nextLevelExp: count.positive().nullable(), remainingToNext: count.positive().nullable(),
  coins: count, coinDebt: count, completedTaskCount: count, completedGoalCount: count,
  currentStreak: count, conditions, goalConditions: z.record(z.string(), score).readonly(),
  unlockedEvolutionIds: ids, equippedEvolutionIds: ids,
  unlockedItemIds: ids, equippedItemIds: ids,
}).strict().refine(g => g.level === 100
  ? g.nextLevelExp === null && g.remainingToNext === null && g.currentLevelExp === 0
  : g.nextLevelExp !== null && g.remainingToNext === g.nextLevelExp - g.currentLevelExp,
  "Invalid level progress")
  .refine(g => !g.coins || !g.coinDebt, "Invalid balance")
  .refine(g => g.equippedItemIds.every(x => g.unlockedItemIds.includes(x)) &&
    g.equippedEvolutionIds.every(x => g.unlockedEvolutionIds.includes(x)), "Unknown equipment")
  .readonly();
export type AvatarGrowthData = z.infer<typeof growthSchema>;

export const eventSchema = z.object({
  eventId: id, stateVersion: count,
  type: z.enum(["TASK_COMPLETED", "LEVEL_UP", "GOAL_COMPLETED", "STREAK_ACHIEVED",
    "CONDITION_CHANGED", "ITEM_PURCHASED", "STATE_RESTORED"]),
  occurredAt: z.string().datetime({ offset: true }),
  taskId: id.optional(), occurrenceId: id.optional(), goalId: id.optional(),
  animationId: z.enum(animationIds).optional(), targetObject: id.optional(),
  rewardItemIds: ids.optional(), gainedExp: count.optional(), gainedCoins: count.optional(),
  streak: z.object({
    scope: z.enum(["task", "goal", "user"]), count, unit: z.enum(["day", "week", "period"]),
  }).strict().readonly().optional(),
}).strict().refine(e => e.animationId !== "goal_evolution" || e.type === "GOAL_COMPLETED",
  "Only a final goal can trigger evolution").readonly();
export type AvatarEvent = z.infer<typeof eventSchema>;

export const completionSchema = z.object({
  occurrence: z.object({
    id, status: id, completedAt: z.string().datetime({ offset: true }).nullable(),
  }).strict().readonly(),
  growth: growthSchema, events: z.array(eventSchema).readonly(),
}).strict().refine(r => r.events.every(e => e.stateVersion === r.growth.stateVersion &&
  (!e.occurrenceId || e.occurrenceId === r.occurrence.id)), "Mismatched operation").readonly();
export type CompletionResponse = z.infer<typeof completionSchema>;

type Slots = Readonly<Record<string, string>>;
export interface AvatarConfigV1 {
  readonly schemaVersion: 1;
  readonly avatarId: string;
  readonly baseModelId: string;
  readonly appearance: Readonly<Record<string, string | number | boolean>>;
  readonly evolutionsBySlot: Slots;
  readonly equipmentBySlot: Slots;
  readonly partner: Readonly<{
    speciesId: string; name: string; personalityId: string; equipmentBySlot: Slots;
  }>;
  readonly room: Readonly<{
    themeId: string;
    furniture: readonly Readonly<{
      instanceId: string; itemId: string; position: readonly [number, number, number];
      rotationY: number; scale?: number;
    }>[];
  }>;
}

// One instance per signed-in user. A state version represents one complete response.
// Pass the last synchronized version when mounting to avoid replaying old effects.
export function createAvatarReceiver(userId: string, lastVersion = -1) {
  return (payload: unknown) => {
    const result = completionSchema.parse(payload);
    if (result.growth.userId !== userId) throw new Error("USER_MISMATCH");
    if (result.growth.stateVersion <= lastVersion) return null;
    lastVersion = result.growth.stateVersion;
    const seen = new Set<string>();
    const events = result.events.filter(e => {
      if (seen.has(e.eventId)) return false;
      seen.add(e.eventId);
      return true;
    });
    return { growth: result.growth, events };
  };
}
