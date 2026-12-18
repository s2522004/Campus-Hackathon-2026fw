"use client";

import React, { useEffect } from "react";
import { getItemsUnlockedBetween } from "@/domain/room/roomItems";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { setOpenedGiftLevel, useOpenedGiftLevel } from "@/lib/avatar/roomGift";
import { GiftOverlay } from "@/components/room/GiftOverlay";

/**
 * レベルアップで家具が届いたら、プレゼント箱を出す（タップで開ける）。
 * layout.tsx に置いてあるので、どの画面でレベルアップしても出る。
 * 進化演出（z-index 60）より下に出すので、進化と同時のときは進化演出を閉じたあとに箱が見える。
 */
export function RoomGiftHost() {
  const { progress, isHydrated } = useGoalStore();
  const opened = useOpenedGiftLevel();
  const level = progress.level;
  const items = opened !== null && level > opened ? getItemsUnlockedBetween(opened, level) : [];

  useEffect(() => {
    if (!isHydrated) return;
    // 初めて使うとき・データをリセットしてレベルが下がったとき：今のレベルまで開けたことにする
    // （すでに部屋にある家具をプレゼントとして出さない）
    if (opened === null || level < opened) setOpenedGiftLevel(level);
    // 家具が届かないレベルアップ：箱は出さずに記録だけ進める
    else if (level > opened && getItemsUnlockedBetween(opened, level).length === 0) setOpenedGiftLevel(level);
  }, [isHydrated, opened, level]);

  if (!isHydrated || items.length === 0) return null;

  return <GiftOverlay key={level} level={level} items={items} onClose={() => setOpenedGiftLevel(level)} />;
}
