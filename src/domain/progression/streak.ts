export type PeriodResult = "done" | "missed" | "pending" | "excluded";
export type Streak = { current: number; best: number };
export type StreakUnit = "day" | "week";

// Input is ordered by period. Replaying after a correction also fixes the personal best.
export function countPeriods(periods: Iterable<PeriodResult>): Streak {
  let current = 0;
  let best = 0;
  for (const result of periods) {
    if (result === "missed") current = 0;
    if (result === "done") best = Math.max(best, ++current);
  }
  return { current, best };
}

/** Missing a slot only breaks a streak after the period has closed. */
export function periodResult(required: number, completed: number, closed: boolean): PeriodResult {
  if (![required, completed].every(n => Number.isSafeInteger(n) && n >= 0) || completed > required) {
    throw new Error("INVALID_PERIOD_COUNTS");
  }
  if (!required) return "excluded";
  if (completed === required) return "done";
  return closed ? "missed" : "pending";
}

export type StreakRecord = Streak & {
  scope: "user" | "task" | "goal";
  id: string;
  unit: StreakUnit;
};
export type StreakState = {
  day: string;
  required: number;
  done: number;
  netCoin: number;
  records: StreakRecord[];
};

export function streakLabel(state: StreakState | undefined, scope: StreakRecord["scope"], id: string) {
  return state?.records.filter(r => r.scope === scope && r.id === id).map(record => {
    const unit = record.unit === "week" ? "週" : "日";
    return "連続 " + record.current + unit + "（最高 " + record.best + unit + "）";
  }).join(" · ");
}
