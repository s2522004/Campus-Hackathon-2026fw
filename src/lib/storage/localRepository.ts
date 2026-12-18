import type {
  AiMilestoneDraft,
  AiTaskDraft,
  AppDataSnapshot,
  AvatarConfig,
  Goal,
  GoalCategory,
  Milestone,
  Task,
  TaskLog,
} from "@/domain/types";
import { previousGoal } from "../../domain/goals/continuation";
import { available, canUndo, meetsTarget } from "../../domain/tasks/records";
import { evaluatedFields, evaluationVersion, taskReward } from "../../domain/progression/evaluation";
import { defaultTags } from "../../domain/progression/conditions";
import { scheduledSlots } from "../../domain/tasks/schedule";

export const avatarDemo = process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_AVATAR_DEMO === "1";
const LEGACY_SHARED_KEY = "goal_evolution_avatar_v1";
const STORAGE_KEY = avatarDemo ? "goal_evolution_avatar_tasks_v2" : "goal_evolution_mvp_v1";

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skinColor: "#f5cba7",
  hairStyle: "short",
  hairColor: "#2c221e",
  outfitColor: "#4f46e5",
  eyeColor: "#1e293b",
  accessory: "none",
  equippedItems: {},
};

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 初回アクセス時にすぐ体験できるよう用意するサンプル初期データ
 */
