"use client";

import { countStreakDays } from "@/domain/avatar/cheer";
import { streakLabel } from "@/domain/progression/streak";


import { useState } from "react";
import Link from "next/link";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { TaskFormModal } from "@/components/tasks/TaskFormModal";
import { formatLocalDate, overdue, isTaskForToday, scheduledSlots, scheduleLabel } from "@/domain/tasks/schedule";
import type { Task } from "@/domain/types";

export default function HabitsPage() {
  const { snapshot, isHydrated, addTask, updateTask, deleteTask, toggleTaskComplete } = useGoalStore();
  const [edit, setEdit] = useState<Task | null | undefined>();
  const [history, setHistory] = useState(false);
  if (!isHydrated) return <p>読み込み中…</p>;
  const habits = snapshot.tasks.filter(t => t.kind === "habit");
  const visible = habits.filter(t => !t.deletedAt);
  const titles = new Map(habits.map(t => [t.id, t.title]));
  const logs = snapshot.taskLogs.filter(l => titles.has(l.taskId));
  const button = "min-h-11 rounded-xl bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 aria-pressed:bg-indigo-600 aria-pressed:text-white";
  return <section className="mx-auto max-w-3xl space-y-5">
    <Link className="text-sm text-indigo-700" href="/">← ホーム</Link>
    <header className="flex items-center justify-between">
      <h1 className="text-2xl font-bold">日常習慣</h1>
      <button className={button} onClick={() => setEdit(null)}>＋ 習慣を追加</button>
    </header>
    <div className="flex gap-2">
      <button className={button} aria-pressed={!history} onClick={() => setHistory(false)}>習慣一覧</button>
      <button className={button} aria-pressed={history} onClick={() => setHistory(true)}>達成履歴</button>
    </div>
    {history ? <ul className="divide-y divide-slate-100 rounded-2xl bg-white p-4">
      {!logs.length && <li>まだ達成記録がありません。</li>}
      {logs.map(l => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={l.id}>
        <span>{formatLocalDate(new Date(l.completedAt))}　{titles.get(l.taskId)} {l.slotLabel} {l.target && l.actual !== undefined && String(l.actual) + l.target.unit}</span>
        <span className="font-bold text-indigo-700">+{l.expEarned} EXP</span>
      </li>)}
    </ul> : <>
      {!visible.length && <p className="rounded-2xl bg-white p-6">目標を設定せずに、毎日の散歩や読書を記録できます。</p>}
      {visible.map(t => {
        const slots = isTaskForToday(t, logs) ? scheduledSlots(t) : [];
        return <article key={t.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="break-words text-lg font-bold">{t.title}</h2>
          {t.origin && snapshot.goals.some(g => g.id === t.origin?.goalId && !g.deletedAt && g.userId === snapshot.profile.id) &&
            <Link href={`/goals/${encodeURIComponent(t.origin.goalId)}`} className="block text-sm text-indigo-700">引き継ぎ元の目標を見る →</Link>}
          <p className="text-sm text-slate-600">{scheduleLabel(t)}　{t.schedule && t.schedule.start + " 〜 " + (t.schedule.end ?? "")}{t.dueDate && (overdue(t, logs) ? "期限超過 " : "期限 ") + t.dueDate}</p>
          <p className="text-xs text-teal-700">{snapshot.streakState ? streakLabel(snapshot.streakState, "task", t.id) : "連続記録 " + countStreakDays(logs.filter(l => l.taskId === t.id)) + "日（記録した日数）"}</p>
          {t.description && <p className="text-sm">{t.description}</p>}
          <div className="flex flex-wrap gap-2">
            {!slots.length && <span className="text-sm text-slate-500">{t.isActive ? "今日の予定なし" : "一時停止中"}</span>}
            {slots.map(slot => {
              const done = logs.some(l => l.taskId === t.id && l.periodKey === slot.key);
              return <button className={button} key={slot.key} aria-pressed={done}
                onClick={() => toggleTaskComplete(t.id, slot.key)}>{slot.label} {done ? "✓ 完了済み" : "完了する"}</button>;
            })}
          </div>
          <div className="flex flex-wrap gap-5 [&_button]:min-h-11 border-t border-slate-100 pt-3 text-sm text-slate-600">
            <button onClick={() => setEdit(t)}>編集</button>
            <button onClick={() => updateTask(t.id, { isActive: !t.isActive })}>{t.isActive ? "一時停止" : "再開"}</button>
            <button className="text-rose-700" onClick={() => {
              if (window.confirm("習慣を削除しますか？ 達成履歴は残ります。")) deleteTask(t.id);
            }}>削除</button>
          </div>
        </article>;
      })}
    </>}
    {edit !== undefined && <TaskFormModal habit initialTask={edit} onClose={() => setEdit(undefined)}
      onSubmit={values => edit ? updateTask(edit.id, values) : addTask({ ...values, goalId: null })}/>}
  </section>;
}
