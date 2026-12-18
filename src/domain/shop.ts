import type { AppDataSnapshot } from "./types";

export const slotLabels = { frame: "飾り枠", outfit: "衣装", tabletop: "卓上家具", background: "背景" } as const;
export type ShopSlot = keyof typeof slotLabels;
export type ShopItem = {
  // Absent only for the original profile_shop RPC.
  slot?: ShopSlot; released?: boolean;
  id: string; title: string; price: number; level: number;
  starts: string | null; ends: string | null; selling: boolean;
  owned: boolean; equipped: boolean;
};
export type Shop = { userId: string; balance: number; level: number; items: ShopItem[] };
export type ShopRequest = { action: "buy" | "equip" | "remove"; item: ShopItem };
export type ChangeShopItem = (request: ShopRequest, current: AppDataSnapshot,
  commit: (snapshot: AppDataSnapshot) => void) => Promise<Shop>;

export function frameStyle(id?: string | null) {
  const base = "inline-block max-w-full truncate rounded-full border-2 px-3 py-1 shadow-sm ";
  switch (id) {
    case "frame_mint": return base + "border-emerald-400 bg-gradient-to-r from-emerald-100 to-teal-50 text-emerald-900";
    case "frame_sunset": return base + "border-rose-400 bg-gradient-to-r from-amber-100 via-orange-50 to-rose-200 text-rose-900";
    case "frame_night": return base + "border-amber-300 bg-gradient-to-r from-indigo-950 via-violet-800 to-indigo-950 text-amber-100 before:content-['✦_'] after:content-['_✦']";
    default: return "truncate text-slate-900";
  }
}

export function purchaseBlock(shop: Shop, item: ShopItem) {
  if (item.owned) return "購入済み";
  if (item.released === false) return "見本 · 販売準備中";
  if (!item.selling) return "販売期間外";
  if (shop.level < item.level) return `Lv.${item.level}で解放`;
  if (shop.balance < item.price) return `あと${item.price - shop.balance} Coin必要`;
  return "";
}

// Use the amount recorded at checkout, even when the catalog price changes.
export function purchaseHistory(snapshot: AppDataSnapshot) {
  return snapshot.expLogs
    .filter(log => log.userId === snapshot.profile.id && log.sourceType === "purchase"
      && Number.isSafeInteger(log.coinDelta) && (log.coinDelta ?? 0) < 0
      && Number.isFinite(Date.parse(log.createdAt)))
    .sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
