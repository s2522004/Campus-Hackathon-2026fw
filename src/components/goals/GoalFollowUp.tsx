"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { continuationOptions } from "@/domain/goals/continuation";
import { formatLocalDate, scheduleLabel } from "@/domain/tasks/schedule";
import type { Goal } from "@/domain/types";
import { useGoalStore } from "@/lib/storage/GoalContext";

const action = "rounded-xl border px-4 py-3 text-center text-sm font-semibold hover:bg-slate-50";

export function GoalFollowUp({goal}: {goal:Goal}) {
  const { snapshot, followUp } = useGoalStore();
  const router = useRouter();
  const [open, toggle] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [error, show] = useState("");
  const now = new Date();
  const day = formatLocalDate(now);
  const options = continuationOptions(snapshot,goal.id,now);
  const links = snapshot.goals.filter(g => !g.deletedAt && g.userId === snapshot.profile.id &&
    (g.id === goal.previousGoalId || g.previousGoalId === goal.id));
  const completed = goal.status === "completed";
  if (!completed && !links.length) return null;

  function submit(ids: string[] | null) {
    if (!ids && !window.confirm("達成済みのままアーカイブしますか？ 履歴・トロフィー・作成済みの習慣は残ります。")) return;
    show("");
    followUp(goal.id,ids,day,ok => {
      if (!ok) return show("保存できませんでした。日付と選択内容を確認してください。");
      router.push(ids ? "/habits" : "/goals");
    });
  }

  return <section className="space-y-4 rounded-3xl border border-teal-100 bg-white p-5 shadow-sm">
    {completed && <>
      <h2 className="text-lg font-bold text-teal-950">達成おめでとう！ 次はどうしますか？</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <button className={action} onClick={() => submit(null)}>終了してアーカイブ</button>
        <button className={action} aria-expanded={open} onClick={() => toggle(!open)}>習慣として続ける</button>
        <Link className={action} href={`/goals/new?from=${encodeURIComponent(goal.id)}`}>新しい目標に挑戦</Link>
      </div>
      {/* 審査版では非表示 <Link href={`/records/album?goal=${encodeURIComponent(goal.id)}`} className="block text-sm font-semibold text-teal-800">この目標の記念写真を撮る →</Link> */}
      {open && <fieldset className="space-y-3 rounded-xl bg-teal-50 p-4 text-sm">
        <legend className="font-bold">続けたい繰り返しタスク</legend>
        <p>翌日から、週回数指定は次の月曜から開始します。曜日・間隔・月の指定日は維持します。</p>
        <p>終了日、休息・スキップ、変更予約、コンディション項目は引き継ぎません。過去の記録は元の目標に残ります。</p>
        {!options.length && <p>対象のタスクがありません。単発・期限付き・停止中は対象外です。</p>}
        {options.map(({task,start,fields,copied}) => <label key={task.id} className="flex items-start gap-3 rounded-xl bg-white p-3">
          <input type="checkbox" className="mt-1" disabled={copied} checked={copied || selected.includes(task.id)}
            onChange={e => select(e.target.checked ? [...selected,task.id] : selected.filter(id => id !== task.id))} />
          <span className="min-w-0 break-words"><strong>{task.title}</strong>
            <span className="block text-xs text-slate-600">{copied ? "習慣に登録済み" :
              `${scheduleLabel(task)} · ${start}から · 1回${fields.expReward} EXP${task.evaluation ? "" : "（旧タスクのため標準評価）"}`}</span>
          </span>
        </label>)}
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded-xl bg-teal-700 px-4 py-2 font-bold text-white disabled:opacity-40"
            disabled={!selected.length} onClick={() => submit(selected)}>選んだ{selected.length}件を習慣に登録</button>
          <Link className="text-teal-900 underline" href="/habits">習慣一覧へ</Link>
        </div>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
    </>}
    {links.map(g => <Link key={g.id} className="block break-words text-sm font-semibold text-indigo-700"
      href={`/goals/${encodeURIComponent(g.id)}`}>{g.id === goal.previousGoalId ? "前の目標" : "次の目標"} · {g.title} →</Link>)}
  </section>;
}
