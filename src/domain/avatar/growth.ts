import type { AppDataSnapshot } from "../types";
import { growthLevel } from "../progression/rules";
import { growthSchema } from "../../types/avatar-contract";

const initialConditions = { overall: 100, hygiene: 100, grooming: 100, vitality: 100,
  roomCleanliness: 100, goalEngagement: 100 };

export function avatarGrowth(userId: string, revision: number, snapshot: AppDataSnapshot | null,
  initialBalance: number) {
  if ((revision === 0 ? snapshot !== null : snapshot?.profile.id !== userId) || revision < 0) {
    throw new Error("INVALID_ACCOUNT");
  }
  // Only UPDATE runs the database triggers. Ignore client-supplied summaries on INSERT.
  const streak = revision > 1 ? snapshot?.streakState : undefined;
  const condition = revision > 1 ? snapshot?.conditionState : undefined;
  if (revision > 1 && (!streak || !condition)) throw new Error("GROWTH_PENDING");
  const balance = streak ? streak.netCoin : initialBalance;
  if (!Number.isSafeInteger(balance)) throw new Error("INVALID_BALANCE");
  return growthSchema.parse({
    contractVersion: 1, userId, stateVersion: revision,
    ...growthLevel(snapshot ? snapshot.profile.totalExp : 0),
    coins: Math.max(0, balance), coinDebt: Math.max(0, -balance),
    completedTaskCount: snapshot ? snapshot.taskLogs.length : 0,
    completedGoalCount: snapshot ? snapshot.goals.filter(g => !g.deletedAt &&
      (g.status === "completed" || (g.status === "archived" && g.archivedFrom === "completed"))).length : 0,
    currentStreak: streak?.records.find(r => r.scope === "user" && r.unit === "day")?.current ?? 0,
    conditions: condition ? condition.conditions : initialConditions,
    goalConditions: condition ? condition.goalConditions : {},
    unlockedEvolutionIds: [], equippedEvolutionIds: [], unlockedItemIds: snapshot?.shopState?.owned ?? [],
    equippedItemIds: snapshot?.shopState?.slots ? Object.values(snapshot.shopState.slots)
      : snapshot?.shopState?.equipped ? [snapshot.shopState.equipped] : [],
  });
}
