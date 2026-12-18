"use client";

import Link from "next/link";
import { PawPrint } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { goalWorkload, workloadMessage } from "@/domain/tasks/review";
import { partnerView } from "@/domain/avatar/partner";
import { coachInput, localCoach, type CoachInput } from "@/lib/ai/coach";

type Turn = { message: string; reply: string; source: string; notice?: string };
const examples = ["忙しい日の優先順位を決めたい", "習慣が続かない", "今日は疲れた"];
const button = "rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-40";

export default function CoachChat({ provider }: { provider: CoachInput["externalProvider"] | null }) {
  const { snapshot, isHydrated } = useGoalStore();
  const partner = isHydrated ? partnerView(snapshot.partner) : null;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, write] = useState("");
  const [include, choose] = useState(false);
  const [pending, wait] = useState("");
  const request = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const last = turns.at(-1);
  const name = provider === "gemini" ? "Gemini" : "OpenAI";

  function clear() {
    request.current?.abort();
    request.current = null;
    setTurns([]);
    write("");
    choose(false);
    wait("");
  }

  useEffect(() => {
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, pending]);

  async function send(external: boolean) {
    const message = draft.trim();
    if (!message || request.current) return;
    write("");
    choose(false);
    const local = { message, source: "端末内のヒント", reply: localCoach(message) };
    if (!external || !provider) {
      setTurns(history => [...history, local]);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    wait(message);
    try {
      const body = coachInput.parse({ message, toneId: partner?.toneId, externalProvider: provider,
        previous: include && last ? { message: last.message, reply: last.reply } : undefined });
      const response = await fetch("/api/ai/coach", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) {
        const turn = result.source === provider ? { message, source: name, reply: result.reply }
          : { ...local, notice: result.notice };
        setTurns(history => [...history, turn]);
      }
    } catch {
      if (!controller.signal.aborted) setTurns(history => [...history,
        { ...local, notice: "通信できませんでした。端末内のヒントを表示します。" }]);
    } finally {
      if (request.current === controller) {
        request.current = null;
        wait("");
      }
    }
  }

  return <div className="mx-auto max-w-2xl space-y-4 text-slate-800">
    <Link href="/" className="text-sm text-indigo-700">← ホームへ</Link>
    <section className="overflow-hidden rounded-3xl border bg-white shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b p-4">
        <h1 className="flex items-center gap-2 font-bold">{partner ? <span className="break-all">{partner.icon} {partner.name}に相談</span> : <><PawPrint className="text-indigo-600" />パートナーに相談</>}</h1>
        <button onClick={clear} className="p-2 text-xs text-slate-600 underline">会話を消去</button>
      </div>
      <Link href="/avatar/partner" className="block px-4 py-2 text-xs text-indigo-700">
        {partner ? "性格 · " + partner.voice.label + "　設定を変更" : "動物パートナーを選ぶ"} →（移動すると会話は消えます）
      </Link>
      <div ref={log} role="log" aria-label="相談のやり取り" className="max-h-[42dvh] space-y-4 overflow-y-auto bg-slate-50 p-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
        <p className="w-fit rounded-2xl bg-white p-3 shadow-sm">{partner?.voice.greeting ?? "目標に向けて、次の一歩を一緒に考えよう。今、どこで困っている？"}</p>
        {turns.map((turn,i) => <div key={i} className="space-y-2">
          <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-indigo-600 p-3 text-white">{turn.message}</p>
          <div className="w-fit max-w-[95%] rounded-2xl bg-white p-3 shadow-sm">
            <p className="mb-1 text-xs font-semibold text-indigo-700">{partner && partner.icon + " "}{turn.source}</p>
            {turn.notice && <p className="mb-2 text-xs text-amber-800">{turn.notice}</p>}
            <p className="whitespace-pre-wrap">{turn.reply}</p>
          </div>
        </div>)}
        {pending && <>
          <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-indigo-600 p-3 text-white">{pending}</p>
          <p role="status">{name}に相談中…</p>
        </>}
      </div>
      <fieldset disabled={!!pending} className="min-w-0 space-y-3 p-4">
        {!last && <div className="flex flex-wrap gap-2">{examples.map(text =>
          <button key={text} onClick={() => write(text)} className="rounded-full bg-indigo-50 px-3 py-2 text-xs text-indigo-800">{text}</button>)}</div>}
        {isHydrated && <button type="button" disabled={!!draft} className="text-left text-sm font-semibold text-indigo-700 disabled:opacity-40"
          onClick={() => {
            const load = goalWorkload(snapshot);
            choose(false);
            write(load.slots ? workloadMessage(load) : "今後7日間の目標の繰り返し予定がありません。次の一歩をどう決めればいいですか？");
          }}>＋ 7日間の負担を入力欄に入れる（目標名なし・編集可）</button>}
        <label className="block text-sm font-semibold">相談内容
          <textarea autoComplete="off" maxLength={500} rows={3} value={draft} onChange={e => write(e.target.value)}
            placeholder="名前や連絡先などの個人情報は入力しないでください"
            className="mt-2 block w-full rounded-xl border p-3 text-base font-normal" />
          <span className="block text-right text-xs text-slate-500">{draft.length} / 500</span>
        </label>
        <p className="text-xs leading-relaxed text-slate-600">このアプリは会話を保存しません。画面を離れると消えます。相談でタスクや報酬は変わりません。</p>
        <button disabled={!draft.trim()} className={button + " w-full bg-teal-50 text-teal-900"} onClick={() => send(false)}>端末内でヒントを見る（定型・送信なし）</button>
        {provider && <div className="space-y-3 border-t pt-3">
          {last && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={include} onChange={e => choose(e.target.checked)} />直前の質問と回答も今回だけ送る
          </label>}
          {partner && <p className="rounded-lg bg-indigo-50 p-2 text-xs text-indigo-900">追加する話し方の指定「{partner.voice.tone}」</p>}
          <p className="text-xs leading-relaxed text-slate-600">回答の生成に、{include ? "今回の入力と直前の1往復" : "今回の入力"}{partner && "と上の話し方の指定"}を{name}へ送ります。名前・動物・目標・メモは自動で添付しません。送信済みの内容は会話の消去では取り消せません。</p>
          <button disabled={!draft.trim()} className={button + " w-full bg-indigo-600 text-white"} onClick={() => send(true)}>{name}に送信して相談</button>
        </div>}
      </fieldset>
    </section>
  </div>;
}
