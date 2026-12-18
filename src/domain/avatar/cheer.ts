/**
 * アバターの「応援ひとこと」を選ぶ（純粋関数のみ。AI は使わない）。
 *
 *  - getIdleCheers     : ふだん表示するひとことの候補（大事な順。吹き出しをタップすると次へ）
 *  - getReactionCheer  : タスク完了・レベルアップ・進化した直後のひとこと
 *  - countStreakDays   : 何日連続でタスクを完了しているか
 *
 * 文章はあとから AI で作るように差し替えてもよい（そのときも、この入力をそのまま渡せばよい）。
 */
import type { TaskLog } from "@/domain/types";
import { formatLocalDate } from "@/domain/tasks/schedule";
import { getItemsUnlockedBetween } from "@/domain/room/roomItems";

export interface CheerContext {
  now: Date;
  /** 計算に入っている目標の数（0 なら目標がまだない） */
  goalCount: number;
  todayTotal: number;
  todayDone: number;
  streakDays: number;
  /** 全体の目標達成率（0〜100） */
  achievementRate: number;
  nextStage: { name: string; minAchievementRate: number } | null;
}

export interface CheerEvent {
  id: number;
  type: "task_complete" | "level_up" | "evolution";
  newLevel?: number;
  stageName?: string;
}

/** 次の進化まであと何%か（次の段階がなければ null） */
function gapToNext(ctx: CheerContext): number | null {
  if (!ctx.nextStage) return null;
  return Math.max(1, Math.ceil(ctx.nextStage.minAchievementRate - ctx.achievementRate));
}

function greeting(now: Date): string {
  const h = now.getHours();
  if (h >= 5 && h < 10) return "おはよう！今日もいっしょにがんばろう！";
  if (h >= 10 && h < 17) return "こんにちは！今日の調子はどう？";
  if (h >= 17 && h < 23) return "おつかれさま！今日もよくがんばったね";
  return "夜おそくまでおつかれさま。無理しすぎないでね";
}

/** ふだんのひとことの候補（先頭ほど今の状況に合っている） */
export function getIdleCheers(ctx: CheerContext): string[] {
  if (ctx.goalCount === 0) {
    return ["はじめまして！まずは目標を1つ作ってみよう", "どんな自分になりたい？いっしょに成長していこう！"];
  }

  const cheers: string[] = [];
  const remaining = ctx.todayTotal - ctx.todayDone;
  const gap = gapToNext(ctx);

  if (ctx.todayTotal > 0 && ctx.todayDone === 0) {
    cheers.push(`今日のタスクは${ctx.todayTotal}個。まずは1つだけやってみよう！`);
  } else if (remaining > 0) {
    cheers.push(`今日はあと${remaining}個！この調子でいこう`);
  } else if (ctx.todayTotal > 0) {
    cheers.push("今日のタスクは全部クリア！ゆっくり休んでね");
  }
  if (gap !== null && gap <= 10) {
    cheers.push(`もうすぐ進化！「${ctx.nextStage!.name}」まであと${gap}%`);
  }
  if (ctx.streakDays >= 2) {
    cheers.push(`${ctx.streakDays}日連続でがんばってるね！すごい！`);
  }
  if (gap !== null && gap > 10) {
    cheers.push(`次の進化「${ctx.nextStage!.name}」まであと${gap}%！`);
  }
  if (gap === null) {
    cheers.push("理想の姿にたどり着いたね！ここからもいっしょに続けよう");
  }
  cheers.push(greeting(ctx.now));
  return cheers;
}

const TASK_COMPLETE_CHEERS = ["ナイス！その調子！", "一歩前進！えらい！", "やったね！どんどん強くなってる気がする！", "いいね！続けるのが一番の力だよ"];

/**
 * 達成した直後のひとこと。
 * ctx は「完了したあと」の状態を渡す（今日の残り・達成率が反映されたもの）。
 */
export function getReactionCheer(event: CheerEvent, ctx: CheerContext): string {
  if (event.type === "evolution") {
    return `「${event.stageName ?? "新しい姿"}」に進化したよ！部屋の雰囲気も変わったみたい！`;
  }
  if (event.type === "level_up") {
    const level = event.newLevel ?? 0;
    const items = getItemsUnlockedBetween(level - 1, level);
    if (items.length > 0) return `Lv.${level}になったよ！お部屋にプレゼントが届いたみたい…！`;
    return `Lv.${level}になったよ！力がわいてきた！`;
  }
  const remaining = ctx.todayTotal - ctx.todayDone;
  if (ctx.todayTotal > 0 && remaining === 0) return "今日のタスク全部クリア！最高の一日だね！";
  const gap = gapToNext(ctx);
  if (gap !== null && gap <= 5) return `あと${gap}%で「${ctx.nextStage!.name}」に進化できそう！`;
  if (remaining > 0 && event.id % 2 === 0) return `ナイス！今日はあと${remaining}個！`;
  return TASK_COMPLETE_CHEERS[event.id % TASK_COMPLETE_CHEERS.length];
}

/** 何日連続でタスクを完了しているか（今日まだでも、昨日まで続いていれば数える） */
export function countStreakDays(taskLogs: TaskLog[], now: Date = new Date()): number {
  const days = new Set(taskLogs.map((l) => formatLocalDate(new Date(l.completedAt))));
  const cursor = new Date(now);
  if (!days.has(formatLocalDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(formatLocalDate(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
