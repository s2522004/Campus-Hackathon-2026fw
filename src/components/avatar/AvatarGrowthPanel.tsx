"use client";

import React from "react";
import Link from "next/link";
import { TrendingUp, Wand2 } from "lucide-react";
import { getSortedStages } from "@/domain/avatar/rules";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";

/**
 * アバター画面の右側：レベル・目標達成率（進化までの道のり）・今の段階・理想の姿をまとめて見せる。
 * stage は表示中の段階（開発用の段階切り替えにも合わせる）。
 */
export function AvatarGrowthPanel({ stage }: { stage: EvolutionStageDefinition }) {
  const { progress, evolution } = useGoalStore();
  const studio = useAvatarStudio();
  const stages = getSortedStages();
  const rate = Math.max(0, Math.min(100, evolution.achievementRate));
  const next = progress.nextStage;
  const hasImages = Object.keys(studio.images).length > 0;

  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-5">
      <div className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-indigo-600" />
        <h2 className="text-lg font-bold text-slate-900">成長の記録</h2>
      </div>

      {/* レベル（家具が届く） */}
      <div>
        <div className="flex items-end justify-between">
          <p className="text-3xl font-black tracking-tight text-slate-900">Lv.{progress.level}</p>
          <p className="text-xs font-semibold text-slate-500">
            {progress.nextLevelExp === null ? (
              <span className="text-indigo-600">最高レベル！</span>
            ) : (
              <>
                次のレベルまで{" "}
                <span className="text-indigo-600">
                  {progress.currentLevelExp} / {progress.nextLevelExp} EXP
                </span>
              </>
            )}
          </p>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
            style={{ width: `${progress.progressPercent}%` }}
          />
        </div>
      </div>

      {/* 目標達成率（進化する） */}
      <div>
        <div className="flex items-end justify-between">
          <p className="text-xs font-semibold text-slate-500">目標達成率</p>
          <p className="text-sm font-bold text-emerald-600">{Math.floor(rate)}%</p>
        </div>
        <div className="relative mt-2 h-2.5 rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500"
            style={{ width: `${rate}%` }}
          />
          {stages.slice(1).map((s) => (
            <span
              key={s.id}
              className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-white ring-1 ring-slate-300"
              style={{ left: `${s.minAchievementRate}%` }}
            />
          ))}
        </div>
        <div className="relative mt-1.5 h-8 text-[10px]">
          {stages.map((s, i) => {
            const reached = s.stageNumber <= progress.currentStage.stageNumber;
            return (
              <span
                key={s.id}
                className={`absolute whitespace-nowrap leading-tight ${i === 0 ? "left-0" : "-translate-x-1/2 text-center"} ${
                  reached ? "font-bold text-emerald-700" : "text-slate-400"
                }`}
                style={i === 0 ? undefined : { left: `${s.minAchievementRate}%` }}
              >
                {s.minAchievementRate}%
                <span className="block">{s.name}</span>
              </span>
            );
          })}
        </div>
        <p className="mt-2 text-xs font-medium text-indigo-600">
          {next
            ? `次の進化「${next.name}」まであと ${Math.max(1, Math.ceil(next.minAchievementRate - rate))}%`
            : "最後の段階まで進化しました！"}
        </p>
      </div>

      {/* 今の段階 */}
      <div className="rounded-2xl bg-slate-50 p-4 text-xs text-slate-600">
        <p className="font-bold text-slate-800">
          Stage {stage.stageNumber} · {stage.name}「{stage.title}」
        </p>
        <p className="mt-1 leading-relaxed">{stage.description}</p>
      </div>

      {/* 理想の姿 */}
      <div className="mt-auto space-y-2">
        {studio.ideal ? (
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs text-slate-600">
            <p className="font-bold text-indigo-800">理想の姿</p>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed">{studio.ideal.idealDescription}</p>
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
      </div>
    </section>
  );
}
