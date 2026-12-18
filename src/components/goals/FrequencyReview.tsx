"use client";

import { useState } from "react";
import type { AppDataSnapshot, Task } from "@/domain/types";
import { frequencyOutput, frequencyStats, localFrequency, nextMonday, reducedLabel } from "@/domain/tasks/frequencyReview";
import { formatLocalDate, scheduleLabel } from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";

type Provider = "gemini" | "openai" | null;
type Preview = {
  original: AppDataSnapshot;
  day: string;
  removeDay: number | null;
  reason: string;
  source: string;
};

export function FrequencyReview({ task, provider }: { task: Task; provider: Provider }) {
  const { snapshot, changeFrequency } = useGoalStore();
  const [result, setResult] = useState<Preview>();
  const [message, report] = useState("");
  const [busy, setBusy] = useState(false);
  const stats = frequencyStats(snapshot, task);
  const pending = task.pendingFrequency;

  async function request(external: Provider) {
    if (!stats || busy) return;
    report("");
    const preview = { original: snapshot, day: formatLocalDate(), ...localFrequency(stats), source: "ローカル案" };
    if (!external) return setResult(preview);
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetch("/api/ai/review/frequency", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...stats, externalProvider: external }) });
      if (!response.ok) throw new Error();
      const data = await response.json();
      const suggestion = frequencyOutput(stats).parse(data.suggestion);
      setResult({ ...preview, ...suggestion, source: data.source === external ? external : "ローカル案" });
      if (data.fallbackReason) report(data.fallbackReason);
    } catch {
      setResult(preview);
      report("外部AIを利用できなかったためローカル案を表示します。");
    } finally { setBusy(false); }
  }

  function finish(text: string) {
    setResult(undefined);
    report(text);
  }

  return <div className="space-y-3 border-t pt-4">
    <h4 className="font-semibold">実施頻度の見直し · {scheduleLabel(task)}</h4>
    {pending ? <div className="rounded-xl bg-indigo-50 p-3">
      <p>予約済み　{pending.from} 以降に開いた日から {reducedLabel(task, pending.removeDay)}</p>
      <button type="button" className="mt-2 underline" onClick={() =>
        changeFrequency(snapshot, task.id, formatLocalDate(), "cancel", finish)}>予約を取り消す</button>
    </div> : !stats ? <p>過去7日間に未達成のある、週2日以上または週2回以上の予定が対象です。月次・間隔指定は維持します。</p> : <>
      <p>今週はそのままにして、次の月曜（{nextMonday(new Date())}）以降に最初にアプリを開いた日から変更します。開かなかった日は元の予定で集計します。</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="rounded-xl border px-3 py-2 font-semibold"
          onClick={() => request(null)}>ローカルで頻度を見直す</button>
        {provider && <button type="button" disabled={busy} className="rounded-xl bg-indigo-600 px-3 py-2 font-semibold text-white"
          onClick={() => request(provider)}>{busy ? "分析中…" : `${provider === "gemini" ? "Gemini" : "OpenAI"}に頻度を相談する`}</button>}
      </div>
      {provider && <p className="text-xs">外部AIのボタンを押した場合だけ、達成・未達成数と実施曜日ごとの未達成数または週の回数を送信します。</p>}
      {result && (result.original !== snapshot || result.day !== formatLocalDate()
        ? <p>予定や記録が変わりました。もう一度見直してください。</p>
        : <div className="space-y-3 rounded-xl border border-indigo-200 p-4">
          <p>{result.source} · {result.reason}</p>
          {stats.pattern.type === "daily" && <label>外す曜日
            <select className="ml-2 rounded-lg border p-2" value={result.removeDay ?? ""}
              onChange={e => setResult({ ...result, removeDay: Number(e.target.value) })}>
              {stats.pattern.days.map(d => <option key={d.day} value={d.day}>{"日月火水木金土"[d.day]}曜日（未達成 {d.missed}件）</option>)}
            </select>
          </label>}
          <p className="font-semibold">{scheduleLabel(task)} → {reducedLabel(task, result.removeDay)}</p>
          <p>1回の評価と過去の報酬は変わりません。曜日を外す場合、その日の全時間帯が対象です。</p>
          <button type="button" className="rounded-xl bg-teal-700 px-3 py-2 font-semibold text-white"
            onClick={() => changeFrequency(result.original, task.id, result.day, result.removeDay, finish)}>承認して頻度変更を予約</button>
          <button type="button" className="ml-3 underline" onClick={() => finish("予定は変更していません。")}>変更しない</button>
        </div>)}
    </>}
    {message && <p role="status">{message}</p>}
  </div>;
}
