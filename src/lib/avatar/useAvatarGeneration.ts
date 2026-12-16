"use client";

/**
 * 全進化段階のアバター画像を順番に生成して保存するフック。
 *  - 最初の段階: 本人写真（あれば）を参照して「今の自分」に似せる
 *  - 2段階目以降: 最初の段階の画像を参照して同じ人物に見えるようにする
 */
import { useCallback, useState } from "react";
import type { AvatarConfig } from "@/domain/types";
import type {
  AvatarImageGenerateRequest,
  AvatarImageGenerateResponse,
  IdealAvatarSettings,
} from "@/domain/avatar/types";
import { getSortedStages } from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { saveStageImage } from "@/lib/storage/avatarStore";

export interface AvatarGenerationProgress {
  /** 生成中の段階 ID（終わったら null） */
  currentStageId: string | null;
  done: number;
  total: number;
}

async function requestStageImage(body: AvatarImageGenerateRequest): Promise<AvatarImageGenerateResponse> {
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
async function prepareReferenceImage(dataUrl: string | null): Promise<string | null> {
  if (!dataUrl || dataUrl.startsWith("data:image/svg")) return null;
  return compressImageDataUrl(dataUrl, { maxSize: REFERENCE_MAX_SIZE, quality: 0.9, format: "jpeg" });
}

export function useAvatarGeneration() {
  const [progress, setProgress] = useState<AvatarGenerationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generateAll = useCallback(
    async (params: {
      avatarConfig: AvatarConfig;
      ideal: Pick<IdealAvatarSettings, "currentDescription" | "idealDescription" | "style">;
      referencePhoto: string | null;
    }): Promise<boolean> => {
      const stages = getSortedStages();
      setError(null);
      let baseImage: string | null = null;

      try {
        for (const [index, stage] of stages.entries()) {
          setProgress({ currentStageId: stage.id, done: index, total: stages.length });

          const rawReference = index === 0 ? params.referencePhoto : (baseImage ?? params.referencePhoto);
          const referenceImage = await prepareReferenceImage(rawReference);
          const result = await requestStageImage({
            stageId: stage.id,
            style: params.ideal.style,
            avatarConfig: params.avatarConfig,
            currentDescription: params.ideal.currentDescription,
            idealDescription: params.ideal.idealDescription,
            referenceImage,
          });

          const dataUrl = await compressImageDataUrl(result.imageDataUrl);
          if (index === 0) baseImage = dataUrl;
          saveStageImage({
            stageId: stage.id,
            dataUrl,
            provider: result.provider,
            prompt: result.prompt,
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
