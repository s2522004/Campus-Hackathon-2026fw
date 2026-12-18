"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Palette, Route, Sofa } from "lucide-react";
import { getPreviousStage, getSortedStages } from "@/domain/avatar/rules";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { useAvatarStudio } from "@/lib/storage/avatarStore";
import { AvatarStage25D } from "@/components/avatar/AvatarStage25D";
import { useAvatarFatigue } from "@/lib/avatar/useAvatarFatigue";
import { BodyImageStatusNote, getUsableBodyImage, useAutoBodyImage } from "@/lib/avatar/useBodyImageGeneration";
import { AvatarCompanion } from "@/components/avatar/AvatarCompanion";
import { AvatarGrowthPanel } from "@/components/avatar/AvatarGrowthPanel";
import { AvatarNameEditor } from "@/components/avatar/AvatarNameEditor";
import { AvatarRoomView } from "@/components/room/AvatarRoomView";
import { RoomItemList } from "@/components/room/RoomItemList";
import { RoomAvatarControls } from "@/components/room/RoomAvatarControls";
import { GiftOverlay } from "@/components/room/GiftOverlay";
import { ROOM_ITEMS, getNextItem } from "@/domain/room/roomItems";
import { useAvatarCelebrationTrigger } from "@/lib/avatar/useAvatarReaction";
import { useAvatarLink } from "@/lib/avatar/avatarLink";
import { AvatarEvolutionRoadmap } from "@/components/avatar/AvatarEvolutionRoadmap";
import { EvolutionOverlay } from "@/components/avatar/EvolutionOverlay";
import { AvatarRefreshNotice } from "@/components/avatar/AvatarRefreshNotice";
import { AvatarVariantCompare } from "@/components/avatar/AvatarVariantCompare";
import { playEvolution, playLevelUp } from "@/lib/sound/sfx";

// 審査時の通常起動では開発パネルを出さず、担当Bの専用デモに限定。
const IS_DEV = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_AVATAR_DEMO === "1";

