"use client";

import React from "react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { AvatarCanvas } from "@/components/avatar/AvatarCanvas";
import { AvatarStage25D } from "@/components/avatar/AvatarStage25D";
import { getUsableBodyImage } from "@/lib/avatar/useBodyImageGeneration";

interface MainAvatarViewProps {
  avatarConfig: AvatarConfig;
  stage: EvolutionStageDefinition;
  celebrationTrigger?: number;
  heightClassName?: string;
}

/**
 * ホーム画面などに置くメインのアバター表示。
 * その段階の AI 画像があれば 2.5D 表示、まだなければ 3D 人形（写真を撮る前の仮の姿）を出す。
 * お部屋用の全身画像がその段階の分まであれば、全身で見せる（なければ胸から上の画像）。
 * 全身画像はここでは作らない（お部屋を表示したときに1枚だけ作る。無料枠の節約）。
 */
export function MainAvatarView({ avatarConfig, stage, celebrationTrigger, heightClassName }: MainAvatarViewProps) {
  const studio = useAvatarStudio();
  const image = studio.images[stage.id];
  const body = getUsableBodyImage(studio, stage.id);

  if (image) {
    return (
      <AvatarStage25D
        imageUrl={body?.dataUrl ?? image.dataUrl}
        fullBody={Boolean(body)}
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
