"use client";

import { conditionBand } from "@/domain/progression/conditions";
import { streakLabel } from "@/domain/progression/streak";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Circle,
  Edit3,
  Plus,
  Trash2,
} from "lucide-react";
import { PlanReview } from "@/components/goals/PlanReview";
import { GoalFields } from "@/components/goals/GoalFields";
import { MilestoneList } from "@/components/goals/MilestoneList";
import { priorities, statuses } from "@/domain/goals/management";
import type { Task, GoalPriority } from "@/domain/types";
import {
  scheduleLabel, scheduledSlots, slotProgress, overdue,
  isTaskCompletedInCurrentPeriod,
} from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { TaskFormModal } from "@/components/tasks/TaskFormModal";

export function GoalDetailPage({ provider }: { provider: "gemini" | "openai" | null }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const {
    snapshot,
    isHydrated,
    updateGoal,
    deleteGoal,
    addTask,
    updateTask,
    deleteTask,
    toggleTaskComplete,
  } = useGoalStore();

  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [priority, setPriority] = useState<GoalPriority>("normal");
  const [criterion, setCriterion] = useState("");
  const [editDeadline, setEditDeadline] = useState("");

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const goal = useMemo(
    () => snapshot.goals.find((g) => g.id === params.id),
    [params.id, snapshot.goals]
  );

  const milestones = useMemo(
    () =>
      snapshot.milestones
        .filter((m) => m.goalId === params.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [params.id, snapshot.milestones]
  );

  const tasks = useMemo(
    () => snapshot.tasks.filter((t) => t.goalId === params.id && !t.deletedAt),
    [params.id, snapshot.tasks]
  );

  if (!isHydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
        読み込み中...
      </div>
    );
  }

  if (!goal || goal.deletedAt) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-bold text-slate-800">
          目標が見つかりませんでした
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
        >
          ホームに戻る
        </Link>
      </div>
    );
  }

  const active = goal.status === "active";
  const isCompleted = goal.status === "completed";
  const { done: completedCount, total } = slotProgress(tasks, snapshot.taskLogs);
  const progressRate = total ? Math.round(100 * completedCount / total) : 0;

  const startEditGoal = () => {
    setPriority(goal.priority ?? "normal");
    setCriterion(goal.criterion ?? "");
    setEditTitle(goal.title);
    setEditDescription(goal.description);
    setEditDeadline(goal.deadline ?? "");
    setIsEditingGoal(true);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) return;
    updateGoal(goal.id, {
      title: editTitle.trim(),
      priority, criterion: criterion.trim() || undefined,
      description: editDescription.trim(),
      deadline: editDeadline || null,
    });
    setIsEditingGoal(false);
  };

  const handleDeleteGoal = () => {
    if (window.confirm("この目標とタスクを一覧から削除しますか？ 記録は保持されますが、画面からは復元できません。")) {
      deleteGoal(goal.id);
      router.push("/");
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          ホームに戻る
        </Link>
      </div>

      {/* 目標ヘッダー */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        {isEditingGoal ? (
          <form onSubmit={handleSaveGoal} className="space-y-4">
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-lg font-bold focus:border-indigo-500 focus:outline-none"
            />
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="目標のメモ"
              className="w-full rounded-xl border border-slate-200 px-4 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <GoalFields priority={priority} criterion={criterion} onPriority={setPriority} onCriterion={setCriterion} />
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-600">
                期限:
              </label>
              <input
                type="date"
                value={editDeadline}
                onChange={(e) => setEditDeadline(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                保存
              </button>
              <button
                type="button"
                onClick={() => setIsEditingGoal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
              >
                キャンセル
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-indigo-700">{statuses[goal.status]} · 優先度 {priorities[goal.priority ?? "normal"]}</p>
                <h1 className="text-2xl font-bold text-slate-900">{goal.title}</h1>
                <p className="mt-2 break-words text-sm text-slate-700">達成条件：{goal.criterion || goal.title}</p>
                {goal.description && (
                  <p className="mt-1.5 text-sm text-slate-600">{goal.description}</p>
                )}
                {goal.deadline && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Calendar className="h-3.5 w-3.5" />
                    目標期限: {goal.deadline}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={startEditGoal}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  編集
                </button>
                <button
                  type="button"
                  onClick={handleDeleteGoal}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  削除
                </button>
              </div>
            </div>

            {active && snapshot.conditionState?.goalConditions[goal.id] !== undefined && (
              <p className="mt-3 text-sm font-semibold text-teal-800">
                この目標のコンディション {snapshot.conditionState.goalConditions[goal.id]} / 100 · {conditionBand(snapshot.conditionState.goalConditions[goal.id]).label}
              </p>
            )}
            {isCompleted ? (
              <p className="mt-5 text-sm font-bold text-emerald-700">達成済み</p>
            ) : (
              <div className="mt-5 flex items-center gap-3">
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${progressRate}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-slate-700">
                  実施枠 {completedCount}/{total} ({progressRate}%)
                </span>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {goal.status !== "archived" && goal.status !== "paused" && (
                <button onClick={() => {
                  if (isCompleted || window.confirm(`この目標の達成条件を満たしましたか？\n${goal.criterion || goal.title}`))
                    updateGoal(goal.id, { status: isCompleted ? "active" : "completed" });
                }} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
                  {isCompleted ? "目標を再開する" : "目標を達成済みにする"}
                </button>
              )}
              {(active || goal.status === "paused") && (
                <button className="rounded-xl border px-3 py-2 text-sm" onClick={() =>
                  updateGoal(goal.id, { status: active ? "paused" : "active" })}>
                  {active ? "一時停止" : "再開する"}
                </button>
              )}
              <button className="rounded-xl border px-3 py-2 text-sm" onClick={() => {
                if (goal.status === "archived") {
                  updateGoal(goal.id, { status: goal.archivedFrom ?? "active", archivedFrom: undefined });
                } else {
                  updateGoal(goal.id, { status: "archived", archivedFrom: goal.status });
                  router.push("/goals");
                }
              }}>{goal.status === "archived" ? "アーカイブから戻す" : "アーカイブ"}</button>
              <p className="w-full text-xs text-slate-500">
                {active ? "達成・停止・アーカイブ後も記録とEXPは残ります。" : "進行中に戻すとタスクを編集・記録できます。"}
              </p>
            </div>
          </div>
        )}
      </section>

      {active && !isEditingGoal && <PlanReview key={goal.id} goalId={goal.id} provider={provider} />}

      <MilestoneList key={goal.id + goal.status} items={milestones} goalId={goal.id} disabled={!active} />

      {/* タスク一覧＆CRUD */}
      <fieldset disabled={!active} className="min-w-0 disabled:[&_button]:opacity-60 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">登録タスク一覧</h2>
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setIsTaskModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            タスクを追加
          </button>
        </div>

        {tasks.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
            まだタスクがありません。
          </p>
        ) : (
          <ul className="space-y-2.5">
            {tasks.map((task) => {
              const slots = scheduledSlots(task);
              const completed = isTaskCompletedInCurrentPeriod(
                task,
                snapshot.taskLogs
              );
              return (
                <li
                  key={task.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                    completed
                      ? "border-emerald-200 bg-emerald-50/60"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={completed}
                    disabled={!active || slots.length !== 1} onClick={() => toggleTaskComplete(task.id, slots[0].key)}
                    className="flex flex-1 items-start gap-3 text-left"
                  >
                    {completed ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          completed ? "text-slate-500 line-through" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </p>
                      <span className="text-xs text-teal-700">{streakLabel(snapshot.streakState, "task", task.id)}</span>
                      {task.milestoneId && <p className="text-xs text-indigo-700">
                        {milestones.find(m => m.id === task.milestoneId)?.title}
                      </p>}
                      {task.description && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                          {scheduleLabel(task)}
                        </span>
                        <span className="font-semibold text-indigo-600">
                          +{task.expReward} EXP
                        </span>
                        {task.dueDate && <span>{overdue(task, snapshot.taskLogs) ? "期限超過" : "期限"} {task.dueDate}</span>}
                      </div>
                    </div>
                  </button>

                  {!slots.length && <span className="text-xs text-slate-500">今日の予定なし</span>}
                  {slots.length > 1 && <div className="flex max-w-[35%] flex-wrap gap-1">
                    {slots.map(slot => <button key={slot.key} disabled={!active}
                      aria-pressed={snapshot.taskLogs.some(l => l.taskId === task.id && l.periodKey === slot.key)}
                      className="rounded-lg bg-slate-100 p-2 text-xs aria-pressed:bg-emerald-600 aria-pressed:text-white"
                      onClick={() => toggleTaskComplete(task.id, slot.key)}>{slot.label}</button>)}
                  </div>}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTask(task);
                        setIsTaskModalOpen(true);
                      }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label="タスクを編集"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (window.confirm("タスクを削除しますか？ 過去の記録は残ります。")) deleteTask(task.id); }}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="タスクを削除"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {isTaskModalOpen && (
        <TaskFormModal
          milestones={milestones}
          initialTask={editingTask}
          onSubmit={(values) => {
            if (editingTask) {
              updateTask(editingTask.id, values);
            } else {
              addTask({
                goalId: goal.id,
                ...values,
              });
            }
          }}
          onClose={() => {
            setIsTaskModalOpen(false);
            setEditingTask(null);
          }}
        />
      )}
    </div>
  );
}
