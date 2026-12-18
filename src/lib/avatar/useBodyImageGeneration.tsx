"use client";

/**
 * お部屋用の「全身ちびキャラ」画像を作るフック。
 * その段階のアバター画像（胸から上）を元に、同じ顔・同じ服の全身にする。1段階 1回の生成（約37 Neurons）。
 *
 * 全身画像は、お部屋・ホームのアバターを表示したときに自動で作る（useAutoBodyImage）。
 *  1. 今の段階の分がまだなければ、1枚作る
 *  2. 今の段階の分があれば、次の段階の分を前もって1枚だけ作る（進化した瞬間に全身で見せるため）
 * それより先の段階の分は作らない（無料枠の節約）。
 * 今の段階の分を作っている間、お部屋は前の段階の全身画像、アバター表示は今の段階の胸から上の画像を出す。
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getSortedStages } from "@/domain/avatar/rules";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarStageImage, AvatarStudioData } from "@/domain/avatar/types";
import { DEFAULT_AVATAR_APPEARANCE, DEFAULT_AVATAR_IMAGE_STYLE } from "@/domain/avatar/rules";
import { compressImageDataUrl } from "@/lib/image/compressImage";
import { saveBodyImage } from "@/lib/storage/avatarStore";
import { AvatarRequestError, prepareReferenceImage, requestStageImage } from "@/lib/avatar/useAvatarGeneration";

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

/**
 * 全身画像を作った結果
 *  ok      : できた
 *  busy    : ほかの全身画像を作っている途中だったので、何もしなかった
 *  limited : 今日作れる回数を使い切った（今日はもう作り直さない）
 *  failed  : 失敗した（少し待てば作り直せる）
 */
export type BodyImageResult = "ok" | "busy" | "limited" | "failed";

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
    async (params: { stageIds: string[]; studio: AvatarStudioData; avatarConfig: AvatarConfig }): Promise<BodyImageResult> => {
      // ほかで作っている途中なら何もしない（連打・自動生成との重なりで2枚作らない）
      if (runningStageGlobal !== null) return "busy";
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
        return "ok";
      } catch (e) {
        setError(e instanceof Error ? e.message : "画像生成に失敗しました");
        return e instanceof AvatarRequestError && e.status === 429 ? "limited" : "failed";
      } finally {
        setRunningStage(null);
      }
    },
    [],
  );

  return { generate, runningStageId, error };
}

/** 自動生成で、失敗したときに作り直すまで待つ時間（1回目の失敗のあと・2回目の失敗のあと）。3回失敗したらそのページでは諦める */
const RETRY_DELAYS_MS = [8_000, 30_000];
const MAX_AUTO_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

/**
 * このページを開いている間の、段階ごとの自動生成の試行状況（ホームとお部屋など、複数の表示で共有）。
 * キーは「段階:元の画像を作った時刻」なので、胸から上の画像を作り直したら新しく数え直す。
 */
const autoAttempts = new Map<string, { attempts: number; retryAt: number; stopped: boolean; inFlight: boolean }>();

/** 全身画像を作る必要があるか（胸から上の画像はあるが、それを元にした全身画像がない） */
function needsBodyImage(studio: AvatarStudioData, stageId: string): boolean {
  return !!studio.images[stageId] && !getUsableBodyImage(studio, stageId);
}

/** 次の段階の id（最後の段階なら null） */
function getNextStageId(stageId: string): string | null {
  const stages = getSortedStages();
  const index = stages.findIndex((s) => s.id === stageId);
  return index >= 0 ? (stages[index + 1]?.id ?? null) : null;
}

/**
 * 全身画像を自動で作る（お部屋・ホームのアバター表示から呼ぶ）。
 *  - 今の段階の分がなければ作る。あれば、次の段階の分を前もって1枚だけ作る（最後の段階なら作らない）
 *  - 次の段階の分は、画面には知らせず静かに作る（「作っています」の札やエラーは今の段階の分だけ出す）
 *  - ほかの全身画像を作っている途中なら、それが終わってから作る
 *  - 失敗したら少し待って作り直す（最大3回）。回数制限に達したら今日は作らない
 */
export function useAutoBodyImage(params: {
  stageId: string;
  studio: AvatarStudioData;
  avatarConfig: AvatarConfig;
}): { generating: boolean; error: string | null; willRetry: boolean } {
  const { generate, runningStageId, error } = useBodyImageGeneration();
  const { stageId, studio, avatarConfig } = params;
  const needed = needsBodyImage(studio, stageId);
  const nextStageId = getNextStageId(stageId);
  // 作る段階：今の段階の分が先。できていれば次の段階の分
  const target = needed ? stageId : nextStageId && needsBodyImage(studio, nextStageId) ? nextStageId : null;
  const key = target ? `${target}:${studio.images[target]?.createdAt}` : "";
  const currentKey = `${stageId}:${studio.images[stageId]?.createdAt}`;
  // 作り直しの時刻が来たら、もう一度判定するためのきっかけ
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!target || runningStageId !== null) return;
    const state = autoAttempts.get(key) ?? { attempts: 0, retryAt: 0, stopped: false, inFlight: false };
    // inFlight：結果（次に作り直す時刻など）を書き込むまでは次を始めない。
    // 「作っている途中」の印が外れてから結果が届くまでの一瞬に、もう1枚作ってしまうのを防ぐ
    if (state.inFlight || state.stopped || state.attempts >= MAX_AUTO_ATTEMPTS) return;
    const wait = state.retryAt - Date.now();
    if (wait > 0) {
      const timer = setTimeout(() => setRetryTick((n) => n + 1), wait);
      return () => clearTimeout(timer);
    }
    state.attempts += 1;
    state.inFlight = true;
    autoAttempts.set(key, state);
    void generate({ stageIds: [target], studio, avatarConfig }).then((result) => {
      state.inFlight = false;
      if (result === "busy") {
        // 作っていないので数えない。いま作っている分が終わったら（runningStageId が戻ったら）もう一度判定される
        state.attempts -= 1;
      } else if (result === "limited") {
        state.stopped = true;
      } else if (result === "failed") {
        state.retryAt = Date.now() + (RETRY_DELAYS_MS[state.attempts - 1] ?? 0);
      }
      setRetryTick((n) => n + 1);
    });
    // studio は保存のたびに変わるが、上の判定で二重には作らない
  }, [target, key, studio, avatarConfig, generate, runningStageId, retryTick]);

  const state = autoAttempts.get(currentKey);
  const willRetry = !!state && !state.stopped && (state.inFlight || state.attempts < MAX_AUTO_ATTEMPTS);
  return { generating: runningStageId === stageId, error: needed ? error : null, willRetry };
}

/** 全身画像の状態を知らせる小さな札（作っている途中・失敗したとき）。表示エリアの下のほうに重ねる */
export function BodyImageStatusNote({
  status,
  className = "bottom-2",
}: {
  status: { generating: boolean; error: string | null; willRetry: boolean };
  className?: string;
}) {
  if (!status.generating && !status.error) return null;
  return (
    <p
      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-1.5rem)] text-center rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-indigo-700 shadow-sm ${className}`}
    >
      {status.generating
        ? "新しい姿の全身を作っています…（10〜20秒）"
        : status.willRetry
          ? "全身の姿をうまく作れませんでした。少ししてからもう一度作ります"
          : "今日は全身の姿を作れませんでした。次に開いたときにまた作ります"}
    </p>
  );
}
