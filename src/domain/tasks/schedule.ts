import type { Task, TaskFrequencyType, TaskLog } from "@/domain/types";

/**
 * ローカル日付の YYYY-MM-DD 文字列を返す
 */
export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * ISO週番号風の週キー (YYYY-Www) を返す
 */
export function formatWeekKey(date: Date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * タスク種別ごとの「現在の達成判定キー」を返す
 */
export function getCurrentPeriodKey(
  frequencyType: TaskFrequencyType,
  referenceDate: Date = new Date()
): string {
  switch (frequencyType) {
    case "daily":
      return formatLocalDate(referenceDate);
    case "weekly":
      return formatWeekKey(referenceDate);
    case "once":
    case "deadline":
      return "once";
  }
}

export function plannedSlots(task: Task, date = new Date()) {
  if (!task.isActive || task.deletedAt) return [];
  const day = formatLocalDate(date);
  const rule = task.frequencyHistory?.find(item => day < item.before)?.rule ?? task.schedule;
  const base = getCurrentPeriodKey(task.frequencyType, date);
  if (!rule || base === "once") return [{ key: base, label: "" }];
  if (day < rule.start || (rule.end && day > rule.end)) return [];
  if (rule.weekdays && !rule.weekdays.includes(date.getDay())) return [];
  if (rule.monthDay && date.getDate() !== rule.monthDay) return [];
  if (rule.interval && ((Date.parse(day) - Date.parse(rule.start)) / 86400000) % rule.interval !== 0) return [];
  const count = task.frequencyType === "weekly" ? rule.weeklyCount ?? 1 : rule.labels?.length ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > 24) return [];
  return Array.from({ length: count }, (_, i) => ({
    key: i ? base + "#" + (i + 1) : base,
    label: rule.labels?.[i] ?? (count > 1 ? (i + 1) + "回目" : ""),
  }));
}

export function scheduleLabel(task: Task) {
  const r = task.schedule;
  if (r?.weekdays) return r.weekdays.map(i => "日月火水木金土"[i]).join("・");
  if (r?.monthDay) return "毎月" + r.monthDay + "日";
  if (r?.interval) return r.interval + "日ごと";
  if (r?.weeklyCount) return "週" + r.weeklyCount + "回";
  return FREQUENCY_LABELS[task.frequencyType];
}

export function isTaskCompletedInCurrentPeriod(task: Task, logs: TaskLog[], date = new Date()) {
  const slots = scheduledSlots(task, date);
  return slots.length > 0 && slots.every(slot => logs.some(l => l.taskId === task.id && l.periodKey === slot.key));
}

/**
 * 「今日取り組むべきタスク」に該当するか判定する
 * - daily / weekly: アクティブであれば対象
 * - once / deadline: 未完了であれば対象（期限が過ぎていても責めずに表示し、リマインドする）
 */
export function isTaskForToday(
  task: Task,
  taskLogs: TaskLog[],
  referenceDate: Date = new Date()
): boolean {
  if (!scheduledSlots(task, referenceDate).length) return false;
  if (task.frequencyType === "daily" || task.frequencyType === "weekly") {
    return true;
  }
  const completed = isTaskCompletedInCurrentPeriod(task, taskLogs, referenceDate);
  if (completed) {
    // 今日完了した単発タスクは達成感のため今日のリストに残す
    const todayStr = formatLocalDate(referenceDate);
    return taskLogs.some(
      (log) =>
        log.taskId === task.id &&
        log.periodKey === "once" && formatLocalDate(new Date(log.completedAt)) === todayStr
    );
  }
  return true;
}

export const FREQUENCY_LABELS: Record<TaskFrequencyType, string> = {
  daily: "毎日",
  weekly: "毎週",
  once: "単発",
  deadline: "期限付き",
};

export function slotProgress(tasks: Task[], logs: TaskLog[], date = new Date()) {
  const slots = tasks.flatMap(task => scheduledSlots(task, date).map(slot => ({
    task, slot, completed: logs.some(l => l.taskId === task.id && l.periodKey === slot.key),
  })));
  return { slots, total: slots.length, done: slots.filter(item => item.completed).length };
}

export function scheduledSlots(task: Task, date = new Date()) {
  const today = formatLocalDate(date);
  return plannedSlots(task, date).filter(s => !task.exceptions?.some(e => e.day === today && e.key === s.key));
}

export function overdue(task: Task, logs: TaskLog[], now = new Date()) {
  return !!task.dueDate && ["once", "deadline"].includes(task.frequencyType) &&
    task.dueDate < formatLocalDate(now) && !logs.some(l => l.taskId === task.id && l.periodKey === "once");
}
