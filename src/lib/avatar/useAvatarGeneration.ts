"use client";

/**
 * 全進化段階のアバター画像を順番に生成して保存するフック。
 * 作り方は F1「ツヤを抑えた3Dアニメ映画風＋似せる指示」（DEFAULT_AVATAR_PROMPT_VARIANT）。テンプレートは使わず、写真から直接描く。
 *  - 段階1: 顔写真から描く
 *  - 段階2〜4: 顔写真＋段階1の画像を渡し、同じキャラのまま服装と表情だけ変える
 *
 * 途中で失敗・中断したら、どこまでできたかを保存しておき（generationRun）、
 * 同じ設定でもう一度作るときは、できた段階を飛ばして続きから作る（無料枠と回数制限の節約）。
 * 設定（写真・見た目・理想の姿など）を変えたときは、段階1から作り直す（段階2〜4は段階1の画像を手本にしているため）。
 */
import { useCallback, useState } from "react";
import type { AvatarConfig } from "@/domain/types";
import type {
  AvatarGenerationRun,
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
import { getAvatarStudio, saveGenerationRun, saveStageImage } from "@/lib/storage/avatarStore";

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
  if (!res.ok) throw new AvatarRequestError(json.error ?? `画像生成に失敗しました (${res.status})`, res.status);
  return json as AvatarImageGenerateResponse;
}

/** 画像生成 API の失敗（status で「回数制限（429）」などを見分ける） */
export class AvatarRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AvatarRequestError";
  }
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

export interface AvatarGenerationParams {
  avatarConfig: AvatarConfig;
  ideal: Pick<IdealAvatarSettings, "currentDescription" | "idealDescription" | "style" | "appearance">;
  referencePhoto: string | null;
}

/** 作るときの設定の目印（同じ設定かどうかを見分けるだけなので、短いハッシュで十分） */
export function getGenerationKey(params: AvatarGenerationParams): string {
  const text = JSON.stringify([
    DEFAULT_AVATAR_PROMPT_VARIANT,
    params.referencePhoto ?? "",
    params.ideal.currentDescription,
    params.ideal.idealDescription,
    params.ideal.style,
    params.ideal.appearance ?? DEFAULT_AVATAR_APPEARANCE,
    params.referencePhoto ? null : params.avatarConfig,
  ]);
  // FNV-1a（32bit）
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}-${(hash >>> 0).toString(36)}`;
}

/** この回でできていて、まだ使える段階か（あとから別の画像で上書きされていないか） */
function isDoneInRun(run: AvatarGenerationRun, stageId: string): boolean {
  const image = getAvatarStudio().images[stageId];
  return run.doneStageIds.includes(stageId) && !!image && image.createdAt >= run.startedAt;
}

/**
 * 続きから作れる途中の記録（同じ設定で、まだ全部できていないとき）。なければ null。
 * 画面で「○○から続きを作る」と出すのに使う。
 */
export function getResumableRun(run: AvatarGenerationRun | null | undefined, key: string) {
  if (!run || run.key !== key) return null;
  const stages = getSortedStages();
  const next = stages.find((s) => !isDoneInRun(run, s.id));
  if (!next) return null;
  return { nextStageId: next.id, doneCount: stages.filter((s) => isDoneInRun(run, s.id)).length, failed: run.failedStageId !== null };
}

export function useAvatarGeneration() {
  const [progress, setProgress] = useState<AvatarGenerationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generateAll = useCallback(
    async (params: AvatarGenerationParams): Promise<boolean> => {
      const stages = getSortedStages();
      setError(null);
      let baseImage: string | null = null;

      // 同じ設定の途中の記録があれば続きから。なければ新しく始める
      const key = getGenerationKey(params);
      const saved = getAvatarStudio().generationRun;
      let run: AvatarGenerationRun =
        saved && saved.key === key
          ? { ...saved, failedStageId: null }
          : { key, startedAt: new Date().toISOString(), doneStageIds: [], failedStageId: null };
      let currentStage = stages[0];

      try {
        saveGenerationRun(run);
        const photo = await prepareReferenceImage(params.referencePhoto);
        for (const [index, stage] of stages.entries()) {
          currentStage = stage;
          setProgress({ currentStageId: stage.id, done: index, total: stages.length });

          // できている段階は作り直さない（段階1は、段階2〜4の手本として読み込む）
          if (isDoneInRun(run, stage.id)) {
            if (index === 0) baseImage = await prepareReferenceImage(getAvatarStudio().images[stage.id].dataUrl);
            continue;
          }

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
          run = { ...run, doneStageIds: [...run.doneStageIds.filter((id) => id !== stage.id), stage.id] };
          saveGenerationRun(run);
        }
        // 全部できたら途中の記録は消す（次に作るときは最初から）
        saveGenerationRun(null);
        setProgress({ currentStageId: null, done: stages.length, total: stages.length });
        return true;
      } catch (e) {
        saveGenerationRun({ ...run, failedStageId: currentStage.id });
        const reason = e instanceof Error ? e.message : "画像生成に失敗しました";
        setError(`「${currentStage.name}」の画像を作れませんでした。${reason}`);
        setProgress(null);
        return false;
      }
    },
    [],
  );

  return { generateAll, progress, error, isGenerating: progress?.currentStageId != null };
}
