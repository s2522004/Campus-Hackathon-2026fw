"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircleHeart } from "lucide-react";
import { useGoalStore } from "@/lib/storage/GoalContext";
import { isTaskCompletedInCurrentPeriod, isTaskForToday } from "@/domain/tasks/schedule";
import { countStreakDays, getIdleCheers, getReactionCheer, type CheerContext } from "@/domain/avatar/cheer";
import { getLinkedCheer } from "@/domain/avatar/linkedReaction";
import { useAvatarLink } from "@/lib/avatar/avatarLink";
import { useAvatarReactionSource } from "@/lib/avatar/useAvatarReaction";
import { useAvatarFatigue } from "@/lib/avatar/useAvatarFatigue";
import { getTiredCheers } from "@/domain/avatar/fatigue";

/** 達成直後のひとことを出しておく時間 */
const REACTION_MS = 6000;

/**
 * 「応援ひとこと」の吹き出しと、達成時の「+15 EXP」。親要素に relative を付け、その中に置く。
 *  - placement="above"：アバター表示の上に吹き出し用の場所（2行分）を取って置く。アバターの頭と重ならない。
 *                       アバター表示より前に置くこと
 *  - placement="overlay"：アバター表示に重ねて置く（位置は className で指定）
 * 「+15 EXP」はどちらでもアバター表示に重ねて浮かべる。
 *  - ふだん：今の状況に合ったひとこと（吹き出しをタップすると次のひとことへ）
 *  - タスク完了・レベルアップ・進化の直後：それに反応したひとことを数秒出す
 *    （アバター連携で届いたイベントにも反応する。どちらに反応するかは useAvatarReactionSource）
 *  - 予定を詰め込みすぎているとき：疲れたひとことに変わり、横に「相談する」への案内を出す
 */
export function AvatarCompanion({
  className = "left-3 top-24",
  placement = "overlay",
}: { className?: string; placement?: "above" | "overlay" } = {}) {
  const { snapshot, evolution } = useGoalStore();
  const { growth } = useAvatarLink();
  const { local, linked } = useAvatarReactionSource();
  const fatigue = useAvatarFatigue();
  const [idleIndex, setIdleIndex] = useState(0);
  // この画面を開く前のお祝いには反応しない
  const [initialIds] = useState(() => [local?.id ?? null, linked?.id ?? null]);
  const [expiredId, setExpiredId] = useState<number | null>(null);

  const ctx: CheerContext = useMemo(() => {
    const todays = snapshot.tasks.filter((t) => isTaskForToday(t, snapshot.taskLogs));
    return {
      now: new Date(),
      goalCount: evolution.goals.length,
      todayTotal: todays.length,
      todayDone: todays.filter((t) => isTaskCompletedInCurrentPeriod(t, snapshot.taskLogs)).length,
      streakDays: snapshot.streakState ? (snapshot.streakState.records.find(r => r.scope === "user")?.current ?? 0) : countStreakDays(snapshot.taskLogs),
      achievementRate: evolution.achievementRate,
      nextStage: evolution.nextStage,
    };
  }, [snapshot.tasks, snapshot.taskLogs, snapshot.streakState, evolution]);

  // 新しいほう（id が大きいほう）に反応する
  const fresh = (id: number | undefined) => id !== undefined && !initialIds.includes(id) && id !== expiredId;
  const activeLocal = local && fresh(local.id) ? local : null;
  const activeLinked = linked && growth && fresh(linked.id) ? linked : null;
  const active =
    activeLinked && (!activeLocal || activeLinked.id > activeLocal.id)
      ? {
          id: activeLinked.id,
          text: getLinkedCheer(activeLinked.event, growth!),
          exp: activeLinked.event.type === "TASK_COMPLETED" ? (activeLinked.event.gainedExp ?? 0) : 0,
        }
      : activeLocal
        ? { id: activeLocal.id, text: getReactionCheer(activeLocal, ctx), exp: activeLocal.expGained }
        : null;
  const activeId = active?.id ?? null;

  useEffect(() => {
    if (activeId === null) return;
    const timer = window.setTimeout(() => setExpiredId(activeId), REACTION_MS);
    return () => window.clearTimeout(timer);
  }, [activeId]);

  const idleCheers = fatigue.tired ? getTiredCheers(fatigue) : getIdleCheers(ctx);
  const showConsult = fatigue.tired && !active;
  const text = active ? active.text : idleCheers[idleIndex % idleCheers.length];

  const bubble = (
    <button
      type="button"
      onClick={() => {
        if (active) setExpiredId(active.id);
        else setIdleIndex((i) => i + 1);
      }}
      aria-live="polite"
      title="タップすると次のひとこと"
      className={`${placement === "above" ? "relative max-w-full" : `absolute ${className} max-w-[55%]`} z-10 rounded-2xl rounded-bl-sm border px-3 py-2 text-left text-xs font-semibold leading-relaxed shadow-sm transition-colors sm:text-[13px] ${
        active
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-slate-200 bg-white/90 text-slate-700 hover:bg-white"
      }`}
    >
      {text}
    </button>
  );

  // 疲れているときだけ出す、相談チャットへの案内
  const consult = showConsult ? (
    <Link
      href="/coach"
      className="z-10 inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-200 bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50"
    >
      <MessageCircleHeart className="h-3.5 w-3.5" />
      相談する
    </Link>
  ) : null;

  return (
    <>
      {placement === "above" ? (
        // 2行分の高さを取っておき、ひとことが変わってもアバターが上下に動かないようにする
        <div className="flex min-h-[3.75rem] flex-wrap items-end gap-1.5">
          {bubble}
          {consult}
        </div>
      ) : (
        <>
          {bubble}
          {consult && <div className={`absolute ${className} mt-16`}>{consult}</div>}
        </>
      )}
      {active && active.exp > 0 && <FloatingExp key={active.id} amount={active.exp} />}
    </>
  );
}

/** 「+15 EXP」がアバターの上にふわっと浮かんで消える */
function FloatingExp({ amount }: { amount: number }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animation = el.animate(
      reduceMotion
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "translate(-50%, 10px) scale(0.8)" },
            { opacity: 1, transform: "translate(-50%, -10px) scale(1.1)", offset: 0.2 },
            { opacity: 1, transform: "translate(-50%, -40px) scale(1)", offset: 0.7 },
            { opacity: 0, transform: "translate(-50%, -70px) scale(1)" },
          ],
      { duration: 1800, easing: "ease-out", fill: "forwards" },
    );
    return () => animation.cancel();
  }, []);

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute left-1/2 top-1/3 z-10 -translate-x-1/2 text-xl font-extrabold text-amber-500 opacity-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
    >
      +{amount} EXP
    </div>
  );
}
