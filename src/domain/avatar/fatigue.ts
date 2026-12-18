/**
 * アバターの「疲れ」：予定を詰め込みすぎているときに、アバターを疲れた様子で表示するためのルール（純粋関数のみ）。
 *
 * 判定の元は、担当A の「複数目標の負担分析」（src/domain/tasks/review.ts の goalWorkload）。
 * 今日から7日間に残っている、進行中の目標の繰り返し予定の件数と合計時間を使う。
 * 時間未設定の予定は、分数には入らず件数にだけ入る。
 *
 * 疲れた様子は表示の工夫だけで出す（画像は作り直さない）：
 *  顔色を少し青白く・汗のしずくとどんより線・ゆっくり重い呼吸でうなだれる・吹き出しで相談をすすめる
 */

/** 疲れた様子になる基準（どちらか一方でも超えたら疲れる） */
export const AVATAR_FATIGUE_RULES = {
  /** 負担分析の対象日数 */
  days: 7,
  /** 1日あたりの予定時間の平均（分）がこれ以上 */
  dailyMinutes: 120,
  /** 1日あたりの予定件数の平均がこれ以上 */
  dailyTasks: 8,
} as const;

/** 負担分析の結果のうち、判定に使う部分 */
export interface WorkloadSummary {
  /** 7日間の残り予定の合計時間（分）。時間未設定の予定は含まない */
  minutes: number;
  /** 7日間の残り予定の件数（時間未設定も含む） */
  slots: number;
}

export interface AvatarFatigue {
  tired: boolean;
  /** 1日あたりの予定時間の平均（分・整数に丸める） */
  dailyMinutes: number;
  /** 1日あたりの予定件数の平均（小数第1位まで） */
  dailyTasks: number;
  /** どちらの基準で疲れたか（疲れていなければ null） */
  reason: "minutes" | "tasks" | null;
}

export function getAvatarFatigue(load: WorkloadSummary): AvatarFatigue {
  const { days, dailyMinutes: maxMinutes, dailyTasks: maxTasks } = AVATAR_FATIGUE_RULES;
  const minutes = Number.isFinite(load.minutes) ? Math.max(0, load.minutes) : 0;
  const slots = Number.isFinite(load.slots) ? Math.max(0, load.slots) : 0;
  const dailyMinutes = Math.round(minutes / days);
  const dailyTasks = Math.round((slots / days) * 10) / 10;
  const reason = minutes / days >= maxMinutes ? "minutes" : slots / days >= maxTasks ? "tasks" : null;
  return { tired: reason !== null, dailyMinutes, dailyTasks, reason };
}

/** 疲れているときの吹き出しのひとこと（タップで順に切り替わる） */
export function getTiredCheers(fatigue: AvatarFatigue): string[] {
  const { dailyMinutes, dailyTasks } = AVATAR_FATIGUE_RULES;
  // 量は、本当に基準を超えているときだけ伝える（開発用に疲れた様子を確認するときは数字を出さない）
  const amount =
    fatigue.dailyMinutes >= dailyMinutes
      ? `1日あたり約${fatigue.dailyMinutes}分`
      : fatigue.dailyTasks >= dailyTasks
        ? `1日あたり約${fatigue.dailyTasks}件`
        : null;
  return [
    amount
      ? `ふぅ…予定がぎっしりで、ちょっと疲れちゃった。これから7日間、${amount}の予定があるみたい`
      : "ふぅ…予定がぎっしりで、ちょっと疲れちゃった",
    "全部をがんばりすぎなくて大丈夫。優先度の低い目標から、頻度を少し減らしてみない？",
    "どう配分したらいいか、パートナーに相談してみよう",
  ];
}
