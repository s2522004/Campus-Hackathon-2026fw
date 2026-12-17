"use client";

import { useEffect, useRef } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { playEvolution, playLevelUp, playTaskComplete } from "@/lib/sound/sfx";

/**
 * GoalContext の達成イベントに合わせて効果音を鳴らす（画面には何も表示しない）。
 * layout.tsx に置いてあるので、どの画面でタスクを完了しても鳴る。
 */
export function CelebrationSoundHost() {
  const { celebration } = useGoalStore();
  const playedId = useRef<number | null>(null);

  useEffect(() => {
    if (!celebration || celebration.id === playedId.current) return;
    playedId.current = celebration.id;
    if (celebration.type === "evolution") playEvolution();
    else if (celebration.type === "level_up") playLevelUp();
    else playTaskComplete();
  }, [celebration]);

  return null;
}
