/**
 * 目標達成率とアバターの進化段階の計算（純粋関数のみ）。
 *
 * 【進化のルール】（チームで決定）
 *  - 全体の達成率 = 目標ごとの達成率の平均（タスクの多い目標に引っ張られないように）
 *  - 目標の達成率 = その目標のタスクの達成度の平均
 *      単発・期限タスク : 完了していれば 100%
 *      毎日タスク       : 予定回数のうち何回やったか（期間 = 目標を作った日〜期限。期限なしは4週間）
 *      毎週タスク       : 同じく予定の週数のうち何週やったか
 *    （「今日完了したか」で数えると毎日 0% に戻り、初日に最終段階まで進化してしまうため）
 *  - 完了にした目標は 100%、アーカイブした目標とタスクのない目標は計算に入れない
 *  - 段階の境目は EvolutionStageDefinition.minAchievementRate（0 / 25 / 50 / 80%）
 *  - 一度進化した段階は下がらない（目標を追加して達成率が下がっても退化しない）
 */
import { formatLocalDate, plannedSlots } from "../tasks/schedule";
import type { AppDataSnapshot, Goal, Task, TaskLog } from "@/domain/types";
import {
  ACHIEVEMENT_RULES,
  PROGRESSION_CONFIG,
  type EvolutionStageDefinition,
  type ProgressionConfig,
} from "./rules";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GoalAchievement {
  goalId: string;
  /** 0〜100 */
  rate: number;
}

export interface EvolutionProgress {
  /** 全体の達成率（0〜100） */
  achievementRate: number;
  /** 達成率だけで決まる段階 */
  rateStage: EvolutionStageDefinition;
  /** 今の段階（rateStage と、これまでに到達した最高段階の高いほう） */
  currentStage: EvolutionStageDefinition;
  nextStage: EvolutionStageDefinition | null;
  /** 目標ごとの達成率（計算に入れた目標のみ） */
  goals: GoalAchievement[];
}

function sortedStages(config: ProgressionConfig): EvolutionStageDefinition[] {
  return [...config.evolutionStages].sort((a, b) => a.stageNumber - b.stageNumber);
}

/** 期間の日数（開始日・終了日を含む） */
function countDays(startIso: string, endDate: string | null): number {
  const start = new Date(startIso);
  start.setHours(0, 0, 0, 0);
  if (endDate) {
    const end = new Date(`${endDate}T00:00:00`);
    const days = Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (days >= 1) return days;
  }
  return ACHIEVEMENT_RULES.defaultPeriodDays;
}

function excludedCount(task: Task, start: string, days: number) {
  const from = Date.parse(start);
  return (task.exceptions ?? []).filter(e => {
    const offset = (Date.parse(e.day) - from) / DAY_MS;
    const date = new Date(e.day + "T12:00:00");
    if (offset < 0 || offset >= days) return false;
    if (task.frequencyType === "weekly" && date.getDay() !== 0 && e.day !== task.schedule?.end) return false;
    return plannedSlots(task, date).some(s => s.key === e.key);
  }).length;
}

