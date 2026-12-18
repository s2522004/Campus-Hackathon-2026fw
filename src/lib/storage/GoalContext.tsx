"use client";

import { validInk } from "@/domain/journal";
import { continueGoal } from "@/domain/goals/continuation";
import { finishGoal, type GoalSize } from "@/domain/goals/rewards";
import { partnerSchema, type Partner } from "@/domain/avatar/partner";
import { activateFrequencies, reserveFrequency } from "@/domain/tasks/frequencyReview";
import { updateWeeklyReport, type WeeklyReport } from "@/domain/progression/weeklyReport";
import { applyReview, type Suggestion } from "@/domain/tasks/review";
import { approvePlan, type GoalPlan } from "./approvePlan";
import { evaluatedFields, defaultEvaluation } from "@/domain/progression/evaluation";
import { CompletionDialog } from "@/components/tasks/CompletionDialog";
import { canUndo, setException, settleDays } from "@/domain/tasks/records";
import { formatLocalDate, scheduledSlots } from "@/domain/tasks/schedule";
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
  TaskEvaluation,
  TaskRecordCommand,
  TaskFrequencyType,
} from "@/domain/types";
import {
  calculateLevelProgress,
  type LevelProgress,
} from "@/domain/progression/rules";
import {
  calculateEvolutionProgress,
  type EvolutionProgress,
} from "@/domain/progression/achievement";
import {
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

function canAssignTask(state: AppDataSnapshot, goalId: string, milestoneId?: string | null) {
  return state.goals.some(g => g.id === goalId && g.status === "active") &&
    (milestoneId == null || state.milestones.some(m => m.id === milestoneId && m.goalId === goalId));
}

type GoalPatch = Partial<Pick<Goal, "title" | "category" | "description" | "deadline" | "status" | "priority" | "criterion" | "archivedFrom">>;

import type { ChangeShopItem, ShopRequest, Shop } from "@/domain/shop";

interface GoalContextValue {
  saveInk: (ink: string, darkMode: boolean, done: (ok:boolean) => void) => void;
  followUp: (id: string, selection: string[] | null, day: string, done: (success: boolean) => void) => void;
  completeGoal: (goal: Goal, size: GoalSize, done: (saved: AppDataSnapshot | null) => void) => void;
  savePartner: (value: Partner | null, callback: (success: boolean) => void) => void;
  changeShopItem?: (request: ShopRequest) => Promise<Shop>;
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
  saveReport: (start: string, value: WeeklyReport | null, callback: (success: boolean) => void) => void;
  changeFrequency: (original: AppDataSnapshot, taskId: string, day: string, choice: number | null | "cancel",
    report: (message: string) => void) => void;
  approveReview: (original: AppDataSnapshot, taskId: string, day: string, suggestion: Suggestion,
    report: (message: string) => void) => void;
  saveGoalPlan: (params: GoalPlan, committed: (goal: Goal) => void, failed: () => void) => void;
  editMilestone: (goalId: string, change: MilestoneChange) => void;
  updateGoal: (
    goalId: string,
    patch: GoalPatch
  ) => void;
  deleteGoal: (goalId: string) => void;
  addTask: (params: {
    goalId: string | null;
    conditionTags?: Task["conditionTags"];
    schedule?: Task["schedule"]; target?: Task["target"];
    milestoneId?: string | null;
    title: string;
    description?: string;
    frequencyType: TaskFrequencyType;
    dueDate?: string | null;
    evaluation?: TaskEvaluation;
  }) => void;
  updateTask: (
    taskId: string,
    patch: Partial<
      Pick<
        Task,
        | "title"
        | "description"
        | "milestoneId"
        | "conditionTags" | "target" | "schedule" | "frequencyType"
        | "dueDate"
        | "evaluation"
        | "isActive"
      >
    >
  ) => void;
  deleteTask: (taskId: string) => void;
  changeException: (taskId: string, key: string, day: string, reason: "rest" | "skip" | null) => void;
  toggleTaskComplete: (taskId: string, slotKey: string) => void;
  resetAllData: () => void;
}

const GoalContext = createContext<GoalContextValue | null>(null);

export function GoalProvider({ children, initial, onSave, onRecord, onShopItem, saving = false }: {
  saving?: boolean;
  children: React.ReactNode;
  initial?: AppDataSnapshot;
  onSave?: (next: AppDataSnapshot, committed: (saved: AppDataSnapshot) => void) => void;
  onShopItem?: ChangeShopItem;
  onRecord?: (command: TaskRecordCommand, committed: (next: AppDataSnapshot) => void) => void;
}) {
  const [snapshot, setSnapshot] = useState<AppDataSnapshot>(() =>
    createInitialSnapshot()
  );
  const [day, setDay] = useState(() => formatLocalDate());
  const [visible, setVisible] = useState(false);
  const [request, setRequest] = useState<{ task: Task; key: string; label: string; day: string; operationId: string; logId?: string }>();
  const [isHydrated, setIsHydrated] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationEvent | null>(null);

  useEffect(() => {
    setSnapshot(initial ?? loadSnapshot());
    setIsHydrated(true);
  }, [initial]);

  const persist = useCallback((next: AppDataSnapshot) => {
    setSnapshot(next);
    if (onSave) onSave(next, setSnapshot);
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
    if (!isHydrated || saving) return;
    const closed = settleDays(snapshot);
    const settled = visible && !document.hidden ? activateFrequencies(closed) : closed;
    if (settled !== snapshot) {
      persist(settled);
      return;
    }
    const recorded = snapshot.profile.highestStageId;
    if (recorded === evolution.currentStage.id) return;
    persist({
      ...snapshot,
      profile: { ...snapshot.profile, highestStageId: evolution.currentStage.id },
    });
    if (recorded && celebration?.toStageId !== evolution.currentStage.id) {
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
  }, [isHydrated, snapshot, evolution, persist, day, visible, saving, celebration?.toStageId]);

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
    (params: GoalPlan, committed: (goal: Goal) => void, failed: () => void) => {
      approvePlan(snapshot, params, onSave ?? ((next, done) => {
        if (saveSnapshot(next)) done(next);
        else failed();
      }), (saved, goal) => {
        setSnapshot(saved);
        committed(goal);
      });
    },
    [onSave, snapshot]
  );

  const saveInk: GoalContextValue["saveInk"] = (ink, darkMode, done) => {
    if (!validInk(ink) || saving) return done(false);
    const next = { ...snapshot, ink, darkMode };
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      done(saved.ink === ink && saved.darkMode === darkMode);
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else done(false);
  };

  const savePartner: GoalContextValue["savePartner"] = (value, callback) => {
    if (saving) return callback(false);
    const next = { ...snapshot };
    if (value === null) delete next.partner;
    else {
      const parsed = partnerSchema.safeParse(value);
      if (!parsed.success) return callback(false);
      next.partner = parsed.data;
    }
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      callback(true);
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else callback(false);
  };

  const saveReport: GoalContextValue["saveReport"] = (start, value, callback) => {
    const next = updateWeeklyReport(snapshot, start, formatLocalDate(), value);
    if (saving || next === snapshot) return callback(false);
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      callback(true);
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else callback(false);
  };

  const changeFrequency: GoalContextValue["changeFrequency"] = (original, taskId, day, choice, report) => {
    const next = reserveFrequency(snapshot, original, taskId, day, choice);
    if (next === snapshot || saving) return report("予定や日付が変わりました。もう一度確認してください。");
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      report(choice === "cancel" ? "予約を取り消しました。" : "頻度の変更を予約しました。");
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else report("端末に保存できませんでした。");
  };

  const approveReview: GoalContextValue["approveReview"] = (original, taskId, day, suggestion, report) => {
    const next = applyReview(snapshot, original, taskId, day, suggestion);
    if (next === snapshot || saving) return report("記録や日付を確認して、もう一度見直してください。");
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      report("新しい評価を保存しました。");
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else report("端末に保存できませんでした。空き容量を確認してください。");
  };

  const followUp: GoalContextValue["followUp"] = (id, selection, day, done) => {
    const now = new Date();
    if (saving || formatLocalDate(now) !== day) return done(false);
    const next = continueGoal(snapshot, id, selection, now, () => createId("task"));
    if (next === snapshot) return done(false);
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      done(true);
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else done(false);
  };

  const completeGoal: GoalContextValue["completeGoal"] = (goal, size, done) => {
    const next = finishGoal(snapshot, goal, size, !onSave, new Date().toISOString());
    if (next === snapshot || saving) return done(null);
    const committed = (saved: AppDataSnapshot) => {
      setSnapshot(saved);
      done(saved);
    };
    if (onSave) onSave(next, committed);
    else if (saveSnapshot(next)) committed(next);
    else done(null);
  };

  const updateGoal = useCallback(
    (
      goalId: string,
      patch: GoalPatch
    ) => {
      const now = new Date().toISOString();
      const next: AppDataSnapshot = {
        ...snapshot,
        goals: snapshot.goals.map((g) =>
          g.id === goalId ? { ...g, ...patch, updatedAt: now,
            ...(!g.rewardSize && (g.status === "completed" || g.archivedFrom === "completed") ? { rewardExcluded:true } : {}) } : g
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
      goalId: string | null;
      conditionTags?: Task["conditionTags"];
      schedule?: Task["schedule"]; target?: Task["target"];
      milestoneId?: string | null;
      title: string;
      description?: string;
      frequencyType: TaskFrequencyType;
      dueDate?: string | null;
      evaluation?: TaskEvaluation;
    }) => {
      if (params.goalId === null ? params.milestoneId : !canAssignTask(snapshot, params.goalId, params.milestoneId)) return;
      const now = new Date().toISOString();
      const newTask: Task = {
        id: createId("task"),
        goalId: params.goalId,
        kind: params.goalId === null ? "habit" : "goal",
        conditionTags: params.conditionTags,
        schedule: params.schedule,
        target: params.target,
        milestoneId: params.milestoneId ?? null,
        userId: snapshot.profile.id,
        title: params.title.trim(),
        description: params.description?.trim() ?? "",
        frequencyType: params.frequencyType,
        dueDate: params.dueDate ?? null,
        ...evaluatedFields(params.evaluation ?? defaultEvaluation),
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
          | "conditionTags" | "target" | "schedule" | "frequencyType"
          | "dueDate"
          | "evaluation"
          | "isActive"
        >
      >
    ) => {
      const task = snapshot.tasks.find(t => t.id === taskId);
      if (!task || (task.kind === "habit" ? patch.milestoneId : !task.goalId || !canAssignTask(snapshot, task.goalId, patch.milestoneId))) return;
      const now = new Date().toISOString();
      const scheduleKey = (rule: Task["schedule"]) => JSON.stringify([
        rule?.start ?? formatLocalDate(new Date(task.createdAt)), rule?.end,
        rule?.weekdays, rule?.monthDay, rule?.interval, rule?.weeklyCount, rule?.labels,
      ]);
      const changedSchedule = (patch.frequencyType && task.frequencyType !== patch.frequencyType) ||
        ("schedule" in patch && scheduleKey(patch.schedule) !== scheduleKey(task.schedule));
      const next: AppDataSnapshot = {
        ...snapshot,
        tasks: snapshot.tasks.map((t) =>
          t.id === taskId ? { ...t, ...patch,
            ...(changedSchedule && { pendingFrequency: undefined, frequencyHistory: undefined }),
            ...(patch.evaluation && evaluatedFields(patch.evaluation)), updatedAt: now } : t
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
        tasks: snapshot.tasks.map(t => t.id === taskId ? { ...t, isActive: false, deletedAt: new Date().toISOString() } : t),
      };
      persist(next);
    },
    [persist, snapshot]
  );

  function changeException(id: string, key: string, date: string, reason: "rest" | "skip" | null) {
    const next = setException(snapshot, id, key, date, reason);
    if (next !== snapshot) persist(next);
  }

  function toggleTaskComplete(taskId: string, key: string) {
    const task = snapshot.tasks.find(t => t.id === taskId);
    const slot = task && scheduledSlots(task).find(s => s.key === key);
    if (!task) return;
    const log = snapshot.taskLogs.find(l => l.taskId === taskId && l.periodKey === key);
    if (!log && !slot) return;
    if (log && !canUndo(log, new Date())) {
      window.alert("完了の取り消しは記録した当日中のみ可能です。");
      return;
    }
    setRequest({ task, key, label: log?.slotLabel ?? slot?.label ?? "", logId: log?.id, day: formatLocalDate(), operationId: createId("op") });
  }

  function confirmTask(actual?: number) {
    setRequest(undefined);
    if (!request || request.day !== formatLocalDate()) {
      window.alert("日付が変わりました。今日の予定を確認してください。");
      return;
    }
    const prevProgress = calculateLevelProgress(snapshot.profile.totalExp);
    const prevStage = calculateEvolutionProgress(snapshot).currentStage;
    const command: TaskRecordCommand = {
      taskId: request.task.id, key: request.key, day: request.day,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      action: request.logId ? "undo" : "complete", operationId: request.operationId, logId: request.logId, actual,
    };
    const committed = (nextSnapshot: AppDataSnapshot) => {
      setSnapshot(nextSnapshot);
      const log = nextSnapshot.expLogs.find(l => l.operationId === command.operationId);
      if (!log) return;
      const completedNow = command.action === "complete";
      const start = nextSnapshot.expLogs.indexOf(log);
      const additions = nextSnapshot.expLogs.slice(0, start);
      const bonuses = additions.every(l => l.sourceType === "bonus") ? additions : [];
      const expDelta = log.expDelta + bonuses.reduce((total, l) => total + l.expDelta, 0);
      const coinDelta = (log.coinDelta ?? 0) + bonuses.reduce((total, l) => total + (l.coinDelta ?? 0), 0);
      const hundred = bonuses.some(l => l.hundredDays);
      const rewardText = " +" + expDelta + " EXP" + (coinDelta ? " +" + coinDelta + " Coin" : "");
      const coinText = rewardText + (hundred ? " · 100日連続達成！" : "");
      const nextStage = calculateEvolutionProgress(nextSnapshot).currentStage;
      if (!completedNow) setCelebration(null);

      if (completedNow) {
        const nextProgress = calculateLevelProgress(nextSnapshot.profile.totalExp);
        if (nextStage.stageNumber > prevStage.stageNumber) {
          setCelebration({
            id: Date.now(),
            type: "evolution",
            message: `進化しました！「${nextStage.name}」になりました！` + coinText,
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
            message: `レベルアップ！ Lv.${nextProgress.level} に到達しました！` + coinText,
            expGained: expDelta,
            newLevel: nextProgress.level,
          });
        } else {
          setCelebration({
            id: Date.now(),
            type: "task_complete",
            message: "タスク達成！" + coinText,
            expGained: expDelta,
          });
        }
      }
    };
    if (onRecord) return onRecord(command, committed);
    const { nextSnapshot } = toggleTaskCompletionInSnapshot(snapshot, command.taskId, new Date(), command.key, command);
    if (nextSnapshot === snapshot) return;
    nextSnapshot.profile.highestStageId = calculateEvolutionProgress(nextSnapshot).currentStage.id;
    if (saveSnapshot(nextSnapshot)) committed(nextSnapshot);
    else window.alert("保存できませんでした。端末の空き容量を確認してください。");
  }

  const resetAllData = useCallback(() => {
    if (initial) return;
    const fresh = resetSnapshot();
    setSnapshot(fresh);
    setCelebration(null);
  }, [initial]);

  // Refresh consumers on the local day boundary, including after waking a sleeping tab.

  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      setVisible(!document.hidden);
      setDay(formatLocalDate(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime() + 50);
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const value: GoalContextValue = {
    changeShopItem: onShopItem ? request => onShopItem(request, snapshot, setSnapshot) : undefined,
    snapshot,
    isHydrated,
    progress,
    evolution,
    celebration,
    dismissCelebration,
    updateAvatarAndProfile,
    saveInk,
    savePartner,
    saveReport,
    changeFrequency,
    approveReview,
    saveGoalPlan,
    editMilestone,
    followUp,
    completeGoal,
    updateGoal,
    deleteGoal,
    addTask,
    updateTask,
    deleteTask,
    changeException,
    toggleTaskComplete,
    resetAllData,
  };

  return <GoalContext.Provider value={value}>{children}
    {request && <CompletionDialog task={request.task} label={request.label}
      log={snapshot.taskLogs.find(l => l.id === request.logId)}
      onCancel={() => setRequest(undefined)} onConfirm={confirmTask}/>}
  </GoalContext.Provider>;
}

export function useGoalStore(): GoalContextValue {
  const ctx = useContext(GoalContext);
  if (!ctx) {
    throw new Error("useGoalStore must be used within a GoalProvider");
  }
  return ctx;
}
