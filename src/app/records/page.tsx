"use client";

import { reviewCandidates } from "@/domain/tasks/review";
import { trophies } from "@/domain/goals/rewards";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { growthRecords, moveDate } from "@/domain/progression/records";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";

const signed = (value: number) => (value > 0 ? "+" : "") + value.toLocaleString("ja-JP");
const short = (date: string) => date.slice(5).replace("-", "/");
const card = "rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6";
const control = "rounded-lg border border-slate-200 p-2 hover:bg-slate-50 disabled:opacity-30";

export default function RecordsPage() {
  const { snapshot, progress, evolution, isHydrated } = useGoalStore();
  const [length, setLength] = useState<7 | 30>(7);
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState("");
  const today = formatLocalDate();
  const candidates = useMemo(() => reviewCandidates(snapshot, new Date(today + "T12:00:00")), [snapshot, today]);
  const end = moveDate(today, -offset);
  const records = useMemo(() => growthRecords(snapshot, end, length), [snapshot, end, length]);

  const { days, done, missed, tasks, goalCounts } = records;
  const current = days.find(d => d.date === selected) ??
    [...days].reverse().find(d => d.done.length || d.missed.length || d.rewards.length) ?? days[length - 1];
  const graph = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = graph.current;
    const button = container?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (container && button) {
      const left = button.offsetLeft - container.scrollLeft;
      if (left < 0 || left + button.offsetWidth > container.clientWidth) {
        container.scrollLeft = button.offsetLeft - (container.clientWidth - button.offsetWidth) / 2;
      }
    }
  }, [current.date, isHydrated, length]);
  if (!isHydrated) return <p role="status">記録を読み込んでいます…</p>;
  const awards = trophies(snapshot);
  const max = Math.max(1, ...days.map(d => d.done.length));
  const streak = snapshot.streakState?.records.find(r => r.scope === "user" && r.unit === "day");
  const goals = snapshot.goals.filter(g => !g.deletedAt && g.status !== "archived");
  function navigate(value: number) {
    select("");
    setOffset(Math.max(0, value));
  }
  return <div className="space-y-5 text-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight">成長記録</h1>
      <div className="flex rounded-xl bg-slate-200/70 p-1 text-sm font-semibold">
        {([7,30] as const).map(n => <button key={n} aria-pressed={n === length}
          onClick={() => { setLength(n); navigate(0); }}
          className="rounded-lg px-5 py-2 text-slate-600 aria-pressed:bg-white aria-pressed:text-indigo-700 aria-pressed:shadow-sm">{n}日間</button>)}
      </div>
    </div>
    <details className={card}>
      <summary className="cursor-pointer font-bold">🏆 目標達成トロフィー · 累計 {awards.length}個</summary>
      {!awards.length && <p className="mt-3 text-sm">目標のタスクを1件以上達成し、目標詳細で達成条件を確認すると獲得できます。</p>}
      {awards.map(t => <div key={t.id} className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        <p className="break-words font-semibold">{t.goalSize} · {t.note}</p>
        <p>{new Date(t.createdAt).toLocaleDateString("ja-JP")}　+{t.expDelta} EXP / +{t.coinDelta} Coin</p>
      </div>)}
    </details>
    {/* 審査版では非表示 <Link href="/records/album" className="flex justify-between rounded-xl bg-teal-50 p-4 font-semibold text-teal-800">進化アルバム・記念撮影 <ChevronRight /></Link> */}
    <Link href="/records/weekly" className="flex justify-between rounded-xl bg-indigo-50 p-4 font-semibold text-indigo-800">週間レポート・振り返り <ChevronRight /></Link>
    {/* 審査版では非表示
    <Link href="/coach" className="block text-sm font-semibold text-indigo-700">次の一歩をパートナーに相談する →</Link>
    */}
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <button className={control} aria-label={`前の${length}日間`} onClick={() => navigate(offset + length)}><ChevronLeft size={16}/></button>
          <span>{days[0].date.replaceAll("-","/")} 〜 {days[0].date.slice(0,4) === end.slice(0,4) ? short(end) : end.replaceAll("-","/")}</span>
          <button className={control} disabled={!offset} aria-label={`次の${length}日間`} onClick={() => navigate(offset - length)}><ChevronRight size={16}/></button>
        </div>
        {offset > 0 && <button className="text-sm font-semibold text-indigo-700" onClick={() => navigate(0)}>今日に戻る</button>}
      </div>
      <dl className="my-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["達成数", done + "件", records.activeDays + "日間で達成"],
          ["達成率", records.rate === null ? "—" : records.rate + "%", "未達成 " + missed + "件"],
          ["EXPの増減", signed(records.exp), "ボーナス・取消込み"],
          ["Coinの増減", records.hasCoins ? signed(records.coins) : "—", records.hasCoins ? "記録された増減の合計" : "Coin記録なし"],
        ].map(([label,value,hint]) => <div key={label} className="rounded-2xl bg-slate-50 p-3 sm:p-4">
          <dt className="text-xs font-semibold text-slate-600">{label}</dt>
          <dd className="my-1 break-words text-2xl font-bold tabular-nums text-indigo-900">{value}</dd>
          <dd className="text-xs text-slate-500">{hint}</dd>
        </div>)}
      </dl>
      <h2 className="font-bold">日ごとの達成数</h2>
      <p className="mt-1 text-xs text-slate-500">日付を選ぶとその日の記録を確認できます。{length === 30 && "左右にスクロールできます。"}</p>
      <div ref={graph} className="relative mt-3 overflow-x-auto pb-2">
        <div className="flex gap-1" style={{ minWidth: length === 30 ? 1020 : 224 }}>
          {days.map(d => <button key={d.date} aria-pressed={current.date === d.date}
            aria-label={`${d.date} 達成${d.done.length}件 未達成${d.missed.length}件`}
            className="group flex min-w-0 flex-1 flex-col items-center rounded-xl px-0.5 py-2 text-xs tabular-nums hover:bg-slate-50 aria-pressed:bg-indigo-50"
            onClick={() => select(d.date)}>
            <span className="flex h-32 w-full flex-col items-center justify-end gap-1">
              <span className="font-semibold">{d.done.length}</span>
              <span style={{ height: d.done.length ? Math.max(6, 100 * d.done.length / max) : 2 }}
                className="w-2/3 max-w-10 rounded-t-md bg-indigo-300 group-aria-pressed:bg-indigo-600" />
            </span>
            <span className="mt-2 whitespace-nowrap text-[10px] font-medium group-aria-pressed:text-indigo-700">{short(d.date)}</span>
            <span>{"日月火水木金土"[new Date(d.date+"T12:00:00").getDay()]}</span>
          </button>)}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">達成率は達成数を達成・未達成の合計で割った値です。休息・スキップ・未確定の予定は含みません。日付は端末の現地時間で表示します。</p>
    </section>
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <section className={card} aria-live="polite">
        <h2 className="font-bold">{current.date.replaceAll("-","/")} の記録</h2>
        <p className="mt-2 text-sm text-slate-600">達成 {current.done.length}件 · 未達成 {current.missed.length}件 · {signed(current.exp)} EXP</p>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {current.done.map(log => {
            const task = tasks.get(log.taskId);
            return <li key={log.id} className="flex items-start gap-3 py-3">
              <span className="shrink-0 rounded-md bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-800">達成</span>
              <div className="min-w-0 flex-1 break-words">
                <p>{task?.title ?? "過去のタスク"} {log.slotLabel}</p>
                <p className="mt-1 text-xs text-slate-500">{new Date(log.completedAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})}
                  {task?.kind === "habit" && " · 習慣"}{log.actual !== undefined && ` · ${log.actual}${log.target?.unit ?? ""}`}</p>
              </div>
              <span className="shrink-0 font-semibold text-indigo-700">+{log.expEarned} EXP</span>
            </li>;
          })}
          {current.missed.map(m => <li key={JSON.stringify([m.taskId,m.key])} className="flex gap-3 py-3">
            <span className="shrink-0 self-start rounded-md bg-slate-100 px-2 py-1 text-xs">未達成</span>
            <span className="min-w-0 break-words">{m.title} {m.label}</span>
          </li>)}
        </ul>
        {!current.done.length && !current.missed.length && <p className="py-6 text-center text-sm text-slate-500">この日の確定したタスク記録はありません。</p>}
        {!!current.rewards.length && <details key={current.date} className="rounded-xl bg-slate-50 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">報酬の内訳（取消を含む）</summary>
          {current.rewards.map(r => <div key={r.id} className="mt-3 flex flex-wrap justify-between gap-1">
            <span className="min-w-0 break-words">{r.sourceType === "goal_complete" && "🏆 目標達成 · "}{r.sourceType === "adjustment" && "調整 · "}{r.note}</span>
            <span>{signed(r.expDelta)} EXP {r.coinDelta !== undefined && ` · ${signed(r.coinDelta)} Coin`}</span>
          </div>)}
        </details>}
      </section>
      <aside className="space-y-5">
        {candidates.length > 0 && <section className={card}>
          <h2 className="font-bold">計画を見直してみませんか？</h2>
          <p className="mt-1 text-xs text-slate-600">昨日までの7日間に未達成があったタスクです。選ぶと、時間や頻度を見直せます。</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {candidates.map(({ task, done, missed }) => <li key={task.id}>
              <Link className="block rounded-lg py-3 text-sm hover:bg-indigo-50"
                href={`/goals/${task.goalId}?review=${encodeURIComponent(task.id)}#plan-review`}>
                <span className="block truncate text-xs text-slate-500">{goals.find(g => g.id === task.goalId)?.title}</span>
                <span className="block break-words font-semibold text-indigo-800">{task.title} →</span>
                達成 {done}件 · 未達成 {missed}件
              </Link>
            </li>)}
          </ul>
        </section>}
        <section className="rounded-3xl bg-indigo-950 p-5 text-white">
          <h2 className="text-sm font-semibold text-indigo-200">現在の成長</h2>
          <div className="mt-2 flex items-baseline justify-between"><strong className="text-3xl">Lv.{progress.level}</strong>
            <span>累計 {snapshot.profile.totalExp.toLocaleString()} EXP</span></div>
          <div className="my-3 h-2 overflow-hidden rounded-full bg-indigo-800"><div className="h-full rounded-full bg-teal-300" style={{width: progress.progressPercent + "%"}} /></div>
          <p className="text-sm">{progress.remainingToNext === null ? "最高レベル" : `次のレベルまで ${progress.remainingToNext} EXP`}</p>
          <p className="mt-4 flex items-center gap-2 border-t border-white/20 pt-4 text-sm"><Flame size={18} className="text-orange-300" />
            {streak ? `全体で${streak.current}日連続 · 最長${streak.best}日` : "連続記録はまだありません"}</p>
        </section>
        <section className={card}>
          <h2 className="font-bold">目標ごとの進捗</h2>
          <p className="mt-1 text-xs text-slate-500">現在の進捗率と選択期間の達成数</p>
          {!goals.length && <Link className="mt-4 block text-sm text-indigo-700" href="/goals/new">目標を作る →</Link>}
          {goals.map(goal => {
            const rate = evolution.goals.find(g => g.goalId === goal.id)?.rate;
            return <Link key={goal.id} href={`/goals/${goal.id}`} className="mt-4 block text-sm">
              <div className="flex items-center justify-between gap-3"><span className="truncate font-medium">{goal.title}</span>
                <span className="shrink-0">{goalCounts.get(goal.id) ?? 0}件 · {rate === undefined ? "—" : Math.round(rate) + "%"}</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{width:(rate ?? 0)+"%"}} /></div>
            </Link>;
          })}
        </section>
      </aside>
    </div>
  </div>;
}
