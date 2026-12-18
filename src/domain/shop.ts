import type { AppDataSnapshot } from "./types";

export type Frame = {
  id: string; title: string; price: number; level: number;
  starts: string | null; ends: string | null; selling: boolean;
  owned: boolean; equipped: boolean;
};
export type Shop = { userId: string; balance: number; level: number; items: Frame[] };
export type FrameRequest = { action: "buy" | "equip" | "remove"; frame: Frame };
export type ChangeFrame = (request: FrameRequest, current: AppDataSnapshot,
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

export function purchaseBlock(shop: Shop, frame: Frame) {
  if (frame.owned) return "購入済み";
  if (!frame.selling) return "販売期間外";
  if (shop.level < frame.level) return `Lv.${frame.level}で解放`;
  if (shop.balance < frame.price) return `あと${frame.price - shop.balance} Coin必要`;
  return "";
}