/** タスク1つの達成度（0〜1） */
export function calculateTaskAchievement(task: Task, goal: Goal, taskLogs: TaskLog[]): number {
  const doneCount = new Set(taskLogs.filter((l) => l.taskId === task.id).map((l) => l.periodKey)).size;
  if (task.frequencyType === "once" || task.frequencyType === "deadline") {
    return doneCount > 0 ? 1 : 0;
  }
  if (task.schedule) {
    const start = new Date(task.schedule.start + "T12:00:00");
    const end = task.schedule.end ?? goal.deadline;
    if (!doneCount || !Number.isFinite(start.getTime())) return 0;
    const period = end ? Math.floor((Date.parse(end) - Date.parse(task.schedule.start)) / DAY_MS) + 1 : ACHIEVEMENT_RULES.defaultPeriodDays;
    if (!(period > 0)) return 0;
    const rule = task.schedule;
    let planned = period;
    if (task.frequencyType === "weekly" || rule.weekdays) {
      // Count the original slots before each change, even when the app reopened midweek.
      const mondayOffset = (start.getDay() + 6) % 7;
      const countUntil = (schedule: typeof rule, length: number) => {
        if (length <= 0) return 0;
        if (task.frequencyType === "weekly") {
          return Math.ceil((length + mondayOffset) / 7) * (schedule.weeklyCount ?? 1);
        }
        return schedule.weekdays?.reduce((sum, day) => {
          const offset = (day - start.getDay() + 7) % 7;
          return sum + Math.ceil((length - offset) / 7);
        }, 0) ?? length;
      };
      let from = 0;
      planned = 0;
      for (const history of task.frequencyHistory ?? []) {
        let length = (Date.parse(history.before) - Date.parse(rule.start)) / DAY_MS;
        if (task.frequencyType === "weekly") length -= (length + mondayOffset) % 7;
        const until = Math.min(period, Math.max(from, length));
        planned += countUntil(history.rule, until) - countUntil(history.rule, from);
        from = until;
      }
      planned += countUntil(rule, period) - countUntil(rule, from);
    } else if (rule.interval) {
      planned = Math.ceil(period / rule.interval);
    } else if (rule.monthDay) {
      planned = 0;
      const last = new Date(start);
      last.setDate(last.getDate() + period - 1);
      const month = new Date(start);
      month.setDate(1);
      while (month <= last) {
        const candidate = new Date(month);
        candidate.setDate(rule.monthDay);
        if (candidate.getDate() === rule.monthDay && candidate >= start && candidate <= last) planned++;
        month.setMonth(month.getMonth() + 1);
      }
    }
    planned *= rule.labels?.length ?? 1;
    planned -= excludedCount(task, rule.start, period);
    return planned > 0 ? Math.min(1, doneCount / planned) : 0;
  }
  const days = countDays(goal.createdAt, goal.deadline);
  const planned = task.frequencyType === "daily" ? days : Math.max(1, Math.ceil(days / 7));
  const expected = planned - excludedCount(task, formatLocalDate(new Date(goal.createdAt)), days);
  return expected > 0 ? Math.min(1, doneCount / expected) : 0;
}

/** 目標1つの達成率（0〜100）。計算に入れない目標は null */
export function calculateGoalAchievementRate(goal: Goal, tasks: Task[], taskLogs: TaskLog[]): number | null {
  if (goal.status === "archived") return null;
  if (goal.status === "completed") return 100;
  const goalTasks = tasks.filter((t) => t.goalId === goal.id && t.isActive);
  if (goalTasks.length === 0) return null;
  const sum = goalTasks.reduce((acc, t) => acc + calculateTaskAchievement(t, goal, taskLogs), 0);
  return (sum / goalTasks.length) * 100;
}

/** 達成率から段階を決める */
export function getStageByAchievementRate(
  rate: number,
  config: ProgressionConfig = PROGRESSION_CONFIG,
): EvolutionStageDefinition {
  const stages = sortedStages(config);
  let matched = stages[0];
  for (const stage of stages) {
    if (rate >= stage.minAchievementRate) matched = stage;
  }
  return matched;
}

/** 全体の達成率と、今の進化段階を計算する */
export function calculateEvolutionProgress(
  snapshot: Pick<AppDataSnapshot, "goals" | "tasks" | "taskLogs" | "profile">,
  config: ProgressionConfig = PROGRESSION_CONFIG,
): EvolutionProgress {
  const goals: GoalAchievement[] = [];
  for (const goal of snapshot.goals) {
    const rate = calculateGoalAchievementRate(goal, snapshot.tasks, snapshot.taskLogs);
    if (rate !== null) goals.push({ goalId: goal.id, rate });
  }
  const achievementRate = goals.length > 0 ? goals.reduce((acc, g) => acc + g.rate, 0) / goals.length : 0;

  const stages = sortedStages(config);
  const rateStage = getStageByAchievementRate(achievementRate, config);
  const highest = stages.find((s) => s.id === snapshot.profile.highestStageId);
  const currentStage = highest && highest.stageNumber > rateStage.stageNumber ? highest : rateStage;
  const nextStage = stages.find((s) => s.stageNumber > currentStage.stageNumber) ?? null;

  return { achievementRate, rateStage, currentStage, nextStage, goals };
}
