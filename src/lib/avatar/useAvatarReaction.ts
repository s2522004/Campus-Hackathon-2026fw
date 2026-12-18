"use client";

/**
 * アバターが「今、何に反応するか」を決める。
 *  - local  : このアプリ内のお祝い（GoalContext の celebration。タスクを押した瞬間に出る）
 *  - linked : アバター連携で届いた、保存が確定したあとのイベント（avatarLink）
 *
 * 本人のデータで連携しているときは、タスク達成・レベルアップの反応を確定済みのイベントだけにする
 * （押した瞬間と確定後で2回跳ねたり、効果音が2回鳴ったりしないように）。
 * 進化（目標達成率で決まる、こちら側の仕組み）はイベントがないので local のまま。
 * 担当A の連携サンプル（ログインなしのデモ）は別のユーザーのデータなので、両方に反応する。
 */
import { useGoalStore, type CelebrationEvent } from "@/lib/storage/GoalContext";
import { useAvatarLink, type AvatarReaction } from "@/lib/avatar/avatarLink";
import { isCelebration } from "@/domain/avatar/linkedReaction";

export interface AvatarReactionSource {
  local: CelebrationEvent | null;
  linked: AvatarReaction | null;
  /** 本人のデータで連携しているか */
  realLink: boolean;
}

export function useAvatarReactionSource(): AvatarReactionSource {
  const { celebration, snapshot } = useGoalStore();
  const link = useAvatarLink();
  const realLink = !!link.growth && link.growth.userId === snapshot.profile.id;
  const local = celebration && (!realLink || celebration.type === "evolution") ? celebration : null;
  return { local, linked: link.reaction, realLink };
}

/** アバターが跳ねて喜ぶきっかけ（値が増えるたびに跳ねる） */
export function useAvatarCelebrationTrigger(): number {
  const { local, linked } = useAvatarReactionSource();
  return Math.max(local?.id ?? 0, linked && isCelebration(linked.event) ? linked.id : 0);
}
