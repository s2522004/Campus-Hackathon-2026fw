"use client";

import { streakLabel } from "@/domain/progression/streak";
import { canUndo } from "@/domain/tasks/records";
import { ConditionPanel } from "@/components/goals/ConditionPanel";
import { GoalList } from "@/components/goals/GoalList";
import { priorityRank } from "@/domain/goals/management";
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
} from "lucide-react";
import { PROGRESSION_CONFIG } from "@/domain/progression/rules";
import {
  scheduleLabel, slotProgress, formatLocalDate, overdue, plannedSlots,
  isTaskForToday,
} from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { partnerView } from "@/domain/avatar/partner";
import { AvatarCompanion } from "@/components/avatar/AvatarCompanion";
import { AvatarNameEditor } from "@/components/avatar/AvatarNameEditor";
import { useHasAvatarImages } from "@/components/avatar/MainAvatarView";
import { AvatarViewSwitcher } from "@/components/room/AvatarViewSwitcher";
import { useAvatarCelebrationTrigger } from "@/lib/avatar/useAvatarReaction";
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
    toggleTaskComplete, changeException,
    resetAllData,
  } = useGoalStore();

  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const hasAvatarImages = useHasAvatarImages();
  // アバターが跳ねるきっかけ（タスク達成など。アバター連携のイベントも含む）
  const avatarCelebration = useAvatarCelebrationTrigger();

  const goalMap = useMemo(() => {
    return new Map(snapshot.goals.map((g) => [g.id, g]));
  }, [snapshot.goals]);

  const today = formatLocalDate();
  const streak = snapshot.streakState;
  const exceptions = snapshot.tasks.flatMap(task => (task.exceptions ?? [])
    .filter(e => e.day === today && (task.kind === "habit" || goalMap.get(task.goalId ?? "")?.status === "active"))
    .flatMap(e => plannedSlots(task).filter(slot => slot.key === e.key).map(slot => ({ task, slot, reason: e.reason }))));
  const undoable = snapshot.taskLogs.filter(log => canUndo(log, new Date()) && snapshot.tasks.some(t => t.id === log.taskId));
  const scheduled = snapshot.tasks.filter(task =>
    (task.kind === "habit" || goalMap.get(task.goalId ?? "")?.status === "active") &&
    isTaskForToday(task, snapshot.taskLogs)
  ).sort((a,b) => priorityRank(goalMap.get(a.goalId ?? "")?.priority) - priorityRank(goalMap.get(b.goalId ?? "")?.priority));
  const partner = partnerView(snapshot.partner);
  const { slots: todaysTasks, done: completedTodayCount } = slotProgress(scheduled, snapshot.taskLogs);

  if (!isHydrated) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <a href="#today-tasks" className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-indigo-50 px-4 py-3 text-sm font-bold text-indigo-800 lg:hidden">
        今日やることへ ↓
        <span>{todaysTasks.length ? `残り ${todaysTasks.length - completedTodayCount} 件` : "予定なし"}</span>
      </a>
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
        <section className="min-w-0 space-y-4 lg:col-span-5">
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
                celebrationTrigger={avatarCelebration}
              >
                <AvatarCompanion placement="above" />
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
                    {progress.remainingToNext === null ? "最高レベル" : "次のレベルまであと " + progress.remainingToNext + " EXP"}
                  </p>
                  <p className="text-sm font-bold text-indigo-600">
                    {progress.nextLevelExp === null ? "MAX · 累計 " + progress.totalExp + " EXP" : progress.currentLevelExp + " / " + progress.nextLevelExp + " EXP"}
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
          {snapshot.conditionState && <ConditionPanel state={snapshot.conditionState}/>}
        </section>

        {/* 右カラム：今日のタスク＆目標一覧 */}
        <section className="min-w-0 space-y-6 lg:col-span-7">
          {streak && <section className="rounded-3xl border border-teal-200 bg-teal-50 p-5 text-teal-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">全体の連続記録</h2>
              <span className="text-sm font-semibold">{streakLabel(streak, "user", "all") || "連続 0日"}</span>
            </div>
            <p className="mt-3 text-sm font-semibold">
              {streak.required === 0 ? "今日指定の予定はありません" :
                streak.done === streak.required ? "全予定達成！ +30 EXP・+10 Coin" :
                  "今日指定の予定 " + streak.done + " / " + streak.required + " 件 · 全達成で30 EXP・10 Coin"}
            </p>
            <p className="mt-1 text-xs leading-5">{streak.day} の集計です。週内自由枠と休息・スキップは全達成の対象外です。単発は期限日のみ対象です。</p>
          </section>}
          {/* 今日取り組むべきタスク */}
          <div id="today-tasks" tabIndex={-1} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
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

            <Link href="/coach" className="mb-3 block rounded-xl bg-indigo-50 p-3 text-sm font-semibold text-indigo-800">
              {partner ? <><span className="block break-words">{partner.icon} {partner.name}に相談する →</span>
                <span className="mt-1 block font-normal">{completedTodayCount ? partner.voice.praise : partner.voice.greeting}</span></>
                : "パートナーに相談する →"}
            </Link>
            <Link href="/habits" className="mb-4 block rounded-xl bg-teal-50 p-3 text-sm font-semibold text-teal-800">日常習慣の登録・管理と達成履歴 →</Link>
            {exceptions.length > 0 && <section className="mb-4 rounded-xl bg-slate-50 p-3 text-sm">
              <h3 className="font-semibold">今日お休みする予定</h3>
              {exceptions.map(({ task, slot, reason }) => <div className="mt-2 flex items-center justify-between gap-2" key={task.id + slot.key}>
                <span className="min-w-0 [overflow-wrap:anywhere]">{reason === "rest" ? "休息" : "スキップ"} · {task.title} {slot.label}</span>
                <button className="shrink-0 p-2 font-semibold text-indigo-700" onClick={() => changeException(task.id, slot.key, today, null)}>戻す</button>
              </div>)}
            </section>}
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
                  目標を立てる
                </Link>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {todaysTasks.map(({ task, slot, completed }) => {
                  const parentGoal = goalMap.get(task.goalId ?? "");

                  return (
                    <li key={task.id + ":" + slot.key}>
                      <button
                        type="button"
                        aria-pressed={completed}
                        onClick={() => toggleTaskComplete(task.id, slot.key)}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                          completed
                            ? "border-emerald-200 bg-emerald-50/70"
                            : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30"
                        }`}
                      >
                        <div className="flex min-w-0 items-start gap-2">
                          {completed ? (
                            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                          )}
                          <div className="min-w-0 [overflow-wrap:anywhere]">
                            <p
                              className={`text-sm font-semibold ${
                                completed
                                  ? "text-slate-500 line-through"
                                  : "text-slate-900"
                              }`}
                            >
                              {task.title}
                              {overdue(task, snapshot.taskLogs) && <span className="ml-2 text-xs text-amber-800">期限超過 · {task.dueDate}</span>}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                                {task.kind === "habit" && "習慣 · "}{scheduleLabel(task)} {slot.label}
                              </span>
                              {parentGoal && (
                                <span className="truncate max-w-full">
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
                          +{snapshot.expLogs.find(l => l.sourceId === task.id && l.periodKey === slot.key && l.sourceType === "task_complete")?.expDelta ?? task.expReward} EXP
                        </span>
                      </button>
                      {!completed && <div className="flex justify-end gap-3 px-2 text-xs text-slate-600">
                        <button className="min-h-11 px-2" onClick={() => changeException(task.id, slot.key, today, "rest")}>今日は休息</button>
                        <button className="min-h-11 px-2" onClick={() => changeException(task.id, slot.key, today, "skip")}>スキップ</button>
                      </div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {undoable.length > 0 && <details className="rounded-2xl bg-white p-5">
            <summary className="cursor-pointer font-semibold">今日の達成記録（{undoable.length}件）</summary>
            {undoable.map(log => <div key={log.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere]">{snapshot.tasks.find(t => t.id === log.taskId)?.title} {log.slotLabel}
                {log.target && <strong>　{log.actual} {log.target.unit}</strong>}　+{log.expEarned} EXP</span>
              <button className="shrink-0 p-2 text-indigo-700" onClick={() => toggleTaskComplete(log.taskId, log.periodKey)}>取り消す</button>
            </div>)}
          </details>}
          {snapshot.expLogs.some(l => l.coinDelta !== undefined) && <details className="rounded-2xl bg-white p-5">
            <summary className="cursor-pointer font-semibold">報酬・購入の履歴</summary>
            <p className="my-2 text-xs text-slate-600">レベル到達分を含みます。取り消した報酬はマイナスで表示します。</p>
            <ul className="max-h-64 divide-y divide-slate-100 overflow-auto">
              {snapshot.expLogs.filter(l => l.coinDelta !== undefined).map(l => <li key={l.id} className="py-2 text-sm">
                <div className="break-words">{formatLocalDate(new Date(l.createdAt))} · {l.sourceType === "purchase" ? "購入" : l.sourceType === "bonus" ? "ボーナス" : l.sourceType === "adjustment" ? "取消" : "達成"} · {l.note}</div>
                <span className="font-semibold text-indigo-700">{l.expDelta > 0 ? "+" : ""}{l.expDelta} EXP</span>
                <span className="ml-3 font-semibold text-amber-800">{(l.coinDelta ?? 0) > 0 ? "+" : ""}{l.coinDelta} Coin</span>
              </li>)}
            </ul>
          </details>}
          {!!snapshot.missed?.length && <details className="rounded-2xl bg-white p-5">
            <summary className="cursor-pointer font-semibold">過去の未達成記録（{snapshot.missed.length}件）</summary>
            <p className="my-2 text-xs text-slate-600">今日の予定には持ち越しません。</p>
            <ul className="max-h-64 overflow-auto text-sm">
              {snapshot.missed.slice().reverse().map(m => <li className="py-1" key={m.taskId + ":" + m.key}>{m.day}　{m.title} {m.label}</li>)}
            </ul>
          </details>}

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

            <GoalList />
            <Link href="/goals" className="mt-4 block text-center text-sm font-semibold text-indigo-700">
              目標を管理・アーカイブを確認
            </Link>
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
