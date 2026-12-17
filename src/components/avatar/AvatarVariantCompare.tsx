"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
/**
 * 開発用：同じ写真から段階1を何通りかで生成して見比べる（保存はしない）。
 * 今は「AI生成っぽさを減らす」試作（E1〜E3）を、本番の D1 と並べて比べる。
 *  - E1・E2 はプロンプトを変えて生成する（1枚ずつ）
 *  - E3 は D1 の画像にブラウザで手描き風の仕上げをかける（生成しないので無料枠を使わない）
 * 1回で3枚生成するので、Cloudflare の無料枠を約110 Neurons 使う。
 */
import React, { useState } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import type { AvatarConfig } from "@/domain/types";
import type { AvatarPromptVariant } from "@/domain/avatar/types";
import { DEFAULT_AVATAR_APPEARANCE, DEFAULT_AVATAR_IMAGE_STYLE, getSortedStages } from "@/domain/avatar/rules";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { loadTemplateImage, prepareReferenceImage, requestStageImage } from "@/lib/avatar/useAvatarGeneration";
import { applyIllustrationFinish } from "@/lib/image/illustrationFinish";

/** steps を順番に生成し、前の結果を次の参照画像にする（1つなら写真から直接） */
const VARIANTS: { key: string; steps: AvatarPromptVariant[]; label: string; description: string }[] = [
  { key: "d1", steps: ["animated3d"], label: "D1：今の作り方", description: "3Dアニメ映画風（本番）" },
  { key: "e1", steps: ["animated3dMatte"], label: "E1：ツヤを抑えた3D", description: "マットな質感・シンプルな照明" },
  { key: "e2", steps: ["toon3d"], label: "E2：トゥーン調3D", description: "ゲームのような、くっきりした塗りと線" },
];

/** 生成しない比較：D1 の画像に仕上げをかけたもの */
const FINISHED = { key: "e3", from: "d1", label: "E3：D1＋手描き風の仕上げ", description: "線画・マットな色・紙の粒感（生成なし）" };
const ALL = [...VARIANTS, FINISHED];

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
    setResults(Object.fromEntries(ALL.map((v) => [v.key, { status: "loading" }])));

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
          if (key === FINISHED.from) {
            const finished = await applyIllustrationFinish(image);
            setResults((r) => ({ ...r, [FINISHED.key]: { status: "done", image: finished, prompt: prompts.join("") + "\n\n（＋ブラウザで手描き風の仕上げ）" } }));
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : "生成に失敗しました";
          setResults((r) => ({
            ...r,
            [key]: { status: "error", message },
            ...(key === FINISHED.from ? { [FINISHED.key]: { status: "error", message } } : {}),
          }));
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
          段階1を AI生成っぽさを減らす案で比べる
        </button>
        <span className="text-slate-500">保存した写真を使います（保存はしません・約110 Neurons）</span>
      </div>

      {sentPhoto === null && Object.keys(results).length === 0 && !studio.referencePhoto && (
        <p className="text-amber-700">写真が保存されていません。理想の姿の設定画面で撮影してから試してください。</p>
      )}

      {(sentPhoto || Object.keys(results).length > 0) && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <figure className="space-y-1">
            <div className="aspect-square overflow-hidden rounded-xl bg-slate-100">
              {sentPhoto && <img src={sentPhoto} alt="送った写真" className="h-full w-full object-cover" />}
            </div>
            <figcaption className="font-semibold">送った写真</figcaption>
          </figure>
          {ALL.map((v) => {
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
