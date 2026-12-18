"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { moveDate } from "@/domain/progression/records";
import { localReport, previousMonday, weeklyText, weekPair, type WeeklyReport } from "@/domain/progression/weeklyReport";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { useGoalStore } from "@/lib/storage/GoalContext";

type Props = { provider: "gemini" | "openai" | null };
const button = "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-40";
const names = { gemini: "Gemini", openai: "OpenAI", "local-fallback": "ローカル" };
const range = (date: string) => date + " 〜 " + moveDate(date, 6);

export default function WeeklyReflection({ provider }: Props) {
  const { isHydrated } = useGoalStore();
  const [selected, select] = useState("");
  if (!isHydrated) return <p role="status">記録を読み込んでいます…</p>;
  const latest = previousMonday(formatLocalDate());
  const start = selected || latest;
  return <div className="mx-auto max-w-2xl space-y-4 text-slate-800">
    <Link href="/records" className="text-sm text-indigo-700">← 成長記録へ</Link>
    <h1 className="text-2xl font-bold">週間レポート・振り返り</h1>
    <Editor key={start} {...{ start, latest, select, provider }} />
  </div>;
}

function Editor({ start, latest, select, provider }: Props & {
  start: string; latest: string; select: (date: string) => void;
}) {
  const { snapshot, saveReport } = useGoalStore();
  const reports = snapshot.weeklyReports ?? {};
  const saved = reports[start];
  const pair = useMemo(() => saved ?? weekPair(snapshot, start), [saved, snapshot, start]);
  const { week, previous } = pair;
  const [draft, edit] = useState<Pick<WeeklyReport,"source"|"text">>();
  const [note, write] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, show] = useState("");
  const memo = note ?? saved?.memo ?? "";
  const { text, source } = draft ?? saved ?? { text: localReport(pair), source: "local-fallback" };
  function navigate(date: string) {
    if ((draft || memo !== (saved?.memo ?? "")) && !confirm("保存していない変更を破棄して週を移動しますか？")) return;
    select(date);
  }
  function persist(remove: boolean) {
    if (remove && !confirm("この週のレポートとメモを削除しますか？")) return;
    saveReport(start, remove ? null : { start, week, previous, text, source, memo }, ok => {
      if (!ok) return show("保存に失敗しました。もう一度お試しください。");
      edit(undefined);
      write(undefined);
      show(remove ? "削除しました。" : "保存しました。");
    });
  }
  async function generate() {
    if (!provider) return;
    setBusy(true);
    show("生成中…");
    try {
      const response = await fetch("/api/ai/weekly-report", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week, previous, externalProvider: provider }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.source !== provider) throw new Error();
      edit({ text: weeklyText.parse(result.text), source: provider });
      show("生成しました。内容を確認して保存してください。");
    } catch {
      show("生成できなかったため、元の文章を表示しています。");
    } finally {
      setBusy(false);
    }
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-5 rounded-3xl border bg-white p-5 shadow-sm">
    <div className="flex flex-wrap justify-between gap-2">
      <button className={button} onClick={() => navigate(moveDate(start,-7))}>← 前の週</button>
      <select aria-label="保存した週へ移動" value="" onChange={e => navigate(e.target.value)} className="text-sm">
        <option value="" disabled>保存した週 ({Object.keys(reports).length})</option>
        {Object.keys(reports).sort().reverse().map(date => <option key={date} value={date}>{date}〜</option>)}
      </select>
      <button className={button} disabled={start >= latest} onClick={() => navigate(moveDate(start,7))}>次の週 →</button>
    </div>
    <div className="space-y-2">
      { [week, previous].map((row,i) => {
        const total = row.done + row.missed;
        return <div key={i} className={i ? "rounded-xl bg-slate-50 p-3" : "rounded-xl bg-indigo-50 p-3 text-indigo-900"}>
          <h2 className="text-sm font-bold">{i ? "比較週" : "対象週"}　{range(moveDate(start,-7*i))}</h2>
          <p className="mt-2 text-sm">{total ? `達成率 ${Math.round(row.done*100/total)}%　達成 ${row.done}件　未達成 ${row.missed}件　活動 ${row.activeDays}日` : "確定した記録なし"}</p>
        </div>;
      })}
      {saved && <p className="text-xs text-slate-600">保存時点の集計を表示しています。</p>}
    </div>
    <div className="space-y-2 break-words">
      <h2 className="font-bold">振り返り · {names[source]}</h2>
      <p>{text.reflection}</p>
      <h2 className="font-bold">次の一歩</h2>
      <p>{text.nextStep}</p>
    </div>
    {provider && week.done + week.missed > 0 && <div className="space-y-2">
      <p className="text-sm text-slate-600">生成時に両週の達成数・未達成数・活動日数だけを{names[provider]}に送信します。メモやタスク名は送りません。</p>
      <button className={button} onClick={generate}>{names[provider]}でレポートを生成</button>
    </div>}
    <label className="block font-semibold">自分のメモ
      <textarea rows={4} maxLength={1000} value={memo} onChange={e => { write(e.target.value); show(""); }}
        placeholder="続けやすかったこと、来週試したいことなど" className="mt-2 block w-full rounded-xl border p-3 font-normal" />
      <span className="block text-right text-xs text-slate-500">{memo.length} / 1000</span>
    </label>
    <div className="flex flex-wrap justify-between gap-3">
      <button onClick={() => persist(false)} className="rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white">{saved ? "更新する" : "レポートとメモを保存"}</button>
      {saved && <button onClick={() => persist(true)} className="text-sm text-rose-700">この週を削除</button>}
    </div>
    <p role="status" className="text-sm text-indigo-800">{message}</p>
  </fieldset>;
}