/** アバター画面：アバターの表示・進化状況・理想の姿 */
export default function AvatarPage() {
  const { snapshot, isHydrated, progress } = useGoalStore();
  const studio = useAvatarStudio();
  const [previewStage, setPreviewStage] = useState<EvolutionStageDefinition | null>(null);
  /** 開発用：表示する段階を一時的に切り替える（未到達の段階も確認できる） */
  const [devStageId, setDevStageId] = useState<string | null>(null);
  // アバターが跳ねるきっかけ（タスク達成など。アバター連携のイベントも含む）
  const avatarCelebration = useAvatarCelebrationTrigger();
  const avatarLink = useAvatarLink();
  /** 開発用：プレゼント箱の演出を試す */
  const [giftPreview, setGiftPreview] = useState(false);

  // 進化した直後など、今の段階の全身画像がまだなければ自動で作る（お部屋と共通・1段階1枚）
  const bodyStatus = useAutoBodyImage({
    stageId: isHydrated ? progress.currentStage.id : "",
    studio,
    avatarConfig: snapshot.profile.avatarConfig,
  });

  // 予定を詰め込みすぎているときは疲れた様子にする
  const fatigue = useAvatarFatigue();

  if (!isHydrated) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">読み込み中...</div>;
  }

  const { avatarConfig } = snapshot.profile;
  const stage = (devStageId && getSortedStages().find((s) => s.id === devStageId)) || progress.currentStage;
  const stageImageUrl = studio.images[stage.id]?.dataUrl ?? createAvatarPlaceholderDataUrl(avatarConfig, stage);
  // お部屋用の全身画像がこの段階の分まであれば、アバター表示も全身にする
  const stageBodyImage = getUsableBodyImage(studio, stage.id);

  return (
    <div className="space-y-6">
      <AvatarRefreshNotice />
      {/* 審査版では非表示 <Link href="/records/album" className="block rounded-2xl bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-800">進化アルバム · 今の姿を撮影する →</Link> */}
      {/* 審査版では非表示
      <Link href="/avatar/partner" className="block rounded-2xl border border-teal-100 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-800">
        パートナーの動物・名前・性格を選ぶ →
      </Link>
      */}
      {/* 審査版では非表示 <Link href="/shop" className="block rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-800">
        ショップ · 飾り枠や衣装、家具、背景を見る →
      </Link> */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
        {/* アバター（2.5D） */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:col-span-7">
          <div className="relative h-full bg-gradient-to-b from-indigo-50 via-slate-50 to-white px-5 pb-4 pt-5">
            <div className="flex items-center justify-between">
              <div>
                <span className="inline-flex rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                  Stage {stage.stageNumber} · {stage.name}
                </span>
                <AvatarNameEditor className="mt-1.5" />
              </div>
              {/* AI画像の見た目（肌・髪の色・メガネ）は理想の姿の設定画面で変えて作り直す */}
              <Link
                href="/avatar/ideal#appearance"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
              >
                <Palette className="h-3.5 w-3.5 text-indigo-600" />
                見た目を変える
              </Link>
            </div>
            <AvatarCompanion placement="above" />
            <AvatarStage25D
              tired={fatigue.tired}
              imageUrl={stageBodyImage?.dataUrl ?? stageImageUrl}
              fullBody={Boolean(stageBodyImage)}
              stage={stage}
              heightClassName="h-80 sm:h-[28rem]"
              celebrationTrigger={avatarCelebration}
            />
            {stage.id === progress.currentStage.id && <BodyImageStatusNote status={bodyStatus} className="bottom-4" />}
          </div>
        </section>

        <AvatarGrowthPanel stage={stage} />
      </div>

      {/* お部屋 */}
      <section id="room" className="scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center gap-2">
          <Sofa className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">お部屋</h2>
        </div>
        <p className="mb-4 mt-1 text-xs text-slate-500">
          レベルが上がると家具が届き、進化すると部屋の雰囲気が変わります。今日のタスクが残っていると散らかります。
        </p>
        <div className="overflow-hidden rounded-2xl bg-gradient-to-b from-sky-50 to-white">
          <AvatarRoomView heightClassName="h-80 sm:h-[26rem]" />
        </div>
        <div className="mt-4 space-y-4">
          <RoomAvatarControls />
          <RoomItemList level={progress.level} expToNextLevel={progress.remainingToNext} />
        </div>
      </section>

      {/* 進化の道のり */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-1 flex items-center gap-2">
          <Route className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">進化の道のり</h2>
        </div>
        <p className="mb-5 text-xs text-slate-500">目標達成率が上がると次の姿に進化します。最後の姿が「理想の自分」です。</p>
        <AvatarEvolutionRoadmap currentStageNumber={progress.currentStage.stageNumber} avatarConfig={avatarConfig} />
      </section>

      {/* 開発用：進化演出の確認 */}
      {IS_DEV && (
        <section className="rounded-2xl border border-dashed border-slate-300 p-4 text-xs text-slate-600">
          <p className="mb-2 font-semibold">開発用：アバター連携の受信状況</p>
          <div className="mb-4 rounded-lg bg-slate-50 px-3 py-2 leading-relaxed">
            {avatarLink.linked && avatarLink.growth ? (
              <>
                <p>
                  受信 {avatarLink.received} 回 · 保存版 v{avatarLink.growth.stateVersion} ·{" "}
                  {avatarLink.growth.userId === snapshot.profile.id ? "本人のデータ" : "サンプルのデータ"}
                </p>
                <p>
                  Lv.{avatarLink.growth.level} · {avatarLink.growth.totalExp} EXP · {avatarLink.growth.coins} Coin · 連続{" "}
                  {avatarLink.growth.currentStreak} · 部屋の綺麗さ {avatarLink.growth.conditions.roomCleanliness}
                </p>
                <p>
                  最後の反応：
                  {avatarLink.reaction
                    ? `${avatarLink.reaction.types.join(" / ")} → ${avatarLink.reaction.event.type}（動き：${
                        avatarLink.reaction.event.animationId ?? "なし"
                      } → ${avatarLink.reaction.animation ?? "静止"}）`
                    : "まだありません"}
                </p>
              </>
            ) : (
              <p>連携していません（ログインなしの通常デモでは届きません。npm run dev:avatar かログインして確認）</p>
            )}
          </div>
          <p className="mb-2 font-semibold">開発用：表示する段階を切り替え（未到達の段階も確認できます）</p>
          <div className="mb-4 flex flex-wrap gap-2">
            {getSortedStages().map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setDevStageId(s.id === progress.currentStage.id ? null : s.id)}
                className={`rounded-lg border px-3 py-1.5 font-semibold ${
                  s.id === stage.id ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-300 hover:bg-slate-50"
                }`}
              >
                Stage {s.stageNumber} · {s.name}
                {s.id === progress.currentStage.id && "（現在）"}
              </button>
            ))}
          </div>
          <p className="mb-2 font-semibold">開発用：作り方の比較（どれが一番本人に似るか）</p>
          <div className="mb-4">
            <AvatarVariantCompare avatarConfig={avatarConfig} />
          </div>
          <p className="mb-2 font-semibold">開発用：進化演出プレビュー</p>
          <div className="flex flex-wrap gap-2">
            {getSortedStages().map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setPreviewStage(s);
                  playEvolution();
                }}
                className="rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white hover:bg-slate-700"
              >
                → {s.name}
              </button>
            ))}
            <button
              type="button"
              onClick={playLevelUp}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-50"
            >
              レベルアップ音を鳴らす
            </button>
            <button
              type="button"
              onClick={() => setGiftPreview(true)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:bg-slate-50"
            >
              プレゼント箱を試す
            </button>
          </div>
        </section>
      )}

      {giftPreview && (
        <GiftOverlay
          level={progress.level + 1}
          items={[getNextItem(progress.level) ?? ROOM_ITEMS[ROOM_ITEMS.length - 1]]}
          onClose={() => setGiftPreview(false)}
        />
      )}

      {previewStage && (
        <EvolutionOverlay
          fromStage={getPreviousStage(previewStage.id)}
          toStage={previewStage}
          avatarConfig={avatarConfig}
          onClose={() => setPreviewStage(null)}
        />
      )}

    </div>
  );
}
