"use client";

import { changeMilestone, type MilestoneChange } from "@/domain/goals/management";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type {
  AppDataSnapshot,
  AvatarConfig,
  Goal,
  Task,
  TaskDifficulty,
  TaskFrequencyType,
} from "@/domain/types";
import {
  calculateLevelProgress,
  type LevelProgress,
  resolveDefaultExp,
} from "@/domain/progression/rules";
import {
  calculateEvolutionProgress,
  type EvolutionProgress,
} from "@/domain/progression/achievement";
import {
  applyApprovedGoalPlan,
  createId,
  createInitialSnapshot,
  loadSnapshot,
  resetSnapshot,
  saveSnapshot,
  toggleTaskCompletionInSnapshot,
} from "@/lib/storage/localRepository";

export interface CelebrationEvent {
  id: number;
  type: "task_complete" | "level_up" | "evolution";
  message: string;
  expGained: number;
  newLevel?: number;
  stageName?: string;
  /** type === "evolution" のとき：進化前・進化後の段階 ID（進化演出で使用） */
  fromStageId?: string;
  toStageId?: string;
}

type GoalPlan = Parameters<typeof applyApprovedGoalPlan>[1];
function canAssignTask(state: AppDataSnapshot, goalId: string, milestoneId?: string | null) {
  return state.goals.some(g => g.id === goalId && g.status === "active") &&
    (milestoneId == null || state.milestones.some(m => m.id === milestoneId && m.goalId === goalId));
}

type GoalPatch = Partial<Pick<Goal, "title" | "category" | "description" | "deadline" | "status" | "priority" | "criterion" | "archivedFrom">>;

interface GoalContextValue {
  snapshot: AppDataSnapshot;
  isHydrated: boolean;
  /**
   * レベル（経験値）と進化段階。
   * currentStage / nextStage は目標達成率で決まる（evolution と同じ。レベルでは進化しない）
   */
  progress: LevelProgress;
  /** 目標達成率と進化段階の詳細 */
  evolution: EvolutionProgress;
  celebration: CelebrationEvent | null;
  dismissCelebration: () => void;
  updateAvatarAndProfile: (params: {
    displayName?: string;
    avatarConfig?: AvatarConfig;
  }) => void;
  saveGoalPlan: (params: GoalPlan) => Goal;
  editMilestone: (goalId: string, change: MilestoneChange) => void;
  updateGoal: (
    goalId: string,
    patch: GoalPatch
  ) => void;
  deleteGoal: (goalId: string) => void;
  addTask: (params: {
    goalId: string;
    milestoneId?: string | null;
    title: string;
    description?: string;
    frequencyType: TaskFrequencyType;
    dueDate?: string | null;
    difficulty: TaskDifficulty;
    expReward?: number;
  }) => void;
  updateTask: (
    taskId: string,
    patch: Partial<
      Pick<
        Task,
        | "title"
        | "description"
        | "milestoneId"
        | "frequencyType"
        | "dueDate"
        | "difficulty"
        | "expReward"
        | "isActive"
      >
    >
  ) => void;
  deleteTask: (taskId: string) => void;
  toggleTaskComplete: (taskId: string) => void;
  resetAllData: () => void;
}

const GoalContext = createContext<GoalContextValue | null>(null);

