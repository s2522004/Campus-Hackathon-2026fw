"use client";

import { useState, type ReactNode } from "react";
import { AvatarSubscription } from "../storage/AvatarUpdates";
import { createDemoStream, demoScenes } from "./avatarDemoStream";

// Only mounted by the dedicated local avatar demo. Never feed mock data into a signed-in account.
export function AvatarDemo({ children }: { children: ReactNode }) {
  const [stream] = useState(createDemoStream);
  const [selected, setSelected] = useState<keyof typeof demoScenes>("initial");
  const { growth, events } = demoScenes[selected];
  return (
    <AvatarSubscription.Provider value={stream.subscribe}>
      <aside className="border-b bg-slate-50 px-4 py-3 text-sm text-slate-800">
        <details>
          <summary className="cursor-pointer font-semibold">アバター連携サンプル（保存なし）</summary>
          <p className="my-2">各ボタンは独立した表示例です。ホームのタスクや残高は変わりません。</p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(demoScenes) as (keyof typeof demoScenes)[]).map(name => (
              <button key={name} type="button" aria-pressed={selected === name}
                className="rounded border px-2 py-1 aria-pressed:bg-indigo-700 aria-pressed:text-white"
                onClick={() => { setSelected(name); stream.play(name); }}>{name}</button>
            ))}
          </div>
          <output className="mt-2 block">
            Lv.{growth.level} · {growth.totalExp} EXP · {growth.coins} Coin · 負債 {growth.coinDebt} ·
            コンディション {growth.conditions.overall} · {events.map(e => e.type).join(" / ") || "初期状態"}
          </output>
        </details>
      </aside>
      {children}
    </AvatarSubscription.Provider>
  );
}
