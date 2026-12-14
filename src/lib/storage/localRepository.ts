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
import { getCurrentPeriodKey } from "@/domain/tasks/schedule";

const STORAGE_KEY = "goal_evolution_mvp_v1";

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

export function loadSnapshot(): AppDataSnapshot {
  if (typeof window === "undefined") {
    return createInitialSnapshot();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialSnapshot();
      saveSnapshot(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as AppDataSnapshot;
    if (!parsed?.profile || !Array.isArray(parsed.goals)) {
      return createInitialSnapshot();
    }
    return parsed;
  } catch {
    return createInitialSnapshot();
  }
}

export function saveSnapshot(snapshot: AppDataSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.error("Failed to save snapshot to localStorage:", err);
  }
}

export function resetSnapshot(): AppDataSnapshot {
  const fresh = createInitialSnapshot();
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
    answers: Record<string, string>;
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
    aiContext: { answers: params.answers },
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
    difficulty: t.difficulty,
    expReward: Math.max(0, Math.round(t.expReward)),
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
  referenceDate: Date = new Date()
): {
  nextSnapshot: AppDataSnapshot;
  completedNow: boolean;
  expDelta: number;
} {
  const task = snapshot.tasks.find((t) => t.id === taskId);
  if (!task) {
    return { nextSnapshot: snapshot, completedNow: false, expDelta: 0 };
  }

  const periodKey = getCurrentPeriodKey(task.frequencyType, referenceDate);
  const existingLog = snapshot.taskLogs.find(
    (log) => log.taskId === task.id && log.periodKey === periodKey
  );
  const now = referenceDate.toISOString();

  if (existingLog) {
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

  const expEarned = task.expReward;
  const newLog: TaskLog = {
    id: createId("log"),
    taskId: task.id,
    userId: snapshot.profile.id,
    periodKey,
    expEarned,
    completedAt: now,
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
