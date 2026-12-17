"use client";

/**
 * 全進化段階のアバター画像を順番に生成して保存するフック。
 * 作り方は F1「ツヤを抑えた3Dアニメ映画風＋似せる指示」（DEFAULT_AVATAR_PROMPT_VARIANT）。テンプレートは使わず、写真から直接描く。
 *  - 段階1: 顔写真から描く
 *  - 段階2〜4: 顔写真＋段階1の画像を渡し、同じキャラのまま服装と表情だけ変える
 */
import { useCallback, useState } from "react";
import type { AvatarConfig } from "@/domain/types";
import type {
  AvatarImageGenerateRequest,
  AvatarImageGenerateResponse,
  IdealAvatarSettings,
} from "@/domain/avatar/types";
import {
  DEFAULT_AVATAR_APPEARANCE,
  DEFAULT_AVATAR_PROMPT_VARIANT,
  getAvatarTemplateUrl,
  getSortedStages,
} from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { saveStageImage } from "@/lib/storage/avatarStore";

export interface AvatarGenerationProgress {
  /** 生成中の段階 ID（終わったら null） */
  currentStageId: string | null;
  done: number;
  total: number;
}

export async function requestStageImage(body: AvatarImageGenerateRequest): Promise<AvatarImageGenerateResponse> {
  const res = await fetch("/api/avatar/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `画像生成に失敗しました (${res.status})`);
  return json as AvatarImageGenerateResponse;
}

/** 参照画像の上限サイズ。Cloudflare の FLUX.2 は「512x512 未満」が条件なので少し小さくする */
const REFERENCE_MAX_SIZE = 500;

/**
 * 参照画像を送信用に整える。
 * SVG（モック画像）は参照にならないので送らない。どの画像生成AIでも読めるよう JPEG にする。
 */
export async function prepareReferenceImage(dataUrl: string | null): Promise<string | null> {
  if (!dataUrl || dataUrl.startsWith("data:image/svg")) return null;
  return compressImageDataUrl(dataUrl, { maxSize: REFERENCE_MAX_SIZE, quality: 0.9, format: "jpeg" });
}

/** その段階のテンプレート画像を読み込み、送信用の data URL にする */
export async function loadTemplateImage(stageId: string): Promise<string> {
  const res = await fetch(getAvatarTemplateUrl(stageId));
  if (!res.ok) throw new Error(`テンプレート画像が見つかりません（${stageId}）`);
  return compressImageDataUrl(await res.blob(), { maxSize: REFERENCE_MAX_SIZE, quality: 0.9, format: "jpeg" });
}

export function useAvatarGeneration() {
  const [progress, setProgress] = useState<AvatarGenerationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generateAll = useCallback(
    async (params: {
      avatarConfig: AvatarConfig;
      ideal: Pick<IdealAvatarSettings, "currentDescription" | "idealDescription" | "style" | "appearance">;
      referencePhoto: string | null;
    }): Promise<boolean> => {
      const stages = getSortedStages();
      setError(null);
      let baseImage: string | null = null;

      try {
        const photo = await prepareReferenceImage(params.referencePhoto);
        for (const [index, stage] of stages.entries()) {
          setProgress({ currentStageId: stage.id, done: index, total: stages.length });

          const result = await requestStageImage({
            stageId: stage.id,
            style: params.ideal.style,
            avatarConfig: params.avatarConfig,
            currentDescription: params.ideal.currentDescription,
            idealDescription: params.ideal.idealDescription,
            appearance: params.ideal.appearance ?? DEFAULT_AVATAR_APPEARANCE,
            referenceImage: photo,
            baseImage: index === 0 ? null : baseImage,
            variant: DEFAULT_AVATAR_PROMPT_VARIANT,
          });

          const dataUrl = await compressImageDataUrl(result.imageDataUrl);
          if (index === 0) baseImage = await prepareReferenceImage(dataUrl);
          saveStageImage({
            stageId: stage.id,
            dataUrl,
            provider: result.provider,
            prompt: result.prompt,
            variant: DEFAULT_AVATAR_PROMPT_VARIANT,
            createdAt: new Date().toISOString(),
          });
        }
        setProgress({ currentStageId: null, done: stages.length, total: stages.length });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "画像生成に失敗しました");
        setProgress(null);
        return false;
      }
    },
    [],
  );

  return { generateAll, progress, error, isGenerating: progress?.currentStageId != null };
}
