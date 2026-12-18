"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { useTodayProgress } from "@/lib/avatar/useTodayProgress";
import { getClutterCount } from "@/domain/room/roomItems";
import { RoomScene } from "@/components/room/RoomScene";
import { getDisplayBodyImage, useAutoBodyImage } from "@/lib/avatar/useBodyImageGeneration";

/**
 * 今の状態（レベル・進化段階・今日の残りタスク・AI 画像）からお部屋を表示する。
 * 下に「散らかり具合」のひとことを出す。
 */
export function AvatarRoomView({
  celebrationTrigger,
  heightClassName,
}: {
  celebrationTrigger?: number;
  heightClassName?: string;
}) {
  const { snapshot, progress } = useGoalStore();
  const studio = useAvatarStudio();
  const today = useTodayProgress();
  const clutter = getClutterCount(today.total, today.done);
  const stage = progress.currentStage;
  const auto = useAutoBodyImage({
    stageId: stage.id,
    studio,
    avatarConfig: snapshot.profile.avatarConfig,
  });

  return (
    <div className="relative">
      <RoomScene
        level={progress.level}
        stage={stage}
        avatarConfig={snapshot.profile.avatarConfig}
        clutterCount={clutter}
        portraitUrl={studio.images[stage.id]?.dataUrl ?? null}
        bodyImageUrl={getDisplayBodyImage(studio, stage.id)?.dataUrl ?? null}
        celebrationTrigger={celebrationTrigger}
        heightClassName={heightClassName}
      />
      {(auto.generating || auto.error) && (
        <p className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-1.5rem)] text-center rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-indigo-700 shadow-sm">
          {auto.generating
            ? "新しい姿の全身を作っています…（10〜20秒）"
            : "今日は全身の姿を作れませんでした。次に開いたときにまた作ります"}
        </p>
      )}
      <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-1.5rem)] text-center rounded-full bg-white/85 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">
        {today.total === 0 ? (
          "目標を作ると、タスクのたびに部屋が片付くよ"
        ) : clutter > 0 ? (
          <>部屋が散らかってる…タスクを終えるたびに片付くよ（あと{clutter}つ）</>
        ) : (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Sparkles className="h-3 w-3" />
            今日のタスク完了！部屋もピカピカ
          </span>
        )}
      </p>
    </div>
  );
}
