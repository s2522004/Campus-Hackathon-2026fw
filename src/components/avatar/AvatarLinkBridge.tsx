"use client";

import { useEffect } from "react";
import { useAvatarUpdates } from "@/lib/storage/AvatarUpdates";
import { receiveAvatarUpdate, resetAvatarLink } from "@/lib/avatar/avatarLink";

/**
 * アバター連携の受け取り口（docs/05_AVATAR_HANDOFF.md の AvatarBridge にあたる）。
 * AccountGate の中に1つだけ置く。届いた成長データとイベントを avatarLink に渡すだけで、表示はしない。
 * ログインなしの通常デモでは購読先がないので、何も届かない（連携なしの表示のまま）。
 */
export function AvatarLinkBridge() {
  useAvatarUpdates(({ growth, events }) => receiveAvatarUpdate(growth, events));
  // アカウントが変わる・ログアウトするときは、前の人のデータを残さない
  useEffect(() => resetAvatarLink, []);
  return null;
}
