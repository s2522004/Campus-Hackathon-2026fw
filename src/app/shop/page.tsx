"use client";

import { Flower2, Mountain, Shirt } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { slotLabels, frameStyle, purchaseBlock, purchaseHistory, type ShopItem, type ShopRequest, type Shop } from "@/domain/shop";

const icons = { outfit: Shirt, tabletop: Flower2, background: Mountain };
const button = "rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:bg-slate-100 disabled:text-slate-500";
const when = (value: string) => new Date(value).toLocaleString("ja-JP");

export default function ShopPage() {
  const { snapshot, isHydrated, changeShopItem } = useGoalStore();
  const [shop, setShop] = useState<Shop>();
  const [category, filter] = useState("");
  const [tab, selectTab] = useState("すべて");
  const [preview, compare] = useState("");
  const [confirming, confirm] = useState("");
  const [message, show] = useState("");
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const id = snapshot.profile.id;
  const enabled = isHydrated && !!changeShopItem;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function load() {
      try {
        const client = getSupabaseClient()!;
        const result = await client.rpc("shop_catalog");
        const { data, error } = result.error?.code === "PGRST202" ? await client.rpc("profile_shop") : result;
        if (error || data?.userId !== id) throw new Error();
        if (active) setShop(data);
      } catch {
        if (active) fail(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [enabled, id]);

  async function apply(action: ShopRequest["action"], item: ShopItem) {
    if (busy || !changeShopItem) return;
    wait(true);
    show("");
    try {
      const updated = await changeShopItem({ action, item });
      setShop(updated);
      compare("");
      show(action === "buy" ? `「${item.title}」を購入しました。所有品から装備できます。`
        : action === "equip" ? `「${item.title}」を装備しました。` : "装備を外しました。");
    } catch {
      fail(true);
    } finally {
      confirm("");
      wait(false);
    }
  }

  const items = shop?.items.filter(f => (tab === "すべて" || (tab === "所有品" && f.owned))
    && (!category || (f.slot ?? "frame") === category)) ?? [];
  const equipped = shop?.items.find(f => f.equipped && (f.slot ?? "frame") === "frame");
  const history = tab === "購入履歴" && isHydrated ? purchaseHistory(snapshot) : [];
  return <main className="mx-auto max-w-3xl space-y-5 text-slate-800">
    <Link href="/avatar" className="text-sm font-semibold text-indigo-700">← アバターへ</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">ショップ</h1>
      {shop && <strong className="rounded-full bg-amber-100 px-4 py-2 text-amber-950">Lv.{shop.level} · {Math.max(0,shop.balance)} Coin</strong>}
    </div>
    <h2 className="font-semibold">着せ替えとお部屋</h2>
    <p className="text-sm text-slate-600">各カテゴリで1点ずつ装備できます。見本は販売準備中です。装備の切り替えにCoinはかかりません。</p>
    {failed ? <div role="alert" className="rounded-xl bg-amber-50 p-4">
      {shop ? "操作結果を確認できませんでした。再読み込みして所有品と残高をご確認ください。" : "ショップを読み込めませんでした。接続とデータベースの設定をご確認ください。"}
      <button onClick={() => location.reload()} className="ml-2 underline">再読み込み</button>
    </div> : !isHydrated ? <p>読み込み中…</p> : !changeShopItem ? <p>購入と装備はログイン版で利用できます。</p>
      : !shop || shop.userId !== id ? <p>商品を読み込み中…</p> : <>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {["すべて", "所有品", "購入履歴"].map((title) => <button key={title} disabled={busy}
            className="flex-1 rounded-lg py-2 text-sm font-semibold aria-pressed:bg-white aria-pressed:text-indigo-700"
            aria-pressed={tab === title} onClick={() => { selectTab(title); filter(""); compare(""); confirm(""); show(""); }}>{title}</button>)}
        </div>
        {tab !== "購入履歴" && shop.items.some(i => i.slot) && <div className="flex flex-wrap gap-2">
          {Object.entries({ "": "全カテゴリ", ...slotLabels }).map(([key,label]) =>
            <button key={key} aria-pressed={category === key} disabled={busy}
              className="rounded-full border px-3 py-2 text-xs font-semibold aria-pressed:border-indigo-600 aria-pressed:bg-indigo-600 aria-pressed:text-white"
              onClick={() => { filter(key); confirm(""); compare(""); show(""); }}>{label}</button>)}
        </div>}
        <p role="status" className="text-sm text-indigo-800">{busy ? "確認中…" : message}</p>
        {tab === "購入履歴" && <section className="rounded-2xl border bg-white p-4">
          <h3 className="font-bold">購入履歴 · {history.length}件</h3>
          {!history.length && <p className="mt-3 text-sm text-slate-600">購入の記録はまだありません。</p>}
          <ul className="divide-y">
            {history.map(log => <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div><p className="font-semibold">{log.note}</p>
                <time dateTime={log.createdAt} className="text-xs text-slate-500">{when(log.createdAt)}</time>
              </div>
              <span className="font-bold text-slate-700">{log.coinDelta} Coin</span>
            </li>)}
          </ul>
        </section>}
        {tab !== "購入履歴" && !items.length && <p className="text-sm text-slate-600">該当する商品はありません。</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map(item => {
            const slot = item.slot ?? "frame";
            const Icon = slot === "frame" ? null : icons[slot];
            const block = purchaseBlock(shop,item);
            return <section key={item.id} className="min-w-0 space-y-3 rounded-3xl border bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-600">{slotLabels[slot]}</p>
              {slot === "frame" && preview === item.id && <div className="space-y-2 text-center text-xs text-slate-600">
                <p>現在 · {equipped?.title ?? "飾り枠なし"}</p>
                <div className="flex h-16 items-center justify-center rounded-2xl bg-slate-50 px-3 text-base font-bold">
                  <span className={frameStyle(equipped?.id)}>{snapshot.profile.displayName || "プレビュー"}</span>
                </div>
                <p>試着中 · 購入や装備は変更されません</p>
              </div>}
              {Icon ? <div className={`flex h-24 items-center justify-center gap-3 rounded-2xl ${slot === "outfit" ? "bg-indigo-50 text-indigo-800" : slot === "tabletop" ? "bg-teal-50 text-teal-800" : "bg-orange-50 text-orange-800"}`}>
                <Icon size={40} strokeWidth={1.5} aria-hidden="true" />
                <span className="text-sm font-semibold">{item.released ? slotLabels[slot] : "見本"}</span>
              </div> : <div className="flex h-24 items-center justify-center rounded-2xl bg-slate-50 px-3 font-bold">
                <span className={frameStyle(item.id)}>{snapshot.profile.displayName || "プレビュー"}</span>
              </div>}
              <h3 className="flex justify-between gap-2 font-bold">{item.title}
                <span className="text-sm">{item.equipped ? "装備中" : item.owned ? "所有済み" : item.price + " Coin"}</span>
              </h3>
              {(item.starts || item.ends) && <p className="text-xs text-slate-600">
                {item.starts && when(item.starts)+"から "}{item.ends && when(item.ends)+"まで（終了時刻を除く）"}
              </p>}
              {slot === "frame" && !item.equipped && <button className="block py-1 text-sm font-semibold text-indigo-700"
                aria-expanded={preview === item.id} disabled={busy}
                onClick={() => compare(preview === item.id ? "" : item.id)}>
                {preview === item.id ? "比較を閉じる" : "現在の見た目と比べる"}
              </button>}
              {item.owned ? <button className={button} disabled={busy} onClick={() => apply(item.equipped ? "remove" : "equip",item)}>
                {item.equipped ? "外す" : "装備する"}</button>
                : confirming === item.id && !block ? <div className="space-y-2 rounded-xl bg-indigo-50 p-3 text-sm">
                  <p>{item.price} Coinで購入しますか？</p>
                  <p>残高 {shop.balance} → {shop.balance - item.price} Coin</p>
                  <button className={button} disabled={busy} onClick={() => apply("buy",item)}>購入を確定</button>
                  <button className="ml-3 underline" disabled={busy} onClick={() => confirm("")}>やめる</button>
                </div> : <button className={button} disabled={busy || !!block}
                  onClick={() => { confirm(item.id); show(""); }}>{block || "購入内容を確認"}</button>}
            </section>;
          })}
        </div>
      </>}
  </main>;
}
