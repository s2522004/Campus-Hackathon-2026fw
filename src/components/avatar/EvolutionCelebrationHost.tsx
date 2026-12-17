"use client";

import React, { useState } from "react";
import { findStageById } from "@/domain/avatar/rules";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { EvolutionOverlay } from "@/components/avatar/EvolutionOverlay";

/**
 * GoalContext の進化イベント（celebration.type === "evolution"）を受けて進化演出を表示する。
 * layout.tsx に置いてあるので、どの画面でタスクを完了しても演出が出る。
 */
export function EvolutionCelebrationHost() {
  const { celebration, snapshot } = useGoalStore();
  const [closedId, setClosedId] = useState<number | null>(null);

  if (!celebration || celebration.type !== "evolution" || celebration.id === closedId) return null;

  const toStage = celebration.toStageId ? findStageById(celebration.toStageId) : null;
  if (!toStage) return null;
  const fromStage = celebration.fromStageId ? findStageById(celebration.fromStageId) : null;

  return (
    <EvolutionOverlay
      key={celebration.id}
      fromStage={fromStage}
      toStage={toStage}
      avatarConfig={snapshot.profile.avatarConfig}
      onClose={() => setClosedId(celebration.id)}
    />
  );
}
