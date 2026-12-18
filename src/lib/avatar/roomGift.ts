"use client";

/**
 * お部屋のプレゼント（レベルアップで届く家具）を「どのレベルまで開けたか」の記録。
 * ブラウザに保存する。開けていないプレゼントがあれば RoomGiftHost が箱を出す。
 */
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "goal_evolution_room_gift_v1";
const listeners = new Set<() => void>();

/** まだ記録がなければ null */
function read(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  const level = Number(raw);
  return Number.isFinite(level) ? level : null;
}

export function setOpenedGiftLevel(level: number): void {
  window.localStorage.setItem(STORAGE_KEY, String(level));
  listeners.forEach((l) => l());
}

export function useOpenedGiftLevel(): number | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => null,
  );
}
