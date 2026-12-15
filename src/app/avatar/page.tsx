"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Palette, Sparkles, Wand2 } from "lucide-react";
import { getPreviousStage, getSortedStages } from "@/domain/avatar/rules";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { AvatarCanvas } from "@/components/avatar/AvatarCanvas";
import { AvatarCustomizerModal } from "@/components/avatar/AvatarCustomizerModal";
import { AvatarEvolutionRoadmap } from "@/components/avatar/AvatarEvolutionRoadmap";
import { AvatarStagePortrait } from "@/components/avatar/AvatarStagePortrait";
import { EvolutionOverlay } from "@/components/avatar/EvolutionOverlay";

const IS_DEV = process.env.NODE_ENV !== "production";

/** アバター画面：アバターの表示・進化状況・理想の姿 */
export default function AvatarPage() {
  const { snapshot, isHydrated, progress, updateAvatarAndProfile } = useGoalStore();
  const studio = useAvatarStudio();
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [previewStage, setPreviewStage] = useState<EvolutionStageDefinition | null>(null);

  if (!isHydrated) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">読み込み中...</div>;
  }

  const { avatarConfig } = snapshot.profile;
  const stage = progress.currentStage;
  const hasImages = Object.keys(studio.images).length > 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 3D アバター */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
          <div className="bg-gradient-to-b from-indigo-50 via-slate-50 to-white px-5 pt-5">
            <div className="flex items-center justify-between">
              <div>
                <span className="inline-flex rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                  Stage {stage.stageNumber} · {stage.name}
                </span>
                <h1 className="mt-1.5 text-lg font-bold text-slate-900">{snapshot.profile.displayName}</h1>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomizerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <Palette className="h-3.5 w-3.5 text-indigo-600" />
                見た目を変える
              </button>
            </div>
            <AvatarCanvas avatarConfig={avatarConfig} stage={stage} heightClassName="h-80 sm:h-96" />
          </div>
          <div className="border-t border-slate-100 p-5 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">{stage.title}</p>
            <p className="mt-0.5">{stage.description}</p>
            {progress.nextStage && (
              <p className="mt-1.5 font-medium text-indigo-600">
                次の進化「{progress.nextStage.name}」まであと {Math.max(1, progress.nextStage.minLevel - progress.level)} レベル（現在 Lv.{progress.level}）
              </p>
            )}
          </div>
        </section>

        {/* AI 生成アバター（現在の段階） */}
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">今のあなたのアバター</h2>
          </div>
          <div className="flex justify-center">
            <AvatarStagePortrait stage={stage} avatarConfig={avatarConfig} className="w-56" />
          </div>
          {studio.ideal ? (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">理想の姿</p>
              <p className="mt-0.5 whitespace-pre-wrap">{studio.ideal.idealDescription}</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              理想の姿を設定すると、AI が「今の自分 → 理想の姿」までの進化段階ごとの画像を作ります。
            </p>
          )}
          <Link
            href="/avatar/ideal"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Wand2 className="h-4 w-4" />
            {studio.ideal ? "理想の姿を編集・画像を作り直す" : "理想の姿を設定する"}
          </Link>
          {!hasImages && studio.ideal && (
            <p className="text-center text-[11px] text-slate-400">画像がまだ生成されていません</p>
          )}
        </section>
      </div>

      {/* 進化の道のり */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-bold text-slate-900">進化の道のり</h2>
        <AvatarEvolutionRoadmap currentLevel={progress.level} avatarConfig={avatarConfig} />
      </section>

      {/* 開発用：進化演出の確認 */}
      {IS_DEV && (
        <section className="rounded-2xl border border-dashed border-slate-300 p-4 text-xs text-slate-600">
          <p className="mb-2 font-semibold">開発用：進化演出プレビュー</p>
          <div className="flex flex-wrap gap-2">
            {getSortedStages().map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setPreviewStage(s)}
                className="rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white hover:bg-slate-700"
              >
                → {s.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {previewStage && (
        <EvolutionOverlay
          fromStage={getPreviousStage(previewStage.id)}
          toStage={previewStage}
          avatarConfig={avatarConfig}
          onClose={() => setPreviewStage(null)}
        />
      )}

      {isCustomizerOpen && (
        <AvatarCustomizerModal
          initialName={snapshot.profile.displayName}
          initialConfig={avatarConfig}
          stage={stage}
          onSave={(displayName, config) => updateAvatarAndProfile({ displayName, avatarConfig: config })}
          onClose={() => setIsCustomizerOpen(false)}
        />
      )}
    </div>
  );
}
