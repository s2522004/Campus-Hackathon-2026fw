"use client";

/**
 * アバター連携で届いた最新の成長データと、最後の反応を、アバターの各表示（ホーム・お部屋・吹き出し）で共有する。
 * 受け取り口（購読）は AvatarLinkBridge の1か所だけ。表示側は useAvatarLink で読むだけ。
 */
import { useSyncExternalStore } from "react";
import type { AvatarEvent, AvatarGrowthData } from "@/types/avatar-contract";
import type { AnimationId } from "@/domain/avatar/animationCatalog";
import { pickMainEvent, resolveReactionAnimation } from "@/domain/avatar/linkedReaction";

export interface AvatarReaction {
  /** 届いた時刻（GoalContext の celebration.id と同じく Date.now()。新しいほど大きい） */
  id: number;
  event: AvatarEvent;
  /** 1回の保存で届いたイベントの種類（確認用） */
  types: AvatarEvent["type"][];
  /** 実際に再生する動き（代わりの動きのこともある） */
  animation: AnimationId | null;
}

export interface AvatarLinkState {
  /** 連携しているか（ログインなしの通常デモでは false） */
  linked: boolean;
  growth: AvatarGrowthData | null;
  reaction: AvatarReaction | null;
  /** 受け取った回数（確認用） */
  received: number;
}

const EMPTY: AvatarLinkState = { linked: false, growth: null, reaction: null, received: 0 };
let state = EMPTY;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function receiveAvatarUpdate(growth: AvatarGrowthData, events: readonly AvatarEvent[]): void {
  const main = pickMainEvent(events);
  state = {
    linked: true,
    growth,
    reaction: main
      ? {
          id: Math.max(Date.now(), (state.reaction?.id ?? 0) + 1),
          event: main,
          types: events.map((e) => e.type),
          animation: resolveReactionAnimation(main),
        }
      : state.reaction,
    received: state.received + 1,
  };
  emit();
}

/** アカウントが切り替わったとき・購読をやめたとき */
export function resetAvatarLink(): void {
  state = EMPTY;
  emit();
}

export function useAvatarLink(): AvatarLinkState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => EMPTY,
  );
}
