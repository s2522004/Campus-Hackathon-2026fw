"use client";

/**
 * アバター機能（理想の姿・本人写真・段階ごとの画像）のブラウザ保存。
 *
 * GoalContext の snapshot に入れると、タスク完了のたびに大きな画像データを書き直すことになるため、
 * 別キーに分けて保存している。useAvatarStudio() でどのコンポーネントからも同じ値を参照できる。
 *
 * 将来 Supabase に移すときは、このファイルの load / save を差し替える（supabase/avatar.sql 参照）。
 */
import { useSyncExternalStore } from "react";
import type {
  AvatarGenerationRun,
  AvatarStageImage,
  AvatarStudioData,
  IdealAvatarSettings,
} from "@/domain/avatar/types";

const BASE_KEY = "goal_evolution_avatar_v1";
let storageKey = BASE_KEY;

// Unscoped legacy pictures have no verifiable owner. Keep them for the local demo only.
export function setAvatarOwner(id: string) {
  const next = BASE_KEY + ":" + id;
  if (next === storageKey) return;
  storageKey = next;
  cache = null;
}

const EMPTY: AvatarStudioData = { version: 1, ideal: null, referencePhoto: null, images: {} };

let cache: AvatarStudioData | null = null;
const listeners = new Set<() => void>();

function load(): AvatarStudioData {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as AvatarStudioData;
    if (parsed?.version !== 1 || typeof parsed.images !== "object") return EMPTY;
    return parsed;
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): AvatarStudioData {
  if (cache === null) cache = load();
  return cache;
}

function getServerSnapshot(): AvatarStudioData {
  return EMPTY;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // 別タブでの変更も反映する
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey) {
      cache = load();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** 保存して購読者に通知する。容量オーバー時は例外を投げる */
function commit(next: AvatarStudioData): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    throw new Error("端末の保存容量が不足しています。画像を削除してからお試しください。");
  }
  cache = next;
  listeners.forEach((l) => l());
}

export function saveIdealSettings(ideal: Omit<IdealAvatarSettings, "updatedAt">): void {
  commit({ ...getSnapshot(), ideal: { ...ideal, updatedAt: new Date().toISOString() } });
}

export function saveReferencePhoto(dataUrl: string | null): void {
  commit({ ...getSnapshot(), referencePhoto: dataUrl });
}

/** 本人写真を外部の画像生成AIに送ることへの同意（null = 取り消し。取り消すと写真も消す） */
export function savePhotoConsent(at: string | null): void {
  const current = getSnapshot();
  commit({ ...current, photoConsentAt: at, referencePhoto: at ? current.referencePhoto : null });
}

/** 4段階の画像を作っている途中の記録（null = 消す） */
export function saveGenerationRun(run: AvatarGenerationRun | null): void {
  commit({ ...getSnapshot(), generationRun: run });
}

/** 今の保存データ（フックの外で、最新の値を読みたいとき） */
export function getAvatarStudio(): AvatarStudioData {
  return getSnapshot();
}

export function saveStageImage(image: AvatarStageImage): void {
  const current = getSnapshot();
  commit({ ...current, images: { ...current.images, [image.stageId]: image } });
}

/** お部屋用の全身ちびキャラ画像を保存する */
export function saveBodyImage(image: AvatarStageImage): void {
  const current = getSnapshot();
  commit({ ...current, bodyImages: { ...(current.bodyImages ?? {}), [image.stageId]: image } });
}

export function clearStageImages(): void {
  commit({ ...getSnapshot(), images: {} });
}

export function resetAvatarStudio(): void {
  commit(EMPTY);
}

/** アバター機能の保存データを購読するフック */
export function useAvatarStudio(): AvatarStudioData {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
