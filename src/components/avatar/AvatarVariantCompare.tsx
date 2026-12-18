"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
/**
 * 開発用：同じ写真から段階1を何通りかで生成して見比べる（保存はしない）。
 * 今は E1（ツヤを抑えた3D・チームで一番人気）を、もっと本人に似せる試作（F1〜F3）と比べる。
 *  - F1：E1 に「似せる」指示を強く入れる
 *  - F2：F1 ＋ 顔のアップ写真も渡す（目・鼻・口を細かく見せる）
 *  - F3：F1 の画像の顔だけを、写真に近づけて描き直す（F1 の結果を使う2回目の生成）
 * 1回で4枚生成するので、Cloudflare の無料枠を約150 Neurons 使う。
 */
import React, { useState } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarImageGenerateRequest, AvatarPromptVariant } from "@/domain/avatar/types";
import { DEFAULT_AVATAR_APPEARANCE, DEFAULT_AVATAR_IMAGE_STYLE, getSortedStages } from "@/domain/avatar/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { prepareReferenceImage, requestStageImage } from "@/lib/avatar/useAvatarGeneration";
import { cropFaceCloseup } from "@/lib/image/cropFace";

interface CompareVariant {
  key: string;
  variant: AvatarPromptVariant;
  label: string;
  description: string;
  /** 顔のアップ写真も渡すか */
  withCloseup?: boolean;
  /** この key の結果を下書き（baseImage）にして描き直す */
  refineFrom?: string;
}

const VARIANTS: CompareVariant[] = [
  { key: "e1", variant: "animated3dMatte", label: "E1：ツヤを抑えた3D", description: "今いちばん人気の作り方" },
  { key: "f1", variant: "matteLikeness", label: "F1：E1＋似せる指示", description: "顔のパーツを細かく指定・美化しない" },
  { key: "f2", variant: "matteLikeness", withCloseup: true, label: "F2：F1＋顔のアップ", description: "目・鼻・口のアップ写真も渡す" },
  { key: "f3", variant: "likenessRefine", refineFrom: "f1", label: "F3：F1の顔を直す", description: "F1 を写真と見比べて顔だけ描き直す" },
];

type Result = { status: "loading" } | { status: "done"; image: string; prompt: string } | { status: "error"; message: string };

export function AvatarVariantCompare({ avatarConfig }: { avatarConfig: AvatarConfig }) {
  const studio = useAvatarStudio();
  const [sentPhoto, setSentPhoto] = useState<string | null>(null);
  const [closeup, setCloseup] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<string, Result>>>({});
  const isRunning = Object.values(results).some((r) => r?.status === "loading");

  async function run() {
    const stage = getSortedStages()[0];
    // 写真は、外部に送ることに同意しているときだけ送る
    const photo = await prepareReferenceImage(studio.photoConsentAt ? studio.referencePhoto : null);
    setSentPhoto(photo);
    if (!photo) {
      setResults({});
      return;
    }
    const faceCloseup = await prepareReferenceImage(await cropFaceCloseup(photo));
    setCloseup(faceCloseup);
    setResults(Object.fromEntries(VARIANTS.map((v) => [v.key, { status: "loading" }])));

    const base: Omit<AvatarImageGenerateRequest, "variant"> = {
      stageId: stage.id,
      style: studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE,
      avatarConfig,
      currentDescription: studio.ideal?.currentDescription ?? "",
      idealDescription: studio.ideal?.idealDescription ?? "",
      appearance: studio.ideal?.appearance ?? DEFAULT_AVATAR_APPEARANCE,
      referenceImage: photo,
    };
    const generate = async (v: CompareVariant, baseImage: string | null = null): Promise<string | null> => {
      try {
        const res = await requestStageImage({
          ...base,
          variant: v.variant,
          baseImage,
          faceCloseup: v.withCloseup ? faceCloseup : null,
        });
        setResults((r) => ({ ...r, [v.key]: { status: "done", image: res.imageDataUrl, prompt: res.prompt } }));
        return res.imageDataUrl;
      } catch (e) {
        const message = e instanceof Error ? e.message : "生成に失敗しました";
        setResults((r) => ({ ...r, [v.key]: { status: "error", message } }));
        return null;
      }
    };

    // 下書きのいらないものは同時に生成し、F3 は F1 ができてから描き直す
    const done: Record<string, Promise<string | null>> = {};
    for (const v of VARIANTS.filter((v) => !v.refineFrom)) done[v.key] = generate(v);
    await Promise.all([
      ...Object.values(done),
      ...VARIANTS.filter((v) => v.refineFrom).map(async (v) => {
        const draft = await done[v.refineFrom!];
        if (!draft) {
          setResults((r) => ({ ...r, [v.key]: { status: "error", message: "下書き（F1）の生成に失敗しました" } }));
          return;
        }
        await generate(v, await prepareReferenceImage(draft));
      }),
    ]);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={isRunning}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
          段階1を E1 と「似せる」試作で比べる
        </button>
        <span className="text-slate-500">保存した写真を使います（保存はしません・約150 Neurons）</span>
      </div>

      {sentPhoto === null && Object.keys(results).length === 0 && !studio.referencePhoto && (
        <p className="text-amber-700">写真が保存されていません。理想の姿の設定画面で撮影してから試してください。</p>
      )}

      {(sentPhoto || Object.keys(results).length > 0) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <figure className="space-y-1">
            <div className="aspect-square overflow-hidden rounded-xl bg-slate-100">
              {sentPhoto && <img src={sentPhoto} alt="送った写真" className="h-full w-full object-cover" />}
            </div>
            <figcaption className="font-semibold">送った写真</figcaption>
          </figure>
          <figure className="space-y-1">
            <div className="aspect-square overflow-hidden rounded-xl bg-slate-100">
              {closeup && <img src={closeup} alt="顔のアップ" className="h-full w-full object-cover" />}
            </div>
            <figcaption>
              <span className="font-semibold">顔のアップ</span>
              <span className="block text-slate-500">F2 で一緒に渡す</span>
            </figcaption>
          </figure>
          {VARIANTS.map((v) => {
            const r = results[v.key];
            return (
              <figure key={v.key} className="space-y-1">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                  {r?.status === "loading" && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
                  {r?.status === "done" && <img src={r.image} alt={v.label} className="h-full w-full object-cover" />}
                  {r?.status === "error" && <p className="p-2 text-red-600">{r.message}</p>}
                </div>
                <figcaption>
                  <span className="font-semibold">{v.label}</span>
                  <span className="block text-slate-500">{v.description}</span>
                  {r?.status === "done" && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-slate-400">プロンプト</summary>
                      <pre className="whitespace-pre-wrap break-words text-[10px] text-slate-500">{r.prompt}</pre>
                    </details>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}
