import type { AppDataSnapshot, ExpLog, TaskLog } from "../types";
import { formatLocalDate } from "../tasks/schedule";

export type DailyRecord = {
  date: string;
  done: TaskLog[];
  missed: NonNullable<AppDataSnapshot["missed"]>;
  rewards: ExpLog[];
  exp: number;
  coins: number;
};

export function moveDate(day: string, days: number) {
  const value = new Date(day + "T12:00:00");
  value.setDate(value.getDate() + days);
  return formatLocalDate(value);
}

// Count surviving completions, but include the full signed ledger for rewards.
export function growthRecords(state: AppDataSnapshot, end: string, length: 7 | 30) {
  const days = Array.from({ length }, (_, i): DailyRecord => ({
    date: moveDate(end, i + 1 - length), done: [], missed: [], rewards: [], exp: 0, coins: 0,
  }));
  const byDate = new Map(days.map(d => [d.date, d]));
  const slot = (taskId: string, key: string) => JSON.stringify([taskId, key]);
  const seen = new Set<string>();
  const goalCounts = new Map<string, number>();
  const tasks = new Map(state.tasks.filter(t => t.userId === state.profile.id).map(t => [t.id,t]));
  for (const log of state.taskLogs) {
    const key = slot(log.taskId, log.periodKey);
    if (log.userId !== state.profile.id || seen.has(key)) continue;
    seen.add(key);
    const day = byDate.get(formatLocalDate(new Date(log.completedAt)));
    if (!day) continue;
    day.done.push(log);
    const goal = tasks.get(log.taskId)?.goalId;
    if (goal) goalCounts.set(goal, (goalCounts.get(goal) ?? 0) + 1);
  }
  for (const miss of state.missed ?? []) {
    const key = slot(miss.taskId, miss.key);
    const day = byDate.get(miss.day);
    if (!day || seen.has(key) || tasks.get(miss.taskId)?.exceptions?.some(e =>
      e.day === miss.day && e.key === miss.key)) continue;
    seen.add(key);
    day.missed.push(miss);
  }
  for (const entry of state.expLogs) {
    if (entry.userId !== state.profile.id) continue;
    const day = byDate.get(formatLocalDate(new Date(entry.createdAt)));
    if (!day) continue;
    day.rewards.push(entry);
    day.exp += entry.expDelta;
    day.coins += entry.coinDelta ?? 0;
  }
  const done = days.reduce((n,d) => n + d.done.length, 0);
  const missed = days.reduce((n,d) => n + d.missed.length, 0);
  return {
    days, done, missed, tasks, goalCounts,
    rate: done + missed ? Math.round(100 * done / (done + missed)) : null,
    activeDays: days.filter(d => d.done.length).length,
    exp: days.reduce((n,d) => n + d.exp, 0),
    coins: days.reduce((n,d) => n + d.coins, 0),
    hasCoins: days.some(d => d.rewards.some(r => r.coinDelta !== undefined)),
  };
}
