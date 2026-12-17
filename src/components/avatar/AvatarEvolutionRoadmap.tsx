"use client";

import React from "react";
import { Lock } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import { getSortedStages } from "@/domain/avatar/rules";
import { AvatarStagePortrait } from "@/components/avatar/AvatarStagePortrait";

interface AvatarEvolutionRoadmapProps {
  /** 到達済みの段階番号（達成率で決まり、下がらない） */
  currentStageNumber: number;
  avatarConfig: AvatarConfig;
}

/**
 * 「今の自分 → 理想の姿」までの全段階を並べる。
 * 未到達の中間段階は隠し、最終段階（理想の姿）だけは目標として見せる（モチベーション用・仮の方針）。
 */
export function AvatarEvolutionRoadmap({ currentStageNumber, avatarConfig }: AvatarEvolutionRoadmapProps) {
  const stages = getSortedStages();
  const last = stages[stages.length - 1];

  return (
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {stages.map((stage) => {
        const unlocked = stage.stageNumber <= currentStageNumber;
        const visible = unlocked || stage.id === last.id;
        return (
          <li key={stage.id} className={`flex flex-col items-center ${unlocked ? "" : "opacity-60"}`}>
            {visible ? (
              <AvatarStagePortrait stage={stage} avatarConfig={avatarConfig} className="w-full max-w-36" />
            ) : (
              <div className="flex w-full max-w-36 flex-col items-center gap-1.5">
                <div className="flex aspect-square w-full items-center justify-center rounded-2xl border-4 border-dashed border-slate-200 bg-slate-50">
                  <Lock className="h-6 w-6 text-slate-300" />
                </div>
                <span className="text-center text-[11px] font-semibold text-slate-500">
                  Stage {stage.stageNumber} · {stage.name}
                </span>
              </div>
            )}
            <span className="mt-1 text-[10px] text-slate-400">達成率 {stage.minAchievementRate}%〜</span>
          </li>
        );
      })}
    </ol>
  );
}
