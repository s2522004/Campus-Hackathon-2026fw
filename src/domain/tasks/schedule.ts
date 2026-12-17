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

/**
 * 指定タスクが現期間において完了済みかどうか判定する
 */
export function isTaskCompletedInCurrentPeriod(
  task: Task,
  taskLogs: TaskLog[],
  referenceDate: Date = new Date()
): boolean {
  const key = getCurrentPeriodKey(task.frequencyType, referenceDate);
  return taskLogs.some((log) => log.taskId === task.id && log.periodKey === key);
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
  if (!task.isActive) return false;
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
