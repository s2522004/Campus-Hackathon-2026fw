import type { AppDataSnapshot, DayException, NumericTarget, Task, TaskLog } from "../types";
import { formatLocalDate, plannedSlots, scheduledSlots } from "./schedule";

export function meetsTarget(target: NumericTarget, actual?: number) {
  if (typeof actual !== "number" || !Number.isFinite(actual) || !Number.isFinite(target.value) ||
      Math.abs(actual) > Number.MAX_SAFE_INTEGER || Math.abs(target.value) > Number.MAX_SAFE_INTEGER ||
      !target.unit.trim()) return false;
  switch (target.operator) {
    case ">=": return actual >= target.value;
    case "<=": return actual <= target.value;
    case "=": return actual === target.value;
    default: return false;
  }
}

export function canUndo(log: TaskLog, now: Date) {
  const completed = new Date(log.completedAt);
  if (!(completed <= now)) return false;
  try {
    const format = new Intl.DateTimeFormat("en-CA", {
      timeZone: log.timeZone ?? "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    });
    return format.format(completed) === format.format(now);
  } catch { return false; }
}

export function available(state: AppDataSnapshot, task: Task) {
  return task.isActive && !task.deletedAt && task.userId === state.profile.id &&
    (task.kind === "habit" ? task.goalId === null && task.milestoneId === null :
      state.goals.some(g => g.id === task.goalId && g.status === "active" && !g.deletedAt));
}

export function setException(state: AppDataSnapshot, id: string, key: string, day: string,
  reason: DayException["reason"] | null, now = new Date()): AppDataSnapshot {
  const task = state.tasks.find(t => t.id === id);
  if (!task || !available(state, task) || day !== formatLocalDate(now) ||
      !plannedSlots(task, now).some(s => s.key === key) ||
      state.taskLogs.some(l => l.taskId === id && l.periodKey === key)) return state;
  const exceptions = (task.exceptions ?? []).filter(e => e.day !== day || e.key !== key);
  if (reason) exceptions.push({ day, key, reason });
  return { ...state, tasks: state.tasks.map(t => t === task ? { ...t, exceptions } : t) };
}

// Only settle dates observed under this version of the app. Never infer pre-upgrade failures.
export function settleDays(state: AppDataSnapshot, now = new Date()): AppDataSnapshot {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const through = formatLocalDate(yesterday);
  if (!state.checkedThrough) return { ...state, checkedThrough: through };
  if (state.checkedThrough >= through) return state;
  const missed = [...(state.missed ?? [])];
  const cursor = new Date(state.checkedThrough + "T12:00:00");
  const recurring = state.tasks.filter(t => available(state, t) && ["daily", "weekly"].includes(t.frequencyType));
  cursor.setDate(cursor.getDate() + 1);
  for (; formatLocalDate(cursor) <= through; cursor.setDate(cursor.getDate() + 1)) {
    const day = formatLocalDate(cursor);
    for (const task of recurring) {
      if (day < formatLocalDate(new Date(task.createdAt))) continue;
      if (task.frequencyType === "weekly" && cursor.getDay() !== 0 && task.schedule?.end !== day) continue;
      for (const { key, label } of scheduledSlots(task, cursor)) {
        if (!state.taskLogs.some(l => l.taskId === task.id && l.periodKey === key)) {
          missed.push({ taskId: task.id, title: task.title, key, label, day });
        }
      }
    }
  }
  return { ...state, checkedThrough: through, missed };
}
