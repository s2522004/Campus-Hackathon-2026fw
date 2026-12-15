"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
import React from "react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";
import { useAvatarStudio } from "@/lib/storage/avatarStore";

interface AvatarStagePortraitProps {
  stage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
  className?: string;
  showLabel?: boolean;
}

/**
 * 進化段階の AI 生成画像を表示する（未生成ならプレースホルダー）。
 * ホーム画面など他の画面に置くこともできる。
 */
export function AvatarStagePortrait({
  stage,
  avatarConfig,
  className = "w-40",
  showLabel = true,
}: AvatarStagePortraitProps) {
  const { images } = useAvatarStudio();
  const image = images[stage.id];

  return (
    <figure className={`${className} flex flex-col items-center gap-1.5`}>
      <div
        className="aspect-square w-full overflow-hidden rounded-2xl border-4 bg-white shadow-sm"
        style={{ borderColor: stage.visualTraits.auraColor }}
      >
        <img
          src={image?.dataUrl ?? createAvatarPlaceholderDataUrl(avatarConfig, stage)}
          alt={`${stage.name}のアバター`}
          className="h-full w-full object-cover"
        />
      </div>
      {showLabel && (
        <figcaption className="text-center text-[11px] font-semibold text-slate-700">
          Stage {stage.stageNumber} · {stage.name}
          {!image && <span className="block font-normal text-slate-400">未生成</span>}
        </figcaption>
      )}
    </figure>
  );
}
