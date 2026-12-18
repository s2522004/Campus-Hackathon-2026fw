"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { frameStyle, purchaseBlock, type Frame, type FrameRequest, type Shop } from "@/domain/shop";

const button = "rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:bg-slate-100 disabled:text-slate-500";
const when = (value: string) => new Date(value).toLocaleString("ja-JP");

export default function ShopPage() {
  const { snapshot, isHydrated, changeFrame } = useGoalStore();
  const [shop, setShop] = useState<Shop>();
  const [ownedOnly, filter] = useState(false);
  const [confirming, confirm] = useState("");
  const [message, show] = useState("");
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const id = snapshot.profile.id;
  const enabled = isHydrated && !!changeFrame;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function load() {
      try {
        const { data, error } = await getSupabaseClient()!.rpc("profile_shop");
        if (error || data?.userId !== id) throw new Error();
        if (active) setShop(data);
      } catch {
        if (active) fail(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [enabled, id]);

  async function apply(action: FrameRequest["action"], frame: Frame) {
    if (busy || !changeFrame) return;
    wait(true);
    show("");
    try {
      const updated = await changeFrame({ action, frame });
      setShop(updated);
      show(action === "buy" ? `「${frame.title}」を購入しました。装備すると名前に反映されます。`
        : action === "equip" ? `「${frame.title}」を装備しました。` : "飾り枠を外しました。");
    } catch {
      fail(true);
    } finally {
      confirm("");
      wait(false);
    }
  }

  const items = shop?.items.filter(f => !ownedOnly || f.owned) ?? [];
  return <main className="mx-auto max-w-3xl space-y-5 text-slate-800">
    <Link href="/avatar" className="text-sm font-semibold text-indigo-700">← アバターへ</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">ショップ</h1>
      {shop && <strong className="rounded-full bg-amber-100 px-4 py-2 text-amber-950">Lv.{shop.level} · {Math.max(0,shop.balance)} Coin</strong>}
    </div>
    <h2 className="font-semibold">プロフィールの飾り枠</h2>
    <p className="text-sm text-slate-600">ホームとアバター画面の名前を飾れます。各1点まで購入でき、装備の切り替えは無料です。</p>
    {failed ? <div role="alert" className="rounded-xl bg-amber-50 p-4">
      {shop ? "操作結果を確認できませんでした。再読み込みして所有品と残高をご確認ください。" : "ショップを読み込めませんでした。接続とデータベースの設定をご確認ください。"}
      <button onClick={() => location.reload()} className="ml-2 underline">再読み込み</button>
    </div> : !isHydrated ? <p>読み込み中…</p> : !changeFrame ? <p>購入と装備はログイン版で利用できます。</p>
      : !shop || shop.userId !== id ? <p>商品を読み込み中…</p> : <>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {["すべて", "所有品"].map((title,i) => <button key={title} disabled={busy}
            className="flex-1 rounded-lg py-2 text-sm font-semibold aria-pressed:bg-white aria-pressed:text-indigo-700"
            aria-pressed={ownedOnly === !!i} onClick={() => { filter(!!i); confirm(""); show(""); }}>{title}</button>)}
        </div>
        <p role="status" className="text-sm text-indigo-800">{busy ? "確認中…" : message}</p>
        {!items.length && <p className="text-sm text-slate-600">まだ飾り枠がありません。</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map(frame => {
            const block = purchaseBlock(shop,frame);
            return <section key={frame.id} className="min-w-0 space-y-3 rounded-3xl border bg-white p-4 shadow-sm">
              <div className="flex h-24 items-center justify-center rounded-2xl bg-slate-50 px-3 font-bold">
                <span className={frameStyle(frame.id)}>{snapshot.profile.displayName || "プレビュー"}</span>
              </div>
              <h3 className="flex justify-between gap-2 font-bold">{frame.title}
                <span className="text-sm">{frame.equipped ? "装備中" : frame.owned ? "所有済み" : frame.price + " Coin"}</span>
              </h3>
              {(frame.starts || frame.ends) && <p className="text-xs text-slate-600">
                {frame.starts && when(frame.starts)+"から "}{frame.ends && when(frame.ends)+"まで（終了時刻を除く）"}
              </p>}
              {frame.owned ? <button className={button} disabled={busy} onClick={() => apply(frame.equipped ? "remove" : "equip",frame)}>
                {frame.equipped ? "外す" : "装備する"}</button>
                : confirming === frame.id && !block ? <div className="space-y-2 rounded-xl bg-indigo-50 p-3 text-sm">
                  <p>{frame.price} Coinで購入しますか？</p>
                  <p>残高 {shop.balance} → {shop.balance - frame.price} Coin</p>
                  <button className={button} disabled={busy} onClick={() => apply("buy",frame)}>購入を確定</button>
                  <button className="ml-3 underline" disabled={busy} onClick={() => confirm("")}>やめる</button>
                </div> : <button className={button} disabled={busy || !!block}
                  onClick={() => { confirm(frame.id); show(""); }}>{block || "購入内容を確認"}</button>}
            </section>;
          })}
        </div>
      </>}
  </main>;
}
