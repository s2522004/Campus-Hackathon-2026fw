import { z } from "zod";
import type { AppDataSnapshot, Task } from "../types";
import { available } from "./records";
import { formatLocalDate, formatWeekKey, scheduleLabel } from "./schedule";
import { reviewStats } from "./review";

const weekday = z.number().int().min(0).max(6);
const count = z.number().int().safe().nonnegative();
export const frequencyInput = z.object({
  done: count, missed: count.positive(),
  pattern: z.discriminatedUnion("type", [
    z.object({ type: z.literal("weekly"), count: count.min(2).max(24) }).strict(),
    z.object({ type: z.literal("daily"), days: z.array(z.object({
      day: weekday, missed: count,
    }).strict()).min(2).max(7) }).strict(),
  ]),
  externalProvider: z.enum(["gemini", "openai"]).optional(),
}).strict();
export type FrequencyInput = z.infer<typeof frequencyInput>;

export function frequencyOutput(input: FrequencyInput) {
  const pattern = input.pattern;
  return z.object({
    removeDay: pattern.type === "weekly" ? z.null() :
      weekday.refine(day => pattern.days.some(d => d.day === day)),
    reason: z.string().trim().min(1).max(200),
  }).strict();
}

export function localFrequency(input: FrequencyInput) {
  if (input.pattern.type === "weekly") return { removeDay: null,
    reason: "週内で取り組む日は自由なまま、予定を1回減らして余裕を作ります。" };
  const best = input.pattern.days.reduce((a,b) => b.missed > a.missed ? b : a);
  return { removeDay: best.day, reason: best.missed
    ? "未達成の記録が多い曜日を1日外す案です。休む曜日は変更できます。"
    : "予定を週に1日減らす案です。休む曜日を選んでください。" };
}

export function nextMonday(now: Date) {
  const date = new Date(now);
  date.setDate(date.getDate() + 7 - (date.getDay() + 6) % 7);
  return formatLocalDate(date);
}

function daysOf(task: Task) {
  return task.schedule?.weekdays ?? [1,2,3,4,5,6,0];
}

export function frequencyStats(state: AppDataSnapshot, task: Task, now = new Date()): FrequencyInput | null {
  const rule = task.schedule;
  if (!task.goalId || !task.evaluation || !available(state, task) || task.pendingFrequency ||
      rule?.interval || rule?.monthDay || (rule?.end && rule.end < nextMonday(now)) ||
      (rule?.start && rule.start > formatLocalDate(now))) return null;
  const { input: { done, missed }, start, end } = reviewStats(state, task, now);
  if (!missed) return null;
  if (task.frequencyType === "weekly" && rule?.weeklyCount && rule.weeklyCount > 1) {
    return { done, missed, pattern: { type: "weekly", count: rule.weeklyCount } };
  }
  if (task.frequencyType !== "daily" || daysOf(task).length < 2) return null;
  const days = daysOf(task).map(day => ({ day, missed: new Set((state.missed ?? []).filter(m =>
    m.taskId === task.id && m.day >= start && m.day <= end && new Date(m.day + "T12:00:00").getDay() === day &&
    !task.exceptions?.some(e => e.day === m.day && e.key === m.key) &&
    !state.taskLogs.some(l => l.taskId === task.id && l.periodKey === m.key)).map(m => m.key)).size }));
  return { done, missed, pattern: { type: "daily", days } };
}

function reducedRule(task: Task, removeDay: number | null, start: string) {
  const rule = task.schedule ?? { start };
  if (rule.interval || rule.monthDay) return;
  if (task.frequencyType === "weekly" && removeDay === null && rule.weeklyCount && rule.weeklyCount > 1) {
    return { ...rule, weeklyCount: rule.weeklyCount - 1 };
  }
  const days = daysOf(task);
  if (task.frequencyType === "daily" && removeDay !== null && days.includes(removeDay) && days.length > 1) {
    return { ...rule, weekdays: days.filter(d => d !== removeDay) };
  }
}

export function reducedLabel(task: Task, removeDay: number | null) {
  const schedule = reducedRule(task, removeDay, "");
  return schedule ? scheduleLabel({ ...task, schedule }) : "変更なし";
}

export function reserveFrequency(state: AppDataSnapshot, original: AppDataSnapshot, id: string,
  day: string, removeDay: number | null | "cancel", now = new Date()) {
  const task = state.tasks.find(t => t.id === id);
  if (!task?.goalId || !available(state, task) || state !== original || day !== formatLocalDate(now)) return state;
  if (removeDay === "cancel") {
    if (!task.pendingFrequency) return state;
  } else {
    const stats = frequencyStats(state, task, now);
    if (!stats || !reducedRule(task, removeDay, day)) return state;
  }
  const pendingFrequency = removeDay === "cancel" ? undefined : { from: nextMonday(now), removeDay };
  return { ...state, tasks: state.tasks.map(t => t === task ?
    { ...t, pendingFrequency, updatedAt: now.toISOString() } : t) };
}

// Run only after settling yesterday. PostgreSQL uses OLD.snapshot for closed days.
export function activateFrequencies(state: AppDataSnapshot, now = new Date()) {
  const day = formatLocalDate(now);
  let changed = false;
  const tasks = state.tasks.map(task => {
    const pending = task.pendingFrequency;
    if (!pending || day < pending.from || !task.goalId || !available(state, task)) return task;
    const goal = state.goals.find(g => g.id === task.goalId)!;
    const start = formatLocalDate(new Date(goal.createdAt));
    const schedule = reducedRule(task, pending.removeDay, start);
    changed = true;
    const cleared = { ...task, pendingFrequency: undefined };
    if (!schedule || (schedule.end && schedule.end < day)) return cleared;
    const key = task.frequencyType === "weekly" ? formatWeekKey(now) : day;
    const affected = (slot: string) => slot.split("#")[0] === key;
    if (state.taskLogs.some(l => l.taskId === task.id && affected(l.periodKey)) ||
        task.exceptions?.some(e => affected(e.key))) {
      return { ...task, pendingFrequency: { ...pending, from: nextMonday(now) } };
    }
    const previous = { before: day, rule: task.schedule ?? { start } };
    return { ...cleared, schedule, frequencyHistory: [...(task.frequencyHistory ?? []), previous],
      updatedAt: now.toISOString() };
  });
  return changed ? { ...state, tasks } : state;
}
