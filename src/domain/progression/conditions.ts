import type { Conditions } from "../../types/avatar-contract";

export type ConditionAxis = Exclude<keyof Conditions, "overall">;

export const conditionLabels = {
  hygiene: "清潔感",
  grooming: "身だしなみ",
  vitality: "活力",
  roomCleanliness: "部屋の綺麗さ",
  goalEngagement: "目標への取り組み",
} satisfies Record<ConditionAxis, string>;

export const axes = Object.keys(conditionLabels) as ConditionAxis[];

export type ConditionState = {
  day: string;
  conditions: Conditions;
  activeAxes: ConditionAxis[];
  goalConditions: Record<string, number>;
};

/** Preview a day from its opening balance. The persisted score is calculated by PostgreSQL. */
export function conditionScore(opening: number, done: number, missesInRow: number,
  recentDone: number, recentMissed: number, adjust: boolean) {
  const counts = [opening, done, missesInRow, recentDone, recentMissed];
  if (opening > 100 || !counts.every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error("INVALID_CONDITION_INPUT");
  }
  const base = [0,3,5,8,12][Math.min(4, missesInRow)];
  const total = recentDone + recentMissed;
  const extra = adjust && total ? Math.round(base * recentMissed / (2 * total)) : 0;
  return Math.min(100, Math.max(0, opening + Math.min(20, done * 10) - Math.min(20, base + extra)));
}

export function defaultTags(habit: boolean): ConditionAxis[] {
  return habit ? [] : ["goalEngagement"];
}

export function conditionBand(score: number) {
  if (score >= 80) return { id: "good", label: "良好" };
  if (score >= 60) return { id: "normal", label: "ふつう" };
  if (score >= 30) return { id: "low", label: "低下中" };
  return { id: "needs_recovery", label: "回復のタイミング" };
}
