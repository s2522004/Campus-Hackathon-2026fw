"use client";

import Link from "next/link";
import { useState } from "react";
import { animals, partnerSchema, partnerView, personality, selectSpecies, species, voices, type Partner } from "@/domain/avatar/partner";
import { useGoalStore } from "@/lib/storage/GoalContext";

const choice = "rounded-2xl border p-3 text-sm font-semibold hover:bg-teal-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900 aria-pressed:ring-1 aria-pressed:ring-teal-600";

export default function PartnerPage() {
  const { snapshot, isHydrated, savePartner } = useGoalStore();
  const [draft, edit] = useState<Partner>();
  const [message, show] = useState("");
  if (!isHydrated) return <p role="status">読み込み中…</p>;
  const stored = partnerSchema.safeParse(snapshot.partner);
  const saved = stored.success ? stored.data : undefined;
  const value = draft ?? saved;
  const view = partnerView(value);
  function change(next: Partner) {
    edit(next);
    show("");
  }
  function save(next: Partner | null) {
    if (!next && !confirm("パートナーの設定を解除しますか？")) return;
    savePartner(next, success => {
      if (!success) return show("保存できませんでした。もう一度お試しください。");
      edit(undefined);
      show(next ? "保存しました。ホームと相談画面に反映されます。" : "設定を解除しました。");
    });
  }
  return <div className="mx-auto max-w-2xl space-y-5 text-slate-800">
    <Link href="/avatar" className="text-sm font-semibold text-indigo-700">← アバターへ</Link>
    <h1 className="text-2xl font-bold">パートナー設定</h1>
    <div className="space-y-5 rounded-3xl border bg-white p-5 shadow-sm">
      <fieldset>
        <legend className="font-semibold">一緒に取り組む動物</legend>
        <p className="my-2 text-sm text-slate-600">動物を変えると、その動物の初期性格に切り替わります。性格は個別に変更できます。</p>
        <div className="grid grid-cols-3 gap-2">
          {species.options.map(id => {
            const [label, icon, initial] = animals[id];
            return <button key={id} className={choice} aria-pressed={id === value?.speciesId}
              onClick={() => { if (id !== value?.speciesId) change(selectSpecies(id,value?.name)); }}>
              <span aria-hidden="true" className="mb-1 block text-3xl">{icon}</span>
              {label}<span className="block text-xs font-normal text-slate-600">{voices[initial].label}</span>
            </button>;
          })}
        </div>
      </fieldset>
      {value && view && <>
        <label className="block font-semibold">名前 <span className="text-xs font-normal">任意・24文字まで</span>
          <input className="mt-2 block w-full rounded-xl border p-3 font-normal" maxLength={24}
            value={value.name} placeholder={animals[value.speciesId][0]}
            onChange={e => change({ ...value, name:e.target.value })} />
        </label>
        <fieldset>
          <legend className="mb-2 font-semibold">性格</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {personality.options.map(id => <button key={id} className={choice} aria-pressed={value.personalityId === id}
              onClick={() => change({ ...value, personalityId:id })}>{voices[id].label}</button>)}
          </div>
        </fieldset>
        <section className="space-y-2 rounded-2xl bg-teal-50 p-4 text-teal-950" aria-live="polite">
          <p className="break-all font-bold">{view.icon} {view.name} · {view.voice.label}{draft && "（プレビュー）"}</p>
          <p>{view.voice.greeting}</p>
          <p className="text-sm">達成した日のお祝い「{view.voice.praise}」</p>
        </section>
        <p className="text-sm text-slate-600">外部AIに相談するとき、話し方の指定「{view.voice.tone}」を追加します。名前や動物は自動送信しません。</p>
        <div className="flex flex-wrap items-center gap-4">
          <button disabled={!draft} onClick={() => save(value)} className="rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white disabled:opacity-40">設定を保存</button>
          {draft && <button onClick={() => edit(undefined)}>変更を破棄</button>}
          {saved && <button className="text-sm text-rose-700" onClick={() => save(null)}>設定を解除</button>}
        </div>
      </>}
      <p role="status" className="text-sm text-teal-800">{message}</p>
      {!draft && <Link href="/coach" className="block font-semibold text-indigo-700">相談画面へ →</Link>}
    </div>
  </div>;
}
