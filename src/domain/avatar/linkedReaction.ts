/**
 * アバター連携（担当A の AvatarUpdates）から届いた「確定済みの成長データ＋イベント」を、
 * アバターの反応（跳ねる・吹き出し・部屋の散らかり）に置き換えるルール。純粋関数のみ。
 *
 * 連携の約束（docs/05_AVATAR_HANDOFF.md）：
 *  - アバター側は EXP・Coin・コンディションを計算し直さない。届いた値をそのまま表示に使う
 *  - 1回の保存で複数のイベントが届くことがある → いちばん大きいもの1つにまとめて反応する
 *  - 再生できない動き（animationId）は resolveAnimation で celebrate → idle → 静止 の順に代える
 */
import type { AvatarEvent, AvatarGrowthData } from "../../types/avatar-contract";
import { resolveAnimation, type AnimationId } from "./animationCatalog";
import { MAX_CLUTTER } from "../room/roomItems";

/** 今のアバター（2.5D・お部屋）で再生できる動き。ほかの動きは「喜ぶ」で代える */
export const LOADED_ANIMATIONS: ReadonlySet<string> = new Set(["idle", "celebrate"]);

/** まとめるときの優先度（大きいほど優先） */
const PRIORITY: Record<AvatarEvent["type"], number> = {
  GOAL_COMPLETED: 6,
  STREAK_ACHIEVED: 5,
  LEVEL_UP: 4,
  ITEM_PURCHASED: 3,
  TASK_COMPLETED: 2,
  STATE_RESTORED: 1,
  CONDITION_CHANGED: 0,
};

/** 1回の保存で届いたイベントから、反応するもの1つを選ぶ（なければ null） */
export function pickMainEvent(events: readonly AvatarEvent[]): AvatarEvent | null {
  let best: AvatarEvent | null = null;
  for (const event of events) {
    if (!best || PRIORITY[event.type] > PRIORITY[best.type]) best = event;
  }
  return best;
}

/** アバターが跳ねて喜ぶイベントか（取り消し・コンディションの変化だけでは喜ばない） */
export function isCelebration(event: AvatarEvent): boolean {
  return event.type !== "STATE_RESTORED" && event.type !== "CONDITION_CHANGED";
}

/** 実際に再生する動き（今のアバターにない動きは代わりの動き。何も再生できなければ null） */
export function resolveReactionAnimation(event: AvatarEvent): AnimationId | null {
  return resolveAnimation(event.animationId ?? "idle", LOADED_ANIMATIONS);
}

/** タスクの種類ごとのひとこと（animationId から。なければ汎用） */
const TASK_LINES: Partial<Record<AnimationId, string>> = {
  brush_teeth: "歯みがき完了、えらい！",
  bath_finish: "さっぱりしたね！",
  skincare: "お手入れおつかれさま！",
  groom_hair: "身だしなみバッチリ！",
  drink_water: "水分補給できたね！",
  sleep: "しっかり休めたね！",
  study: "勉強おつかれさま！",
  read: "読書できたね！",
  clean_room: "部屋がきれいになってきた！",
  stretch: "体がほぐれたね！",
  save_coin: "コツコツ貯金、いいね！",
};

const UNIT_LABEL = { day: "日", week: "週", period: "回" } as const;

/** 届いたイベントへのひとこと */
export function getLinkedCheer(event: AvatarEvent, growth: AvatarGrowthData): string {
  switch (event.type) {
    case "TASK_COMPLETED": {
      const line = (event.animationId && TASK_LINES[event.animationId]) || "やったね！";
      const rewards = [
        event.gainedExp ? `+${event.gainedExp} EXP` : "",
        event.gainedCoins ? `+${event.gainedCoins} Coin` : "",
      ].filter(Boolean);
      return rewards.length ? `${line}（${rewards.join(" / ")}）` : line;
    }
    case "STATE_RESTORED":
      return "取り消したよ。また挑戦しよう！";
    case "LEVEL_UP":
      return `Lv.${growth.level}になったよ！力がわいてきた！`;
    case "GOAL_COMPLETED":
      return "目標達成おめでとう！理想の自分にまた一歩近づいた！";
    case "STREAK_ACHIEVED":
      return event.streak
        ? `${event.streak.count}${UNIT_LABEL[event.streak.unit]}連続達成！すごい！`
        : "連続達成！すごい！";
    case "ITEM_PURCHASED":
      return "新しいアイテムを手に入れた！";
    case "CONDITION_CHANGED":
      return growth.conditions.roomCleanliness < 60
        ? "部屋が散らかってきたかも…片付けのタスクで元に戻るよ"
        : "いい調子！部屋も気持ちもすっきり";
  }
}

/**
 * 「部屋の綺麗さ」（0〜100）から、床に散らかす物の数を決める。
 * 仕様書の段階：80〜 整った部屋 / 60〜79 小物が増える / 30〜59 本などが散らかる / 〜29 片付け対象が増える
 */
export function clutterFromCleanliness(score: number): number {
  if (score >= 80) return 0;
  if (score >= 60) return 2;
  if (score >= 45) return 3;
  if (score >= 30) return 4;
  return MAX_CLUTTER;
}
