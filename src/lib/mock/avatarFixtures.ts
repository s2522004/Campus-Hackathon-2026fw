import type { AvatarGrowthData, AvatarConfigV1, AvatarEvent, AssetManifest, CompletionResponse } from "../../types/avatar-contract";

// Independent scenes for a renderer. Sample amounts are not reward rules.
export const demoAvatar = {
  schemaVersion: 1, avatarId: "demo-avatar", baseModelId: "demo-model",
  appearance: {}, evolutionsBySlot: {}, equipmentBySlot: {},
  partner: { speciesId: "demo-cat", name: "ミケ", personalityId: "demo-calm", equipmentBySlot: {} },
  room: { themeId: "demo-room", furniture: [] },
} as const satisfies AvatarConfigV1;
export const emptyManifest = { schemaVersion: 1, assets: [] } as const satisfies AssetManifest;

const neutral = { overall: 100, hygiene: 100, grooming: 100, vitality: 100,
  roomCleanliness: 100, goalEngagement: 100 };
export const initialGrowth: AvatarGrowthData = {
  contractVersion: 1, userId: "demo-user", stateVersion: 0,
  totalExp: 0, level: 1, currentLevelExp: 0, nextLevelExp: 200, remainingToNext: 200,
  coins: 100, coinDebt: 0, completedTaskCount: 0, completedGoalCount: 0,
  currentStreak: 0, conditions: neutral, goalConditions: {},
  unlockedEvolutionIds: [], equippedEvolutionIds: [], unlockedItemIds: [], equippedItemIds: [],
};
const occurredAt = "2026-12-17T21:15:00+09:00";
type EventInput = Omit<AvatarEvent, "eventId" | "stateVersion" | "occurredAt">;
function scene(version: number, patch: Partial<AvatarGrowthData>, ...events: EventInput[]) {
  return {
    growth: { ...initialGrowth, ...patch, stateVersion: version },
    events: events.map((event, i) => ({
      ...event, stateVersion: version, eventId: `demo-${version}-${i}`, occurredAt,
    })),
  };
}
const task = { type: "TASK_COMPLETED", taskId: "demo-task", occurrenceId: "demo-slot",
  gainedExp: 30, gainedCoins: 3 } as const;
const earned = { totalExp: 30, currentLevelExp: 30, remainingToNext: 170,
  coins: 103, completedTaskCount: 1, currentStreak: 1 };
const restored = { type: "STATE_RESTORED", occurrenceId: "demo-slot" } as const;
const changed = { type: "CONDITION_CHANGED" } as const;
const levelUp = { totalExp: 200, level: 2, nextLevelExp: 250, remainingToNext: 250 };

export const scenes = {
  initial: scene(0, {}),
  task: scene(1, earned, { ...task, animationId: "celebrate" }),
  brush: scene(2, earned, { ...task, animationId: "brush_teeth", targetObject: "washbasin" }),
  undo: scene(3, {}, restored),
  level: scene(4, levelUp, { type: "LEVEL_UP", animationId: "celebrate" }),
  goal: scene(5, { ...levelUp, completedGoalCount: 1,
    unlockedEvolutionIds: ["demo-pose"], equippedEvolutionIds: ["demo-pose"] },
    { type: "GOAL_COMPLETED", goalId: "demo-goal", animationId: "goal_evolution" }),
  low: scene(6, { conditions: { ...neutral, roomCleanliness: 25, overall: 85 } }, changed),
  recovery: scene(7, { ...earned, conditions: { ...neutral, roomCleanliness: 35, overall: 87 } },
    { ...task, animationId: "clean_room" }, changed),
  streak: scene(8, { currentStreak: 100, completedTaskCount: 100, totalExp: 1100,
    level: 5, nextLevelExp: 400, remainingToNext: 400 },
    { type: "STREAK_ACHIEVED", animationId: "streak_100", streak: { scope: "user", count: 100, unit: "day" } }),
  debt: scene(9, { coins: 0, coinDebt: 5 }, restored),
  max: scene(10, { level: 100, totalExp: 95000, nextLevelExp: null, remainingToNext: null }),
  missingClip: scene(11, earned, { ...task, animationId: "study", targetObject: "desk" }),
};

export const completionFixtures = {
  complete: { ...scenes.brush, occurrence: { id: "demo-slot", status: "completed", completedAt: occurredAt } },
  undo: { ...scenes.undo, occurrence: { id: "demo-slot", status: "pending", completedAt: null } },
} satisfies Record<string, CompletionResponse>;
