"use client";

import { streakLabel } from "@/domain/progression/streak";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { orderedGoals, priorities, statuses } from "@/domain/goals/management";
import { slotProgress } from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";

export function GoalList({ archived = false }: { archived?: boolean }) {
  const { snapshot, isHydrated } = useGoalStore();
  if (!isHydrated) return <p role="status">読み込み中…</p>;
  const goals = orderedGoals(snapshot.goals, archived);
  if (!goals.length) return <p className="py-4 text-sm text-slate-500">
    {archived ? "アーカイブした目標はありません。" : "目標を追加して、最初のタスクを決めましょう。"}
  </p>;
  return <ul className="space-y-3">
    {goals.map(goal => {
      const tasks = snapshot.tasks.filter(t => t.goalId === goal.id && t.isActive);
      const { done, total } = slotProgress(tasks, snapshot.taskLogs);
      const rate = total ? Math.round(100 * done / total) : 0;
      return <li key={goal.id}>
        <Link href={`/goals/${goal.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-indigo-50 px-2 py-1 font-semibold text-indigo-700">{statuses[goal.status]}</span>
            <span className="text-teal-700">{streakLabel(snapshot.streakState, "goal", goal.id)}</span>
            <span>優先度 {priorities[goal.priority ?? "normal"]}</span>
            {goal.deadline && <span>期限 {goal.deadline}</span>}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <h3 className="min-w-0 break-words font-bold text-slate-900">{goal.title}</h3>
            <ChevronRight className="size-4 shrink-0 text-slate-400" />
          </div>
          {goal.description && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{goal.description}</p>}
          {goal.status === "active" && (total ? (
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-emerald-500" style={{ width: rate + "%" }} />
              </div>
              <span className="text-xs text-slate-600">実施枠 {done}/{total}（{rate}%）</span>
            </div>
          ) : <p className="mt-2 text-sm text-indigo-700">{tasks.length ? "今日の予定なし" : "タスクを追加する"}</p>)}
        </Link>
      </li>;
    })}
  </ul>;
}
