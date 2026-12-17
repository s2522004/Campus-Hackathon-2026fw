"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
/**
 * 開発用：同じ写真から段階1を3通りの絵柄で生成して見比べる（保存はしない）。
 * 「本人と分かる（C1 厚塗り）」と「毎日見たい（C3 デフォルメ）」の中間を、実際の顔で確かめるためのもの。
 * 1回で4枚生成する（D3 は2段階）ので、Cloudflare の無料枠を約130 Neurons 使う。
 */
import React, { useState } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarPromptVariant } from "@/domain/avatar/types";
import { DEFAULT_AVATAR_APPEARANCE, DEFAULT_AVATAR_IMAGE_STYLE, getSortedStages } from "@/domain/avatar/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { loadTemplateImage, prepareReferenceImage, requestStageImage } from "@/lib/avatar/useAvatarGeneration";

/** steps を順番に生成し、前の結果を次の参照画像にする（1つなら写真から直接） */
const VARIANTS: { key: string; steps: AvatarPromptVariant[]; label: string; description: string }[] = [
  { key: "d1", steps: ["animated3d"], label: "D1：3Dアニメ映画風", description: "似ているのにかわいい中間" },
  { key: "d2", steps: ["chibiLikeness"], label: "D2：似せ重視のデフォルメ", description: "C3 の顔の形などを写真どおりに" },
  { key: "d3", steps: ["painted", "chibi"], label: "D3：2段階で変換", description: "C1 を描いてから C3 の絵柄に" },
];

type Result = { status: "loading" } | { status: "done"; image: string; prompt: string } | { status: "error"; message: string };

export function AvatarVariantCompare({ avatarConfig }: { avatarConfig: AvatarConfig }) {
  const studio = useAvatarStudio();
  const [sentPhoto, setSentPhoto] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<string, Result>>>({});
  const isRunning = Object.values(results).some((r) => r?.status === "loading");

  async function run() {
    const stage = getSortedStages()[0];
    const photo = await prepareReferenceImage(studio.referencePhoto);
    setSentPhoto(photo);
    if (!photo) {
      setResults({});
      return;
    }
    const templateImage = await loadTemplateImage(stage.id);
    setResults(Object.fromEntries(VARIANTS.map((v) => [v.key, { status: "loading" }])));

    // 3通りを同時に生成する（D3 の中は順番に）
    await Promise.all(
      VARIANTS.map(async ({ key, steps }) => {
        try {
          let reference: string | null = photo;
          let image = "";
          const prompts: string[] = [];
          for (const variant of steps) {
            const res = await requestStageImage({
              stageId: stage.id,
              style: studio.ideal?.style ?? DEFAULT_AVATAR_IMAGE_STYLE,
              avatarConfig,
              currentDescription: studio.ideal?.currentDescription ?? "",
              idealDescription: studio.ideal?.idealDescription ?? "",
              appearance: studio.ideal?.appearance ?? DEFAULT_AVATAR_APPEARANCE,
              referenceImage: reference,
              templateImage,
              variant,
            });
            image = res.imageDataUrl;
            prompts.push(res.prompt);
            reference = await prepareReferenceImage(image);
          }
          setResults((r) => ({ ...r, [key]: { status: "done", image, prompt: prompts.join("\n\n----\n\n") } }));
        } catch (e) {
          const message = e instanceof Error ? e.message : "生成に失敗しました";
          setResults((r) => ({ ...r, [key]: { status: "error", message } }));
        }
      }),
    );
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
          段階1を3通りの絵柄で生成して比べる
        </button>
        <span className="text-slate-500">保存した写真を使います（保存はしません・約130 Neurons）</span>
      </div>

      {sentPhoto === null && Object.keys(results).length === 0 && !studio.referencePhoto && (
        <p className="text-amber-700">写真が保存されていません。理想の姿の設定画面で撮影してから試してください。</p>
      )}

      {(sentPhoto || Object.keys(results).length > 0) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <figure className="space-y-1">
            <div className="aspect-square overflow-hidden rounded-xl bg-slate-100">
              {sentPhoto && <img src={sentPhoto} alt="送った写真" className="h-full w-full object-cover" />}
            </div>
            <figcaption className="font-semibold">送った写真</figcaption>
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
