"use client";

import { avatarDemo } from "@/lib/storage/localRepository";
import { localDemo } from "@/lib/supabase/client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
  ChevronRight,
} from "lucide-react";
import { PROGRESSION_CONFIG } from "@/domain/progression/rules";
import {
  FREQUENCY_LABELS,
  isTaskCompletedInCurrentPeriod,
  isTaskForToday,
} from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { AvatarCompanion } from "@/components/avatar/AvatarCompanion";
import { AvatarNameEditor } from "@/components/avatar/AvatarNameEditor";
import { useHasAvatarImages } from "@/components/avatar/MainAvatarView";
import { AvatarViewSwitcher } from "@/components/room/AvatarViewSwitcher";
import { AvatarRefreshNotice } from "@/components/avatar/AvatarRefreshNotice";
import { AvatarCustomizerModal } from "@/components/avatar/AvatarCustomizerModal";

export default function HomePage() {
  const {
    snapshot,
    isHydrated,
    progress,
    evolution,
    celebration,
    dismissCelebration,
    updateAvatarAndProfile,
    toggleTaskComplete,
    resetAllData,
  } = useGoalStore();

  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const hasAvatarImages = useHasAvatarImages();

  const goalMap = useMemo(() => {
    return new Map(snapshot.goals.map((g) => [g.id, g]));
  }, [snapshot.goals]);

  const todaysTasks = useMemo(() => {
    return snapshot.tasks.filter((task) =>
      goalMap.get(task.goalId)?.status === "active" && isTaskForToday(task, snapshot.taskLogs)
    );
  }, [goalMap, snapshot.tasks, snapshot.taskLogs]);

  const completedTodayCount = useMemo(() => {
    return todaysTasks.filter((t) =>
      isTaskCompletedInCurrentPeriod(t, snapshot.taskLogs)
    ).length;
  }, [todaysTasks, snapshot.taskLogs]);

  if (!isHydrated) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {avatarDemo && (
        <aside className="rounded-2xl bg-indigo-50 px-5 py-3 text-sm text-indigo-950">
          <strong>アバター動作確認用 · 合計 {progress.totalExp} EXP</strong>
          <p>旧仕様デモでは目標達成率が25・50・80%に達すると進化します。目標一覧の「初期データに戻す」でやり直せます。</p>
        </aside>
      )}
      {/* タスク達成・レベルアップ・進化通知バナー */}
      {celebration && (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3.5 text-white shadow-md">
          <div className="flex items-center gap-3">
            <Trophy className="h-5 w-5 shrink-0 text-amber-300" />
            <p className="text-sm font-bold sm:text-base">{celebration.message}</p>
          </div>
          <button
            type="button"
            onClick={dismissCelebration}
            className="rounded-lg bg-white/15 px-3 py-1 text-xs font-semibold hover:bg-white/25"
          >
            閉じる
          </button>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
        {/* 左カラム：3Dアバター＆成長ステータス */}
        <section className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="relative bg-gradient-to-b from-indigo-50 via-slate-50 to-white px-5 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                    Stage {progress.currentStage.stageNumber} ·{" "}
                    {progress.currentStage.name}
                  </span>
                  <AvatarNameEditor className="mt-1.5" />
                </div>

                {hasAvatarImages ? (
                  // AI画像の見た目（肌・髪の色・メガネ）は理想の姿の設定画面で変えて作り直す
                  <Link
                    href="/avatar/ideal#appearance"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    <Palette className="h-3.5 w-3.5 text-indigo-600" />
                    見た目を変える
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCustomizerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    <Palette className="h-3.5 w-3.5 text-indigo-600" />
                    見た目を変える
                  </button>
                )}
              </div>

              <AvatarViewSwitcher
                avatarConfig={snapshot.profile.avatarConfig}
                stage={progress.currentStage}
                celebrationTrigger={celebration?.id ?? 0}
              >
                <AvatarCompanion className="left-0 top-2" />
              </AvatarViewSwitcher>
              <AvatarRefreshNotice className="mb-4" />
            </div>

            <div className="space-y-4 border-t border-slate-100 p-5">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    現在レベル
                  </p>
                  <p className="text-2xl font-extrabold text-slate-900">
                    Lv.{progress.level}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-500">
                    次のレベルまで
                  </p>
                  <p className="text-sm font-bold text-indigo-600">
                    {progress.currentLevelExp} / {progress.expRequiredForNextLevel} EXP
                  </p>
                </div>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                <p className="font-semibold text-slate-800">
                  {progress.currentStage.title}
                </p>
                <p className="mt-0.5">{progress.currentStage.description}</p>
                {progress.nextStage && (
                  <p className="mt-1.5 font-medium text-indigo-600">
                    目標達成率 {Math.floor(evolution.achievementRate)}%：次の進化「{progress.nextStage.name}」まであと{" "}
                    {Math.max(1, Math.ceil(progress.nextStage.minAchievementRate - evolution.achievementRate))}%！
                  </p>
                )}
              </div>

              {/* 進化段階ロードマップ */}
              <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5 pt-1 sm:grid-cols-4">
                {PROGRESSION_CONFIG.evolutionStages.map((s) => {
                  const unlocked = s.stageNumber <= progress.currentStage.stageNumber;
                  return (
                    <div
                      key={s.id}
                      className={`rounded-lg border px-1.5 py-1.5 text-center text-[11px] ${
                        unlocked
                          ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800"
                          : "border-slate-100 bg-slate-50 text-slate-400"
                      }`}
                    >
                      <div>{s.minAchievementRate}%+</div>
                      <div className="whitespace-nowrap">{s.name}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 右カラム：今日のタスク＆目標一覧 */}
        <section className="space-y-6 lg:col-span-7">
          {/* 今日取り組むべきタスク */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  今日やること
                </h2>
                <p className="text-xs text-slate-500">
                  できたタスクをタップして経験値を獲得しよう（{completedTodayCount} /{" "}
                  {todaysTasks.length} 完了）
                </p>
              </div>
              <Link
                href="/goals/new"
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                目標を追加
              </Link>
            </div>

            {todaysTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                <Sparkles className="mx-auto h-8 w-8 text-indigo-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  今日のタスクはまだありません
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  新しい目標を作成するか、目標一覧からタスクを確認できます。
                </p>
                <Link
                  href="/goals/new"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  AIで目標を立てる
                </Link>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {todaysTasks.map((task) => {
                  const completed = isTaskCompletedInCurrentPeriod(
                    task,
                    snapshot.taskLogs
                  );
                  const parentGoal = goalMap.get(task.goalId);

                  return (
                    <li key={task.id}>
                      <button
                        type="button"
                        aria-pressed={completed}
                        onClick={() => toggleTaskComplete(task.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                          completed
                            ? "border-emerald-200 bg-emerald-50/70"
                            : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {completed ? (
                            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                          )}
                          <div>
                            <p
                              className={`text-sm font-semibold ${
                                completed
                                  ? "text-slate-500 line-through"
                                  : "text-slate-900"
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                                {FREQUENCY_LABELS[task.frequencyType]}
                              </span>
                              {parentGoal && (
                                <span className="truncate max-w-[200px]">
                                  目標: {parentGoal.title}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                            completed
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          +{task.expReward} EXP
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* 目標一覧 */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="h-5 w-5 text-indigo-600" />
                <h2 className="text-lg font-bold text-slate-900">目標一覧</h2>
              </div>
              {localDemo && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("このデモのタスクとアバター設定を初期状態に戻しますか？")) resetAllData();
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"
                  title="デモデータを初期状態に戻す"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  初期データに戻す
                </button>
              )}
            </div>

            {snapshot.goals.length === 0 ? (
              <p className="text-sm text-slate-500">
                登録されている目標はまだありません。右上の「AIで目標を作る」から追加できます。
              </p>
            ) : (
              <div className="space-y-3">
                {snapshot.goals.map((goal) => {
                  const goalTasks = snapshot.tasks.filter(
                    (t) => t.goalId === goal.id && t.isActive
                  );
                  const doneCount = goalTasks.filter((t) =>
                    isTaskCompletedInCurrentPeriod(t, snapshot.taskLogs)
                  ).length;
                  const rate =
                    goalTasks.length > 0
                      ? Math.round((doneCount / goalTasks.length) * 100)
                      : 0;

                  return (
                    <Link
                      key={goal.id}
                      href={`/goals/${goal.id}`}
                      className="block rounded-2xl border border-slate-200 p-4 transition hover:border-indigo-300 hover:bg-slate-50/70"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-slate-900">{goal.title}</h3>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </div>
                      {goal.description && (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                          {goal.description}
                        </p>
                      )}
                      {goal.status === "completed" ? (
                        <span className="mt-3 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                          達成済み
                        </span>
                      ) : (
                        <div className="mt-3 flex items-center gap-3">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${rate}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-600">
                            {doneCount}/{goalTasks.length} タスク ({rate}%)
                          </span>
                        </div>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {isCustomizerOpen && (
        <AvatarCustomizerModal
          initialName={snapshot.profile.displayName}
          initialConfig={snapshot.profile.avatarConfig}
          stage={progress.currentStage}
          onSave={(displayName, avatarConfig) =>
            updateAvatarAndProfile({ displayName, avatarConfig })
          }
          onClose={() => setIsCustomizerOpen(false)}
        />
      )}
    </div>
  );
}
