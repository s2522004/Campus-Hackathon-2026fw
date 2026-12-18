"use client";

import { useEffect, useRef } from "react";
import { playEvolution, playLevelUp, playTaskComplete } from "@/lib/sound/sfx";
import { useAvatarReactionSource } from "@/lib/avatar/useAvatarReaction";

/**
 * 達成イベントに合わせて効果音を鳴らす（画面には何も表示しない）。
 * layout（AccountGate）に置いてあるので、どの画面でタスクを完了しても鳴る。
 * アプリ内のお祝いと、アバター連携で届いたイベントの両方を見る（二重に鳴らない分け方は useAvatarReactionSource）。
 */
export function CelebrationSoundHost() {
  const { local, linked } = useAvatarReactionSource();
  const played = useRef<{ local: number | null; linked: number | null } | null>(null);

  useEffect(() => {
    // 画面を開いた時点のお祝いでは鳴らさない
    if (played.current === null) {
      played.current = { local: local?.id ?? null, linked: linked?.id ?? null };
      return;
    }
    if (local && local.id !== played.current.local) {
      played.current.local = local.id;
      if (local.type === "evolution") playEvolution();
      else if (local.type === "level_up") playLevelUp();
      else playTaskComplete();
    }
    if (linked && linked.id !== played.current.linked) {
      played.current.linked = linked.id;
      const type = linked.event.type;
      if (type === "LEVEL_UP" || type === "STREAK_ACHIEVED" || type === "GOAL_COMPLETED") playLevelUp();
      else if (type === "TASK_COMPLETED" || type === "ITEM_PURCHASED") playTaskComplete();
    }
  }, [local, linked]);

  return null;
}
