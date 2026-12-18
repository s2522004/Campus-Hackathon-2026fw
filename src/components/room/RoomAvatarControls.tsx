"use client";

/* eslint-disable @next/next/no-img-element -- data URL の画像をそのまま表示するため */
/**
 * お部屋のアバター（全身の姿）の一覧と、今の段階の姿の作り直し。
 * 全身の姿は、お部屋を表示したときに今の段階の分だけ自動で作る（useAutoBodyImage）。
 * 作り直しは無料枠を使うので、ボタンは控えめにして、作っている間は押せないようにしている。
 */
import React from "react";
import { Loader2, Lock, RefreshCw } from "lucide-react";
import { getSortedStages } from "@/domain/avatar/rules";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { getUsableBodyImage, useBodyImageGeneration } from "@/lib/avatar/useBodyImageGeneration";

export function RoomAvatarControls() {
  const { snapshot, progress } = useGoalStore();
  const studio = useAvatarStudio();
  const { generate, runningStageId, error } = useBodyImageGeneration();
  const stages = getSortedStages();
  const runningStage = stages.find((s) => s.id === runningStageId) ?? null;
  const hasBust = Object.keys(studio.images).length > 0;
  const currentBody = getUsableBodyImage(studio, progress.currentStage.id);

  if (!hasBust) {
    return (
      <p className="rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
        アバター画像を作ると、お部屋の中にあなたのアバターが現れます。
      </p>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-700">お部屋のアバター</p>
          <p className="text-[11px] text-slate-500">進化すると、その段階の姿が自動で届きます</p>
        </div>
        {currentBody && (
          <button
            type="button"
            disabled={runningStageId !== null}
            onClick={() =>
              generate({ stageIds: [progress.currentStage.id], studio, avatarConfig: snapshot.profile.avatarConfig })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {runningStageId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            今の姿を作り直す
          </button>
        )}
      </div>

      {/* 次の段階の分を前もって作っているときは出さない（まだ到達していない段階の名前を見せない） */}
      {runningStage && runningStage.stageNumber <= progress.currentStage.stageNumber && (
        <p className="text-xs text-indigo-600">
          「{runningStage.name}」の姿を作っています…（10〜20秒ほど）
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}

      <ul className="grid max-w-sm grid-cols-4 gap-2">
        {stages.map((s) => {
          const reached = s.stageNumber <= progress.currentStage.stageNumber;
          const body = reached ? getUsableBodyImage(studio, s.id) : null;
          const current = s.id === progress.currentStage.id;
          return (
            <li key={s.id} className="text-center">
              <div
                className={`flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border-2 bg-slate-50 ${
                  current ? "border-indigo-400" : "border-transparent"
                }`}
              >
                {body ? (
                  <img src={body.dataUrl} alt={`${s.name}の姿`} className="h-full w-full object-cover" />
                ) : reached ? (
                  <span className="px-1 text-[10px] text-slate-400">
                    {runningStageId === s.id ? "作成中…" : current ? "まもなく届きます" : "なし"}
                  </span>
                ) : (
                  <Lock className="h-4 w-4 text-slate-300" />
                )}
              </div>
              <p className={`mt-1 text-[10px] leading-tight ${reached ? "font-semibold text-slate-700" : "text-slate-400"}`}>
                {s.name}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
