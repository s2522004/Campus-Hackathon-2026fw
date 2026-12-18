"use client";

import React from "react";
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { AvatarCanvas } from "@/components/avatar/AvatarCanvas";
import { AvatarStage25D } from "@/components/avatar/AvatarStage25D";
import { useAvatarFatigue } from "@/lib/avatar/useAvatarFatigue";
import { BodyImageStatusNote, getUsableBodyImage, useAutoBodyImage } from "@/lib/avatar/useBodyImageGeneration";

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
 * 今の段階（進化した直後など）の全身画像がまだなければ、ここでも自動で1枚だけ作る（お部屋と共通・1段階1枚）。
 * 作っている間は胸から上の画像を出し、できしだい全身に切り替える。
 */
export function MainAvatarView({ avatarConfig, stage, celebrationTrigger, heightClassName }: MainAvatarViewProps) {
  const studio = useAvatarStudio();
  const image = studio.images[stage.id];
  const body = getUsableBodyImage(studio, stage.id);
  // まだ到達していない段階（開発用の表示など）の全身画像は作らない
  const { progress } = useGoalStore();
  const isCurrentStage = stage.id === progress.currentStage.id;
  const auto = useAutoBodyImage({
    stageId: isCurrentStage ? stage.id : "",
    studio,
    avatarConfig,
  });

  // 予定を詰め込みすぎているときは疲れた様子にする
  const fatigue = useAvatarFatigue();

  if (image) {
    return (
      <div className="relative">
        <AvatarStage25D
          tired={fatigue.tired}
          imageUrl={body?.dataUrl ?? image.dataUrl}
          fullBody={Boolean(body)}
          stage={stage}
          celebrationTrigger={celebrationTrigger}
          heightClassName={heightClassName}
        />
        <BodyImageStatusNote status={auto} />
      </div>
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
