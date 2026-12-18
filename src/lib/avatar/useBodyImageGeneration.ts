"use client";

/**
 * お部屋用の「全身ちびキャラ」画像を作るフック。
 * その段階のアバター画像（胸から上）を元に、同じ顔・同じ服の全身にする。1段階 1回の生成（約37 Neurons）。
 *
 * 無料枠を節約するため、全身画像は「お部屋を表示したときに、今の段階の分がまだなければ1枚だけ」自動で作る
 * （useAutoBodyImage）。まだ進化していない段階の分は作らない。作っている間は前の段階の全身画像を出す。
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getSortedStages } from "@/domain/avatar/rules";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarStageImage, AvatarStudioData } from "@/domain/avatar/types";
import { DEFAULT_AVATAR_APPEARANCE, DEFAULT_AVATAR_IMAGE_STYLE } from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { saveBodyImage } from "@/lib/storage/avatarStore";
import { prepareReferenceImage, requestStageImage } from "@/lib/avatar/useAvatarGeneration";

/** 全身画像が、今のアバター画像（胸から上）を元にしたものか（作り直したあとの古い全身画像は使わない） */
export function getUsableBodyImage(studio: AvatarStudioData, stageId: string): AvatarStageImage | null {
  const body = studio.bodyImages?.[stageId];
  const bust = studio.images[stageId];
  if (!body || !bust) return null;
  return body.createdAt >= bust.createdAt ? body : null;
}

/** 表示する全身画像：今の段階の分、なければ前の段階の分（作っている途中に使う） */
export function getDisplayBodyImage(studio: AvatarStudioData, stageId: string): AvatarStageImage | null {
  const stages = getSortedStages();
  const index = stages.findIndex((s) => s.id === stageId);
  for (let i = index; i >= 0; i--) {
    const body = getUsableBodyImage(studio, stages[i].id);
    if (body) return body;
  }
  return null;
}

/**
 * 今どの段階の全身画像を作っているか（ページ全体で1つ）。
 * 自動生成とボタンの両方から呼ばれても、同時に2枚作って無料枠を余分に使わないようにする。
 */
let runningStageGlobal: string | null = null;
const runningListeners = new Set<() => void>();
function setRunningStage(stageId: string | null) {
  runningStageGlobal = stageId;
  runningListeners.forEach((l) => l());
}

export function useBodyImageGeneration() {
  const runningStageId = useSyncExternalStore(
    (listener) => {
      runningListeners.add(listener);
      return () => runningListeners.delete(listener);
    },
    () => runningStageGlobal,
    () => null,
  );
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(
    async (params: { stageIds: string[]; studio: AvatarStudioData; avatarConfig: AvatarConfig }): Promise<boolean> => {
      // ほかで作っている途中なら何もしない（連打・自動生成との重なりで2枚作らない）
      if (runningStageGlobal !== null) return false;
      setRunningStage(params.stageIds[0] ?? "");
      setError(null);
      try {
        // 写真は、外部に送ることに同意しているときだけ送る
        const photo = await prepareReferenceImage(params.studio.photoConsentAt ? params.studio.referencePhoto : null);
        for (const stageId of params.stageIds) {
          const bust = params.studio.images[stageId];
          if (!bust) continue;
          setRunningStage(stageId);
          const result = await requestStageImage({
            stageId,
            style: params.studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE,
            avatarConfig: params.avatarConfig,
            currentDescription: params.studio.ideal?.currentDescription ?? "",
            idealDescription: params.studio.ideal?.idealDescription ?? "",
            appearance: params.studio.ideal?.appearance ?? DEFAULT_AVATAR_APPEARANCE,
            referenceImage: photo,
            baseImage: await prepareReferenceImage(bust.dataUrl),
            variant: "fullBodyChibi",
          });
          saveBodyImage({
            stageId,
            dataUrl: await compressImageDataUrl(result.imageDataUrl),
            provider: result.provider,
            prompt: result.prompt,
            variant: "fullBodyChibi",
            createdAt: new Date().toISOString(),
          });
        }
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "画像生成に失敗しました");
        return false;
      } finally {
        setRunningStage(null);
      }
    },
    [],
  );

  return { generate, runningStageId, error };
}

/** このページを開いている間に、自動生成を試した段階（失敗しても同じ日に何度も試さないように） */
const attemptedStages = new Set<string>();

/** お部屋を表示しているときに、今の段階の全身画像がなければ自動で1枚だけ作る */
export function useAutoBodyImage(params: {
  stageId: string;
  studio: AvatarStudioData;
  avatarConfig: AvatarConfig;
}): { generating: boolean; error: string | null } {
  const { generate, runningStageId, error } = useBodyImageGeneration();
  const { stageId, studio, avatarConfig } = params;
  const needed = !!studio.images[stageId] && !getUsableBodyImage(studio, stageId);

  useEffect(() => {
    if (!needed) return;
    const key = `${stageId}:${studio.images[stageId]?.createdAt}`;
    if (attemptedStages.has(key)) return;
    attemptedStages.add(key);
    void generate({ stageIds: [stageId], studio, avatarConfig });
  }, [needed, stageId, studio, avatarConfig, generate]);

  return { generating: runningStageId !== null, error };
}
