/**
 * Goal Evolution コアドメイン型定義
 * DB・AI・UI 間で共有する標準データモデルを定義する。
 */

export type GoalCategory =
  | "study"
  | "fitness"
  | "diet"
  | "certification"
  | "finance"
  | "habit"
  | "other";

export type GoalPriority = "high" | "normal" | "low";
export type GoalStatus = "paused" | "active" | "completed" | "archived";

export type TaskFrequencyType = "daily" | "weekly" | "once" | "deadline";

export type TaskDifficulty = "easy" | "normal" | "hard";

export type HairStyle = "short" | "bob" | "spiky" | "ponytail";

export type AvatarAccessory = "none" | "glasses" | "headphones" | "cap";

/**
 * ユーザーに似せたアバターの外見設定（JSONBで拡張可能）
 */
export interface AvatarConfig {
  skinColor: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitColor: string;
  eyeColor: string;
  accessory: AvatarAccessory;
  /** 将来の着せ替え・アイテム収集拡張用スロット */
  equippedItems?: Record<string, string>;
}

export interface UserProfile {
  id: string;
  displayName: string;
  totalExp: number;
  avatarConfig: AvatarConfig;
  /** これまでに到達した最高の進化段階 ID（段階は下がらないので、これより下には戻らない） */
  highestStageId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  previousGoalId?: string;
  rewardSize?: import("./goals/rewards").GoalSize;
  rewardExcluded?: boolean;
  id: string;
  userId: string;
  title: string;
  category: GoalCategory;
  description: string;
  deadline: string | null; // YYYY-MM-DD
  status: GoalStatus;
  priority?: GoalPriority;
  criterion?: string;
  archivedFrom?: Exclude<GoalStatus, "archived">;
  deletedAt?: string;
  aiContext?: {
    answers: Record<string, string>;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  goalId: string;
  title: string;
  targetDate: string | null;
  criterion?: string;
  sortOrder: number;
  status: "pending" | "completed";
}

export interface RepeatSchedule {
  start: string;
  end?: string;
  weekdays?: number[];
  interval?: number;
  monthDay?: number;
  labels?: string[];
  weeklyCount?: number;
}

export type NumericTarget = { operator: ">=" | "<=" | "="; value: number; unit: string };
export type DayException = { day: string; key: string; reason: "rest" | "skip" };

export interface TaskEvaluation {
  minutes: number;
  difficulty: number;
  contribution: number;
  reason?: string;
}

export interface Task {
  origin?: { goalId: string; taskId: string };
  conditionTags?: import("./progression/conditions").ConditionAxis[];
  evaluation?: TaskEvaluation;
  proposedEvaluation?: TaskEvaluation;
  target?: NumericTarget;
  exceptions?: DayException[];
  id: string;
  kind?: "goal" | "habit";
  goalId: string | null;
  schedule?: RepeatSchedule;
  pendingFrequency?: { from: string; removeDay: number | null };
  frequencyHistory?: { before: string; rule: RepeatSchedule }[];
  deletedAt?: string;
  milestoneId: string | null;
  userId: string;
  title: string;
  description?: string;
  frequencyType: TaskFrequencyType;
  dueDate: string | null; // YYYY-MM-DD (once / deadline 用)
  difficulty: TaskDifficulty;
  expReward: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskLog {
  id: string;
  taskId: string;
  userId: string;
  /** 日次なら YYYY-MM-DD, 週次なら YYYY-Www, 単発なら "once" */
  periodKey: string;
  slotLabel?: string;
  actual?: number;
  target?: NumericTarget;
  timeZone?: string;
  expEarned: number;
  evaluation?: TaskEvaluation;
  ruleVersion?: string;
  completedAt: string;
}

export interface ExpLog {
  goalSize?: import("./goals/rewards").GoalSize;
  coinDelta?: number;
  hundredDays?: boolean;
  evaluation?: TaskEvaluation;
  ruleVersion?: string;
  operationId?: string;
  periodKey?: string;
  id: string;
  userId: string;
  sourceType: "task_complete" | "goal_complete" | "bonus" | "adjustment" | "purchase";
  sourceId: string;
  expDelta: number;
  note: string;
  createdAt: string;
}

// ============================================================================
// AI 目標分析・タスク生成用ドラフト型（ユーザー編集・承認前の一時構造）
// ============================================================================

export interface AiFollowUpQuestion {
  id: string;
  question: string;
  placeholder: string;
  inputType: "text" | "select";
  options?: string[];
}

export interface AiMilestoneDraft {
  tempId: string;
  title: string;
  targetDate: string | null;
}

export interface AiTaskDraft {
  proposedConditionTags?: import("./progression/conditions").ConditionAxis[];
  conditionTags?: import("./progression/conditions").ConditionAxis[];
  tempId: string;
  milestoneTempId: string | null;
  title: string;
  description: string;
  frequencyType: TaskFrequencyType;
  dueDate: string | null;
  evaluation: TaskEvaluation;
  proposedEvaluation?: TaskEvaluation;
}

export interface AiProposedPlan {
  suggestedSize?: import("./goals/rewards").GoalSize;
  summary: string;
  coachingNote: string;
  milestones: AiMilestoneDraft[];
  tasks: AiTaskDraft[];
  source: "gemini" | "openai" | "local-fallback";
}

/** アプリ全体で扱うストア状態スナップショット */
export interface AppDataSnapshot {
  ink?: string;
  darkMode?: boolean;
  partner?: import("./avatar/partner").Partner;
  shopState?: { owned: string[]; equipped: string | null; slots?: Partial<Record<import("./shop").ShopSlot, string>> };
  weeklyReports?: Record<string, import("./progression/weeklyReport").WeeklyReport>;
  conditionState?: import("./progression/conditions").ConditionState;
  streakState?: import("./progression/streak").StreakState;
  checkedThrough?: string;
  missed?: { taskId: string; title: string; day: string; key: string; label: string }[];
  profile: UserProfile;
  goals: Goal[];
  milestones: Milestone[];
  tasks: Task[];
  taskLogs: TaskLog[];
  expLogs: ExpLog[];
}

export interface TaskRecordCommand {
  taskId: string;
  key: string;
  day: string;
  timeZone: string;
  operationId: string;
  action: "complete" | "undo";
  logId?: string;
  actual?: number;
}