export function createInitialSnapshot(): AppDataSnapshot {
  const now = new Date().toISOString();
  const userId = "local_user_1";
  const goalId = createId("goal");
  const milestoneId = createId("ms");

  return {
    profile: {
      id: userId,
      displayName: "チャレンジャー",
      totalExp: 20,
      avatarConfig: { ...DEFAULT_AVATAR_CONFIG },
      createdAt: now,
      updatedAt: now,
    },
    goals: [
      {
        id: goalId,
        userId,
        title: "毎日コツコツ健康的な生活リズムを作る（サンプル）",
        category: "habit",
        description: "無理のない範囲で朝のストレッチと水分補給を習慣化する目標です。",
        deadline: null,
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
    ],
    milestones: [
      {
        id: milestoneId,
        goalId,
        title: "まずは3日続けてみる",
        targetDate: null,
        sortOrder: 0,
        status: "pending",
      },
    ],
    tasks: [
      {
        id: createId("task"),
        goalId,
        milestoneId,
        userId,
        title: "朝起きたらコップ1杯の水を飲む",
        description: "まずは1分でできる簡単な一歩から。",
        frequencyType: "daily",
        dueDate: null,
        difficulty: "easy",
        expReward: 15,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: createId("task"),
        goalId,
        milestoneId,
        userId,
        title: "5分間だけ軽いストレッチをする",
        description: "肩と首をほぐしてリフレッシュする。",
        frequencyType: "daily",
        dueDate: null,
        difficulty: "normal",
        expReward: 30,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    taskLogs: [],
    expLogs: [],
  };
}

export function createAvatarDemoSnapshot(): AppDataSnapshot {
  const data = createInitialSnapshot();
  const goal = data.goals[0];
  goal.title = "アバターの成長テスト";
  goal.description = "上から順に完了し、進化したら逆順に取り消してみましょう。";
  data.milestones = [];
  const template = data.tasks[0];
  // Legacy demo: stage thresholds at 3, 5 and 8 of 9 tasks.
  const rewards = [15, 30, 95, 270, 270, 320, 320, 320, 320];
  const labels = ["通常の達成", "トレーニング", "進化 ②", "レベルアップ", "進化 ③",
    "チャレンジ 1", "チャレンジ 2", "進化 ④", "全件達成"];
  data.tasks = rewards.map((expReward, i) => ({
    ...template, id: createId("task"), milestoneId: null,
    title: labels[i], description: "", frequencyType: "once", expReward,
  }));
  return data;
}

const freshLocalData = avatarDemo ? createAvatarDemoSnapshot : createInitialSnapshot;

export function loadSnapshot(): AppDataSnapshot {
  if (typeof window === "undefined") {
    return freshLocalData();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    // The old key can contain a portrait instead. Never write or delete it here.
    if (avatarDemo && raw === null) {
      const old = window.localStorage.getItem(LEGACY_SHARED_KEY);
      if (old) {
        const data = JSON.parse(old);
        if (data?.profile?.id && !("images" in data) && !("referencePhoto" in data) &&
            [data.goals, data.tasks, data.milestones, data.taskLogs, data.expLogs].every(Array.isArray)) {
          saveSnapshot(data);
          return data;
        }
      }
    }
    if (!raw) {
      const initial = freshLocalData();
      saveSnapshot(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as AppDataSnapshot;
    if (!parsed?.profile || !Array.isArray(parsed.goals)) {
      return freshLocalData();
    }
    return parsed;
  } catch {
    return freshLocalData();
  }
}

export function saveSnapshot(snapshot: AppDataSnapshot): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch (err) {
    console.error("Failed to save snapshot to localStorage:", err);
    return false;
  }
}

export function resetSnapshot(): AppDataSnapshot {
  const fresh = freshLocalData();
  saveSnapshot(fresh);
  return fresh;
}

/**
 * ユーザーが編集・承認したAI計画から目標・中間目標・タスクを一括作成する
 */
export function applyApprovedGoalPlan(
  snapshot: AppDataSnapshot,
  params: {
    title: string;
    category: GoalCategory;
    description: string;
    deadline: string | null;
    previousGoalId?: string;
    rewardSize?: Goal["rewardSize"];
    priority?: Goal["priority"];
    criterion?: string;
    answers?: Record<string, string>;
    milestones: AiMilestoneDraft[];
    tasks: AiTaskDraft[];
  }
): { nextSnapshot: AppDataSnapshot; createdGoal: Goal } {
  const now = new Date().toISOString();
  const userId = snapshot.profile.id;
  const goalId = createId("goal");

  const createdGoal: Goal = {
    id: goalId,
    userId,
    title: params.title.trim(),
    category: params.category,
    description: params.description.trim(),
    deadline: params.deadline || null,
    status: "active",
    previousGoalId: previousGoal(snapshot, params.previousGoalId)?.id,
    rewardSize: params.rewardSize,
    priority: params.priority ?? "normal",
    criterion: params.criterion?.trim() || undefined,
    aiContext: params.answers ? { answers: params.answers } : undefined,
    createdAt: now,
    updatedAt: now,
  };

  const tempIdToRealMilestoneId = new Map<string, string>();
  const newMilestones: Milestone[] = params.milestones.map((m, idx) => {
    const realId = createId("ms");
    tempIdToRealMilestoneId.set(m.tempId, realId);
    return {
      id: realId,
      goalId,
      title: m.title.trim(),
      targetDate: m.targetDate || null,
      sortOrder: idx,
      status: "pending",
    };
  });

  const newTasks: Task[] = params.tasks.map((t) => ({
    id: createId("task"),
    goalId,
    milestoneId: t.milestoneTempId
      ? tempIdToRealMilestoneId.get(t.milestoneTempId) ?? null
      : null,
    userId,
    title: t.title.trim(),
    description: t.description.trim(),
    frequencyType: t.frequencyType,
    dueDate: t.dueDate || null,
    conditionTags: t.conditionTags ?? defaultTags(false),
    ...evaluatedFields(t.evaluation),
    proposedEvaluation: t.proposedEvaluation,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  }));

  const nextSnapshot: AppDataSnapshot = {
    ...snapshot,
    goals: [createdGoal, ...snapshot.goals],
    milestones: [...snapshot.milestones, ...newMilestones],
    tasks: [...newTasks, ...snapshot.tasks],
  };

  return { nextSnapshot, createdGoal };
}

/**
 * タスク完了/取り消しを切り替え、EXPとログを更新する純粋関数
 */
export function toggleTaskCompletionInSnapshot(
  snapshot: AppDataSnapshot,
  taskId: string,
  referenceDate: Date = new Date(),
  slotKey?: string,
  command?: { operationId: string; action: "complete" | "undo"; actual?: number; logId?: string; timeZone?: string },
  calendarDate = referenceDate
): {
  nextSnapshot: AppDataSnapshot;
  completedNow: boolean;
  expDelta: number;
} {
  const task = snapshot.tasks.find((t) => t.id === taskId);
  const slots = task ? scheduledSlots(task, calendarDate) : [];
  const periodKey = slotKey ?? slots[0]?.key;
  const unchanged = { nextSnapshot: snapshot, completedNow: false, expDelta: 0 };
  if (!task || task.userId !== snapshot.profile.id ||
      (command?.action !== "undo" && (!available(snapshot, task) || !slots.some(s => s.key === periodKey))) ||
      (command && (!command.operationId || snapshot.expLogs.some(l => l.operationId === command.operationId)))) {
    return { nextSnapshot: snapshot, completedNow: false, expDelta: 0 };
  }

  const existingLog = snapshot.taskLogs.find(
    (log) => log.taskId === task.id && log.periodKey === periodKey
  );
  const now = referenceDate.toISOString();

  if (existingLog) {
    if (existingLog.userId !== snapshot.profile.id || !canUndo(existingLog, referenceDate) || (command &&
        (command.action !== "undo" || command.logId !== existingLog.id))) return unchanged;
    // 誤タップ時などに完了を取り消せるようにする（EXPも戻す）
    const expDelta = -existingLog.expEarned;
    const nextSnapshot: AppDataSnapshot = {
      ...snapshot,
      profile: {
        ...snapshot.profile,
        totalExp: Math.max(0, snapshot.profile.totalExp + expDelta),
        updatedAt: now,
      },
      taskLogs: snapshot.taskLogs.filter((l) => l.id !== existingLog.id),
      expLogs: [
        {
          id: createId("exp"),
          userId: snapshot.profile.id,
          sourceType: "adjustment",
          operationId: command?.operationId, periodKey,
          sourceId: task.id,
          expDelta,
          note: `タスク完了取り消し: ${task.title}`,
          createdAt: now,
        },
        ...snapshot.expLogs,
      ],
    };
    return { nextSnapshot, completedNow: false, expDelta };
  }

  if (command?.action === "undo" || (task.target && !meetsTarget(task.target, command?.actual))) return unchanged;
  const first = snapshot.expLogs.find(l => l.sourceId === task.id && l.periodKey === periodKey && l.sourceType === "task_complete");
  const expEarned = first?.expDelta ?? taskReward(task);
  if (!Number.isSafeInteger(expEarned) || expEarned < 0) return unchanged;
  const newLog: TaskLog = {
    id: createId("log"),
    taskId: task.id,
    userId: snapshot.profile.id,
    periodKey,
    slotLabel: slots.find(s => s.key === periodKey)?.label || undefined,
    expEarned,
    evaluation: first ? first.evaluation : task.evaluation,
    ruleVersion: first?.ruleVersion ?? (first || !task.evaluation ? "legacy" : evaluationVersion),
    completedAt: now,
    timeZone: command?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    target: task.target,
    actual: command?.actual,
  };

  const nextSnapshot: AppDataSnapshot = {
    ...snapshot,
    profile: {
      ...snapshot.profile,
      totalExp: snapshot.profile.totalExp + expEarned,
      updatedAt: now,
    },
    taskLogs: [newLog, ...snapshot.taskLogs],
    expLogs: [
      {
        id: createId("exp"),
        userId: snapshot.profile.id,
        sourceType: "task_complete",
        evaluation: newLog.evaluation, ruleVersion: newLog.ruleVersion,
        operationId: command?.operationId, periodKey,
        sourceId: task.id,
        expDelta: expEarned,
        note: `タスク達成: ${task.title}`,
        createdAt: now,
      },
      ...snapshot.expLogs,
    ],
  };

  return { nextSnapshot, completedNow: true, expDelta: expEarned };
}