export function GoalProvider({ children, initial, onSave }: {
  children: React.ReactNode;
  initial?: AppDataSnapshot;
  onSave?: (next: AppDataSnapshot) => void;
}) {
  const [snapshot, setSnapshot] = useState<AppDataSnapshot>(() =>
    createInitialSnapshot()
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationEvent | null>(null);

  useEffect(() => {
    setSnapshot(initial ?? loadSnapshot());
    setIsHydrated(true);
  }, [initial]);

  const persist = useCallback((next: AppDataSnapshot) => {
    setSnapshot(next);
    if (onSave) onSave(next);
    else saveSnapshot(next);
  }, [onSave]);

  const evolution = useMemo(() => calculateEvolutionProgress(snapshot), [snapshot]);

  const progress = useMemo<LevelProgress>(
    () => ({
      ...calculateLevelProgress(snapshot.profile.totalExp),
      // 進化段階はレベルではなく目標達成率で決める
      currentStage: evolution.currentStage,
      nextStage: evolution.nextStage,
    }),
    [snapshot.profile.totalExp, evolution]
  );

  /**
   * 到達した最高段階を記録する（段階を下げないため）。
   * タスク完了以外（タスクの削除や目標の完了など）で達成率が上がったときもここで進化させる。
   * 初めて記録するとき（既存データ）は演出なしで今の段階を記録するだけにする。
   */
  useEffect(() => {
    if (!isHydrated) return;
    const recorded = snapshot.profile.highestStageId;
    if (recorded === evolution.currentStage.id) return;
    persist({
      ...snapshot,
      profile: { ...snapshot.profile, highestStageId: evolution.currentStage.id },
    });
    if (recorded) {
      setCelebration({
        id: Date.now(),
        type: "evolution",
        message: `進化しました！「${evolution.currentStage.name}」になりました！`,
        expGained: 0,
        stageName: evolution.currentStage.name,
        fromStageId: recorded,
        toStageId: evolution.currentStage.id,
      });
    }
  }, [isHydrated, snapshot, evolution, persist]);

  const dismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const updateAvatarAndProfile = useCallback(
    (params: { displayName?: string; avatarConfig?: AvatarConfig }) => {
      const now = new Date().toISOString();
      const next: AppDataSnapshot = {
        ...snapshot,
        profile: {
          ...snapshot.profile,
          displayName: params.displayName ?? snapshot.profile.displayName,
          avatarConfig: params.avatarConfig ?? snapshot.profile.avatarConfig,
          updatedAt: now,
        },
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const editMilestone = (goalId: string, change: MilestoneChange) => {
    const next = changeMilestone(snapshot, goalId, change);
    if (next !== snapshot) persist(next);
  };

  const saveGoalPlan = useCallback(
    (params: GoalPlan) => {
      const { nextSnapshot, createdGoal } = applyApprovedGoalPlan(snapshot, params);
      persist(nextSnapshot);
      return createdGoal;
    },
    [persist, snapshot]
  );

  const updateGoal = useCallback(
    (
      goalId: string,
      patch: GoalPatch
    ) => {
      const now = new Date().toISOString();
      const next: AppDataSnapshot = {
        ...snapshot,
        goals: snapshot.goals.map((g) =>
          g.id === goalId ? { ...g, ...patch, updatedAt: now } : g
        ),
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const deleteGoal = useCallback(
    (goalId: string) => {
      const next: AppDataSnapshot = {
        ...snapshot,
        goals: snapshot.goals.map(g => g.id === goalId
          ? { ...g, status: "archived", deletedAt: new Date().toISOString() } : g),
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const addTask = useCallback(
    (params: {
      goalId: string;
      milestoneId?: string | null;
      title: string;
      description?: string;
      frequencyType: TaskFrequencyType;
      dueDate?: string | null;
      difficulty: TaskDifficulty;
      expReward?: number;
    }) => {
      if (!canAssignTask(snapshot, params.goalId, params.milestoneId)) return;
      const now = new Date().toISOString();
      const newTask: Task = {
        id: createId("task"),
        goalId: params.goalId,
        milestoneId: params.milestoneId ?? null,
        userId: snapshot.profile.id,
        title: params.title.trim(),
        description: params.description?.trim() ?? "",
        frequencyType: params.frequencyType,
        dueDate: params.dueDate ?? null,
        difficulty: params.difficulty,
        expReward: params.expReward ?? resolveDefaultExp(params.difficulty),
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      const next: AppDataSnapshot = {
        ...snapshot,
        tasks: [newTask, ...snapshot.tasks],
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const updateTask = useCallback(
    (
      taskId: string,
      patch: Partial<
        Pick<
          Task,
          | "title"
          | "description"
          | "milestoneId"
          | "frequencyType"
          | "dueDate"
          | "difficulty"
          | "expReward"
          | "isActive"
        >
      >
    ) => {
      const task = snapshot.tasks.find(t => t.id === taskId);
      if (!task || !canAssignTask(snapshot, task.goalId, patch.milestoneId)) return;
      const now = new Date().toISOString();
      const next: AppDataSnapshot = {
        ...snapshot,
        tasks: snapshot.tasks.map((t) =>
          t.id === taskId ? { ...t, ...patch, updatedAt: now } : t
        ),
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      const next: AppDataSnapshot = {
        ...snapshot,
        tasks: snapshot.tasks.filter((t) => t.id !== taskId),
        taskLogs: snapshot.taskLogs.filter((l) => l.taskId !== taskId),
      };
      persist(next);
    },
    [persist, snapshot]
  );

  const toggleTaskComplete = useCallback(
    (taskId: string) => {
      const prevProgress = calculateLevelProgress(snapshot.profile.totalExp);
      const prevStage = calculateEvolutionProgress(snapshot).currentStage;
      const toggled = toggleTaskCompletionInSnapshot(snapshot, taskId);
      if (toggled.nextSnapshot === snapshot) return;
      const { completedNow, expDelta } = toggled;
      // 進化段階は達成率で決まる。到達した段階を記録して、完了を取り消しても下がらないようにする
      const nextStage = calculateEvolutionProgress(toggled.nextSnapshot).currentStage;
      const nextSnapshot: AppDataSnapshot = {
        ...toggled.nextSnapshot,
        profile: { ...toggled.nextSnapshot.profile, highestStageId: nextStage.id },
      };

      persist(nextSnapshot);
      if (!completedNow) setCelebration(null);

      if (completedNow) {
        const nextProgress = calculateLevelProgress(nextSnapshot.profile.totalExp);
        if (nextStage.stageNumber > prevStage.stageNumber) {
          setCelebration({
            id: Date.now(),
            type: "evolution",
            message: `進化しました！「${nextStage.name}」になりました！`,
            expGained: expDelta,
            newLevel: nextProgress.level,
            stageName: nextStage.name,
            fromStageId: prevStage.id,
            toStageId: nextStage.id,
          });
        } else if (nextProgress.level > prevProgress.level) {
          setCelebration({
            id: Date.now(),
            type: "level_up",
            message: `レベルアップ！ Lv.${nextProgress.level} に到達しました！`,
            expGained: expDelta,
            newLevel: nextProgress.level,
          });
        } else {
          setCelebration({
            id: Date.now(),
            type: "task_complete",
            message: `タスク達成！ +${expDelta} EXP 獲得！`,
            expGained: expDelta,
          });
        }
      }
    },
    [persist, snapshot]
  );

  const resetAllData = useCallback(() => {
    if (initial) return;
    const fresh = resetSnapshot();
    setSnapshot(fresh);
    setCelebration(null);
  }, [initial]);

  const value: GoalContextValue = {
    snapshot,
    isHydrated,
    progress,
    evolution,
    celebration,
    dismissCelebration,
    updateAvatarAndProfile,
    saveGoalPlan,
    editMilestone,
    updateGoal,
    deleteGoal,
    addTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
    resetAllData,
  };

  return <GoalContext.Provider value={value}>{children}</GoalContext.Provider>;
}

export function useGoalStore(): GoalContextValue {
  const ctx = useContext(GoalContext);
  if (!ctx) {
    throw new Error("useGoalStore must be used within a GoalProvider");
  }
  return ctx;
}
