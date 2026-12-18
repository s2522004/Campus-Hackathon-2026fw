"use client";

import Link from "next/link";
import { useState } from "react";
import { GoalWorkload } from "@/components/goals/GoalWorkload";
import { GoalList } from "@/components/goals/GoalList";

export default function GoalsPage() {
  const [archived, setArchived] = useState(false);
  return <section className="mx-auto max-w-3xl space-y-5">
    <div className="flex items-center justify-between">
      <h1 className="text-2xl font-bold">目標一覧</h1>
      <Link href="/goals/new" className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white">＋ 目標を追加</Link>
    </div>
    <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
      {["目標", "アーカイブ"].map((label, i) =>
        <button key={label} aria-pressed={archived === Boolean(i)} onClick={() => setArchived(Boolean(i))}
          className="flex-1 rounded-lg py-2 text-sm font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm">
          {label}
        </button>)}
    </div>
    {!archived && <GoalWorkload />}
    <GoalList archived={archived} />
  </section>;
}
