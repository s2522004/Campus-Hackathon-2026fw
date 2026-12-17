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
        const current = stage.stageNumber === currentStageNumber;
        return (
          <li key={stage.id} className="flex flex-col items-center">
            <div className={`relative w-full max-w-36 ${unlocked ? "" : "opacity-60"}`}>
              {visible ? (
                <AvatarStagePortrait stage={stage} avatarConfig={avatarConfig} className="w-full" showLabel={false} />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center rounded-2xl border-4 border-dashed border-slate-200 bg-slate-50">
                  <Lock className="h-6 w-6 text-slate-300" />
                </div>
              )}
              {current && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                  今ここ
                </span>
              )}
              {!unlocked && stage.id === last.id && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                  理想の姿
                </span>
              )}
            </div>
            <p className={`mt-2 text-center text-[11px] leading-tight ${unlocked ? "text-slate-700" : "text-slate-400"}`}>
              <span className="block text-[10px] font-semibold">Stage {stage.stageNumber}</span>
              <span className="block font-bold">{stage.name}</span>
            </p>
            <span className="mt-0.5 text-[10px] text-slate-400">達成率 {stage.minAchievementRate}%〜</span>
          </li>
        );
      })}
    </ol>
  );
}
