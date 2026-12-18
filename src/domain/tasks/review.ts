import { z } from "zod";
import type { AppDataSnapshot, Task } from "../types";
import { evaluatedFields } from "../progression/evaluation";
import { orderedGoals } from "../goals/management";
import { available } from "./records";
import { formatLocalDate, scheduledSlots } from "./schedule";

const count = z.number().int().safe().nonnegative();
const rating = count.min(1).max(5);
export const reviewInput = z.object({
  done: count, missed: count, minutes: count, difficulty: rating,
  goalMinutes: count, otherMinutes: count,
  externalProvider: z.enum(["gemini", "openai"]).optional(),
}).strict();
export type ReviewInput = z.infer<typeof reviewInput>;

export function reviewOutput(input: ReviewInput) {
  return z.object({
    minutes: count.min(Math.min(1, input.minutes)).max(input.minutes),
    difficulty: rating.max(input.difficulty),
    reason: z.string().trim().min(1).max(200),
  }).strict();
}

export function localReview(input: ReviewInput) {
  const { minutes, difficulty, missed, done } = input;
  if (!missed) return { minutes, difficulty, reason: done
    ? "記録された予定はすべて達成できています。今のペースを維持しましょう。"
    : "まだ判断できる記録がありません。今の設定を維持します。" };
  const shorter = [5, 15, 30, 60, 90, 120].filter(n => n < minutes).pop() ?? minutes;
  const next = Math.max(1, difficulty - 1);
  return { minutes: shorter, difficulty: next, reason: shorter === minutes && difficulty === next
    ? "短く設定されているため、今の設定を維持します。"
    : `未達成が${missed}件ありました。次回は作業を小さな単位に分け、最初の一歩から試してみましょう。` };
}

export function reviewable(task: Task) {
  return !!task.evaluation && (task.frequencyType === "daily" || task.frequencyType === "weekly");
}

function offset(now: Date, days: number) {
  const date = new Date(now);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date;
}

function reviewHistory(state: AppDataSnapshot, now: Date) {
  const start = formatLocalDate(offset(now, -7));
  const end = formatLocalDate(offset(now, -1));
  const completed = new Set<string>();
  const done = new Map<string, Set<string>>();
  const missed = new Map<string, Set<string>>();
  const tasks = new Map(state.tasks.map(t => [t.id, t]));
  function add(index: Map<string, Set<string>>, id: string, key: string) {
    const keys = index.get(id) ?? new Set<string>();
    keys.add(key);
    index.set(id, keys);
  }
  for (const log of state.taskLogs) {
    if (log.userId !== state.profile.id) continue;
    completed.add(JSON.stringify([log.taskId, log.periodKey]));
    const day = formatLocalDate(new Date(log.completedAt));
    if (day >= start && day <= end) add(done, log.taskId, log.periodKey);
  }
  for (const m of state.missed ?? []) {
    if (m.day < start || m.day > end || completed.has(JSON.stringify([m.taskId, m.key]))) continue;
    if (tasks.get(m.taskId)?.exceptions?.some(e => e.day === m.day && e.key === m.key)) continue;
    add(missed, m.taskId, m.key);
  }
  const counts = (id: string) => ({
    done: done.get(id)?.size ?? 0, missed: missed.get(id)?.size ?? 0,
  });
  return { start, end, counts };
}

export function reviewCandidates(state: AppDataSnapshot, now = new Date()) {
  const { counts } = reviewHistory(state, now);
  return state.tasks.filter(t => t.goalId && reviewable(t) && available(state, t))
    .map(task => ({ task, ...counts(task.id) }))
    .filter(row => row.missed > 0)
    .sort((a, b) => b.missed - a.missed);
}

export function goalWorkload(state: AppDataSnapshot, now = new Date()) {
  const completed = new Set(state.taskLogs.filter(log => log.userId === state.profile.id)
    .map(log => JSON.stringify([log.taskId, log.periodKey])));
  const rows = orderedGoals(state.goals)
    .filter(goal => goal.status === "active" && goal.userId === state.profile.id)
    .map(goal => ({ goal, minutes: 0, unknown: 0, slots: 0 }));
  const byId = new Map(rows.map(row => [row.goal.id, row]));
  const taskSlots = new Map<string, number>();
  let minutes = 0, unknown = 0, slots = 0;
  const priorityMinutes = { high: 0, normal: 0, low: 0 };
  // Count each remaining slot once, including weekly slots that span several days.
  for (const t of state.tasks) {
    if (!available(state, t) || !t.goalId || !["daily", "weekly"].includes(t.frequencyType)) continue;
    const row = byId.get(t.goalId);
    if (!row) continue;
    const keys = new Set<string>();
    for (let i = 0; i < 7; i++) {
      for (const slot of scheduledSlots(t, offset(now, i))) {
        if (!completed.has(JSON.stringify([t.id, slot.key]))) keys.add(slot.key);
      }
    }
    slots += keys.size;
    row.slots += keys.size;
    if (!t.evaluation) {
      unknown += keys.size;
      row.unknown += keys.size;
      continue;
    }
    taskSlots.set(t.id, keys.size);
    const duration = keys.size * t.evaluation.minutes;
    row.minutes += duration;
    minutes += duration;
    priorityMinutes[row.goal.priority ?? "normal"] += duration;
  }
  return { rows: rows.filter(row => row.slots), minutes, slots, unknown, priorityMinutes, taskSlots };
}

export function workloadMessage(load: ReturnType<typeof goalWorkload>) {
  const { high, normal, low } = load.priorityMinutes;
  return `今日から7日間、${load.rows.length}個の目標に繰り返しの予定が残り${load.slots}件あります。所要時間は優先度別に高${high}分、通常${normal}分、低${low}分です。時間未設定の${load.unknown}件は分数に含みません。無理なく進めるにはどう配分すればいいですか？`;
}

export function reviewStats(state: AppDataSnapshot, task: Task, now = new Date()) {
  const { start, end, counts } = reviewHistory(state, now);
  const load = goalWorkload(state, now);
  const goalMinutes = load.rows.find(row => row.goal.id === task.goalId)?.minutes ?? 0;
  const otherMinutes = load.minutes - goalMinutes;
  const slots = load.taskSlots.get(task.id) ?? 0;
  const unknown = load.unknown;
  return { start, end, slots, unknown, input: {
    ...counts(task.id), goalMinutes, otherMinutes,
    minutes: task.evaluation!.minutes, difficulty: task.evaluation!.difficulty,
  }};
}

export type Suggestion = ReturnType<typeof localReview>;
export function applyReview(state: AppDataSnapshot, original: AppDataSnapshot, taskId: string,
  day: string, suggestion: Suggestion, now = new Date()) {
  if (state !== original || day !== formatLocalDate(now)) return state;
  const task = state.tasks.find(t => t.id === taskId);
  if (!task?.goalId || !task.evaluation || !available(state, task) || !reviewable(task)) return state;
  const { input } = reviewStats(state, task, now);
  const parsed = reviewOutput(input).safeParse(suggestion);
  if (!parsed.success || !input.missed ||
      (input.minutes === suggestion.minutes && input.difficulty === suggestion.difficulty)) return state;
  const evaluation = { ...task.evaluation, ...parsed.data };
  return { ...state, tasks: state.tasks.map(t => t === task
    ? { ...t, ...evaluatedFields(evaluation), updatedAt: now.toISOString() } : t) };
}
