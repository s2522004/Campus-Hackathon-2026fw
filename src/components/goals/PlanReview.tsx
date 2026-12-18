"use client";

import { FrequencyReview } from "./FrequencyReview";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { available } from "@/domain/tasks/records";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { taskExp } from "@/domain/progression/evaluation";
import { localReview, reviewable, reviewOutput, reviewStats, type Suggestion } from "@/domain/tasks/review";
import type { AppDataSnapshot, Task } from "@/domain/types";

type Provider = "gemini" | "openai" | null;
type Result = {
  original: AppDataSnapshot;
  day: string;
  suggestion: Suggestion;
  source: string;
  fallbackReason?: string;
};

export function PlanReview({ goalId, provider }: { goalId: string; provider: Provider }) {
  const { snapshot } = useGoalStore();
  const tasks = snapshot.tasks.filter(t => t.goalId === goalId && available(snapshot, t) && reviewable(t));
  const requested = useSearchParams().get("review");
  const initial = tasks.find(t => t.id === requested)?.id ?? "";
  const [selected, select] = useState(initial);
  const [open, setOpen] = useState(Boolean(initial));
  useEffect(() => {
    if (initial) {
      select(initial);
      setOpen(true);
      document.getElementById("plan-review")?.scrollIntoView({ block: "start" });
    }
  }, [initial]);
  const task = tasks.find(t => t.id === selected) ?? tasks[0];
  return <section id="plan-review" className="scroll-mt-24 rounded-3xl border border-indigo-100 bg-white p-5 shadow-sm">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="flex w-full items-center justify-between text-left font-bold text-indigo-800">
      計画を見直す<span className="text-sm">{open ? "閉じる" : "過去7日間を見る"}</span>
    </button>
    {open && <div className="mt-4 space-y-4 text-sm text-slate-700">
      <p>評価済みの繰り返しタスクが対象です。休息・スキップは未達成に含めません。</p>
      {task ? <>
        <label className="block font-semibold">見直すタスク
          <select className="mt-1 block w-full rounded-xl border p-2 font-normal" value={task.id}
            onChange={e => select(e.target.value)}>
            {tasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <TaskReview key={task.id} task={task} provider={provider} />
      </> : <p>対象のタスクがありません。タスクの編集画面から所要時間や難易度を設定できます。</p>}
    </div>}
  </section>;
}

function TaskReview({ task, provider }: { task: Task; provider: Provider }) {
  const { snapshot, approveReview } = useGoalStore();
  const [consent, setConsent] = useState<Provider>(null);
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");
  const { start, end, input, slots, unknown } = reviewStats(snapshot, task);
  const { done, missed, goalMinutes, otherMinutes, minutes, difficulty } = input;
  const total = done + missed;
  const external = provider && consent === provider ? provider : undefined;
  const stale = result && (result.original !== snapshot || result.day !== formatLocalDate());
  const proposal = result?.suggestion;
  const changed = proposal && (proposal.minutes !== minutes || proposal.difficulty !== difficulty);

  async function requestReview() {
    report("");
    setResult(undefined);
    const base = { original: snapshot, day: formatLocalDate() };
    const local = { ...base, suggestion: localReview(input), source: "local-fallback" };
    if (!external) return setResult(local);
    setBusy(true);
    try {
      const response = await fetch("/api/ai/review", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, externalProvider: external }) });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setResult({ ...base, suggestion: reviewOutput(input).parse(data.suggestion),
        source: data.source, fallbackReason: data.fallbackReason });
    } catch {
      setResult({ ...local, fallbackReason: "見直しAPIに接続できませんでした。" });
    } finally { setBusy(false); }
  }

  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl bg-indigo-50 p-4">
        <p>{start} 〜 {end}</p>
        <p className="my-1 text-xl font-bold text-indigo-900">{total ? `達成率 ${Math.round(done / total * 100)}%` : "記録なし"}</p>
        <p>達成 {done}件 · 未達成 {missed}件</p>
      </div>
      <div className="rounded-xl bg-slate-50 p-4">
        <p>今日から7日間の残り予定</p>
        <p className="my-1 text-xl font-bold">約 {goalMinutes + otherMinutes} 分</p>
        <p>この目標 {goalMinutes}分 · 他の目標 {otherMinutes}分</p>
        <p className="text-xs">繰り返しのみ。習慣・時間未設定の枠（{unknown}件）は除外</p>
      </div>
    </div>
    <h4 className="font-semibold">所要時間・難易度の見直し</h4>
    {!missed ? <p>{localReview(input).reason}</p> : <>
      {provider && <label className="flex items-start gap-2 text-xs leading-5">
        <input type="checkbox" className="mt-1" checked={!!external} disabled={busy}
          onChange={e => setConsent(e.target.checked ? provider : null)} />
        {provider === "gemini" ? "Google Gemini" : "OpenAI"}で見直す。達成・未達成数、所要時間、難易度、この目標と他の目標の残り予定分数だけを送ります。
      </label>}
      <button type="button" disabled={busy} onClick={requestReview}
        className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
        {busy ? "分析中…" : external ? "AIに見直しを依頼" : "ローカルで見直し案を作成"}
      </button>
    </>}
    {stale ? <p role="status">記録や日付が変わりました。再度見直してください。</p> :
      result && proposal && <div className="space-y-3 rounded-xl border border-indigo-200 p-4">
        <p className="font-semibold">{result.source === "local-fallback" ? "ローカル案" : result.source === "gemini" ? "Geminiの提案" : "OpenAIの提案"}</p>
        {result.fallbackReason && <p className="text-amber-800">{result.fallbackReason}</p>}
        <p>{proposal.reason}</p>
        {changed && <>
          <p className="font-semibold">1回 {minutes}分 → {proposal.minutes}分 ／ 難易度 {difficulty} → {proposal.difficulty}</p>
          <p>新規達成枠の報酬 {task.expReward} → {taskExp({ ...task.evaluation!, ...proposal })} EXP</p>
          <p>この目標の残り予定 約 {goalMinutes} → {goalMinutes - slots * (minutes - proposal.minutes)} 分</p>
          <p className="text-xs">変更は所要時間・難易度と評価理由のみです。タスク名・数値条件・頻度・過去の報酬は変わりません。</p>
          <button type="button" className="rounded-xl bg-teal-700 px-4 py-2 font-semibold text-white"
            onClick={() => approveReview(result.original, task.id, result.day, proposal, text => {
              setResult(undefined); setConsent(null); report(text);
            })}>この変更を承認して保存</button>
        </>}
        <button type="button" className="ml-3 underline" onClick={() => {
          setResult(undefined); setConsent(null); report("設定は変更していません。");
        }}>変更しない</button>
      </div>}
    {message && <p role="status">{message}</p>}
    <FrequencyReview task={task} provider={provider} />
  </>;
}
