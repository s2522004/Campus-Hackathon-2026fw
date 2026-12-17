"use client";

import React from "react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { AvatarCanvas } from "@/components/avatar/AvatarCanvas";
import { AvatarStage25D } from "@/components/avatar/AvatarStage25D";

interface MainAvatarViewProps {
  avatarConfig: AvatarConfig;
  stage: EvolutionStageDefinition;
  celebrationTrigger?: number;
  heightClassName?: string;
}

/**
 * ホーム画面などに置くメインのアバター表示。
 * その段階の AI 画像があれば 2.5D 表示、まだなければ 3D 人形（写真を撮る前の仮の姿）を出す。
 */
export function MainAvatarView({ avatarConfig, stage, celebrationTrigger, heightClassName }: MainAvatarViewProps) {
  const { images } = useAvatarStudio();
  const image = images[stage.id];

  if (image) {
    return (
      <AvatarStage25D
        imageUrl={image.dataUrl}
        stage={stage}
        celebrationTrigger={celebrationTrigger}
        heightClassName={heightClassName}
      />
    );
  }
  return (
    <AvatarCanvas
      avatarConfig={avatarConfig}
      stage={stage}
      celebrationTrigger={celebrationTrigger}
      heightClassName={heightClassName}
    />
  );
}

/** AI 画像があるか（「見た目を変える」の行き先を切り替えるのに使う） */
export function useHasAvatarImages(): boolean {
  return Object.keys(useAvatarStudio().images).length > 0;
}
