"use client";

import React, { useState } from "react";
import { Home, UserRound } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { MainAvatarView } from "@/components/avatar/MainAvatarView";
import { AvatarRoomView } from "@/components/room/AvatarRoomView";

const STORAGE_KEY = "goal_evolution_view_v1";
type View = "avatar" | "room";

/**
 * 「アバター」と「お部屋」の表示を切り替える（最後に見たほうを覚えておく）。
 * children（応援ひとことの吹き出しなど）は表示エリアの前に置く（上に並べても、重ねてもよい）。切り替えボタンとは重ならない。
 */
export function AvatarViewSwitcher({
  avatarConfig,
  stage,
  celebrationTrigger,
  children,
}: {
  avatarConfig: AvatarConfig;
  stage: EvolutionStageDefinition;
  celebrationTrigger?: number;
  children?: React.ReactNode;
}) {
  const [view, setView] = useState<View>(() =>
    typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "room" ? "room" : "avatar",
  );
  const choose = (next: View) => {
    setView(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  return (
    <div className="mt-3">
      <div className="flex justify-end">
      <div className="inline-flex rounded-xl border border-slate-200 bg-white/90 p-0.5 text-xs font-semibold shadow-sm">
        {(
          [
            { value: "avatar", label: "アバター", icon: UserRound },
            { value: "room", label: "お部屋", icon: Home },
          ] as const
        ).map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => choose(value)}
            aria-pressed={view === value}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
              view === value ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
      </div>
      <div className="relative">
        {children}
        {view === "avatar" ? (
          <MainAvatarView avatarConfig={avatarConfig} stage={stage} celebrationTrigger={celebrationTrigger} />
        ) : (
          <AvatarRoomView celebrationTrigger={celebrationTrigger} />
        )}
      </div>
    </div>
  );
}
