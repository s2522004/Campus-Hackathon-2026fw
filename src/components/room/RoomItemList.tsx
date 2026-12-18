"use client";

import React from "react";
import { Check, Gift } from "lucide-react";
import { ROOM_ITEMS } from "@/domain/room/roomItems";

/**
 * 家具の一覧。届いたものだけ名前を見せ、まだのものは「？？？」（何が届くかはお楽しみ）。
 * 届いたときは RoomGiftHost のプレゼント箱で開ける。
 */
export function RoomItemList({ level, expToNextLevel }: { level: number; expToNextLevel: number | null }) {
  const unlockedCount = ROOM_ITEMS.filter((item) => item.unlockLevel <= level).length;
  const complete = unlockedCount === ROOM_ITEMS.length;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-rose-50 to-violet-50 px-4 py-3">
        <span className="flex h-10 w-10 shrink-0 animate-bounce items-center justify-center rounded-xl bg-white text-rose-500 shadow-sm [animation-duration:2s] motion-reduce:animate-none">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 text-xs">
          {complete ? (
            <p className="font-bold text-amber-900">家具が全部そろったよ！ここまで本当によくがんばったね！</p>
          ) : (
            <>
              <p className="font-bold text-amber-900">レベルアップすると、お部屋に何かが届くかも…？</p>
              <p className="mt-0.5 text-slate-600">
                {expToNextLevel !== null && (
                  <>
                    次のレベルまであと <span className="font-bold text-indigo-600">{expToNextLevel} EXP</span>。
                  </>
                )}
                届いたプレゼントは開けてのお楽しみ！
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-700">お部屋の家具</p>
        <p className="text-xs font-semibold text-slate-500">
          <span className="text-emerald-600">{unlockedCount}</span> / {ROOM_ITEMS.length} こ
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {ROOM_ITEMS.map((item) => {
          const unlocked = item.unlockLevel <= level;
          return unlocked ? (
            <li
              key={item.id}
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900"
            >
              <span className="text-lg leading-none" aria-hidden="true">
                {item.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold">{item.name}</span>
                  <Check className="h-3.5 w-3.5 shrink-0" />
                </div>
                <div className="mt-0.5 text-[10px] text-emerald-800/80">{item.description}</div>
              </div>
            </li>
          ) : (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-400"
            >
              <Gift className="h-4 w-4 shrink-0 text-slate-300" />
              <div>
                <div className="font-semibold tracking-widest">？？？</div>
                <div className="mt-0.5 text-[10px]">まだひみつ</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
