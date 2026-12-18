"use client";

/**
 * 今、予定を詰め込みすぎてアバターが疲れているか（ホーム・アバター画面の表示と吹き出しで使う）。
 * 担当A の負担分析（goalWorkload）の結果を読むだけで、予定は変えない。
 *
 * 開発中だけ、アドレスに ?avatarTired=1 を付けると、予定に関係なく疲れた様子を確認できる。
 */
import { useEffect, useMemo, useState } from "react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { goalWorkload } from "@/domain/tasks/review";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { getAvatarFatigue, type AvatarFatigue } from "@/domain/avatar/fatigue";

const IS_DEV = process.env.NODE_ENV !== "production";

export function useAvatarFatigue(): AvatarFatigue {
  const { snapshot, isHydrated } = useGoalStore();
  const today = formatLocalDate();
  const [forced, setForced] = useState(false);
  useEffect(() => {
    if (IS_DEV) setForced(new URLSearchParams(window.location.search).get("avatarTired") === "1");
  }, []);

  return useMemo(() => {
    if (!isHydrated) return getAvatarFatigue({ minutes: 0, slots: 0 });
    const fatigue = getAvatarFatigue(goalWorkload(snapshot, new Date(today + "T12:00:00")));
    // 開発用の確認：予定が少なくても疲れた様子にする（ひとことに出す数字は今の予定のまま）
    if (forced && !fatigue.tired) return { ...fatigue, tired: true, reason: "minutes" };
    return fatigue;
  }, [snapshot, isHydrated, today, forced]);
}
