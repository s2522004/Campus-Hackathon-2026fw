"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { priorities } from "@/domain/goals/management";
import { goalWorkload } from "@/domain/tasks/review";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { moveDate } from "@/domain/progression/records";

export function GoalWorkload() {
  const { snapshot, isHydrated } = useGoalStore();
  const today = formatLocalDate();
  const load = useMemo(() => goalWorkload(snapshot, new Date(today + "T12:00:00")), [snapshot, today]);
  if (!isHydrated || !load.slots) return null;
  return <section className="space-y-4 rounded-3xl border bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="font-bold">今日から7日間の残り予定</h2>
        <p className="text-xs text-slate-500">{today} 〜 {moveDate(today,6)}</p>
      </div>
      <strong className="text-lg text-indigo-800">{load.slots}件 · {load.unknown === load.slots ? "時間未設定" : `約${load.minutes}分`}</strong>
    </div>
    {load.rows.map(({goal,minutes,slots,unknown}) =>
      <Link key={goal.id} href={`/goals/${goal.id}`} className="block space-y-1 text-sm">
        <div className="flex items-center gap-2">
          <span className="shrink-0 rounded bg-slate-100 px-2 py-1 text-xs">優先度 {priorities[goal.priority ?? "normal"]}</span>
          <span className="truncate font-semibold">{goal.title}</span>
          <span className="ml-auto shrink-0">{slots}件{slots !== unknown && ` · ${minutes}分`} →</span>
        </div>
        {load.minutes > 0 && <div className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-indigo-500" style={{ width: minutes / load.minutes * 100 + "%" }} />
        </div>}
        {unknown > 0 && <p className="text-xs text-amber-800">時間未設定 {unknown}件</p>}
      </Link>)}
    <p className="text-xs leading-relaxed text-slate-600">進行中の目標の繰り返し予定が対象です。時間未設定の枠は件数のみ集計します。棒の長さは合計時間に占める割合です。頻度変更の予約は適用後に反映されます。</p>
    {/* 審査版では非表示
    <Link href="/coach" className="block text-sm font-semibold text-indigo-700">時間の配分をパートナーに相談する →</Link>
    */}
  </section>;
}
