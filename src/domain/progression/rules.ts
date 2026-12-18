/**
 * 経験値・レベル・アバター進化ルールの定義ファイル。
 *
 * 【拡張設計方針】
 * - 数値や進化段階をコード全体に散らさず、このファイルの設定オブジェクトに集約している。
 * - 将来 DB マスタテーブルや管理画面から動的に読み込む場合も、
 *   このモジュールの関数シグネチャを維持したまま差し替え可能。
 */

export interface EvolutionStageDefinition {
  id: string;
  stageNumber: number;
  name: string;
  title: string;
  /** 旧ルール（レベルで進化）の境目。今は進化には使わない（達成率で進化する） */
  minLevel: number;
  /** この段階に進化する全体の目標達成率（0〜100）。計算は src/domain/progression/achievement.ts */
  minAchievementRate: number;
  description: string;
  /** Three.js アバター演出パラメータ */
  visualTraits: {
    auraColor: string;
    auraIntensity: number;
    hasCrownOrHalo: boolean;
    hasShoulderArmor: boolean;
    hasFloatingOrbs: boolean;
    scaleMultiplier: number;
  };
}

export interface ProgressionConfig {
  /** 進化段階の定義リスト（minLevel の昇順） */
  evolutionStages: EvolutionStageDefinition[];
}

/** 目標達成率の計算ルール（achievement.ts で使う） */
export const ACHIEVEMENT_RULES = {
  /** 期限のない目標で、毎日・毎週タスクの予定回数を数える期間（4週間 = 毎日28回・毎週4回） */
  defaultPeriodDays: 28,
} as const;

export const PROGRESSION_CONFIG: ProgressionConfig = {
  evolutionStages: [
    {
      id: "seedling",
      stageNumber: 1,
      name: "新人",
      title: "はじめの一歩",
      minLevel: 1,
      minAchievementRate: 0,
      description: "目標に向けて動き始めたばかり。小さな積み重ねが、これからの力になります。",
      visualTraits: {
        auraColor: "#38bdf8",
        auraIntensity: 0.15,
        hasCrownOrHalo: false,
        hasShoulderArmor: false,
        hasFloatingOrbs: false,
        scaleMultiplier: 1.0,
      },
    },
    {
      id: "challenger",
      stageNumber: 2,
      name: "中堅",
      title: "続ける力がついてきた",
      minLevel: 3,
      minAchievementRate: 25,
      description: "毎日の行動が習慣になってきた姿。身なりも少しずつ整ってきました。",
      visualTraits: {
        auraColor: "#34d399",
        auraIntensity: 0.4,
        hasCrownOrHalo: false,
        hasShoulderArmor: true,
        hasFloatingOrbs: false,
        scaleMultiplier: 1.04,
      },
    },
    {
      id: "achiever",
      stageNumber: 3,
      name: "エース",
      title: "頼られる存在に",
      minLevel: 6,
      minAchievementRate: 50,
      description: "確かな成果を積み上げた姿。まわりからも一目置かれるようになりました。",
      visualTraits: {
        auraColor: "#a78bfa",
        auraIntensity: 0.7,
        hasCrownOrHalo: false,
        hasShoulderArmor: true,
        hasFloatingOrbs: true,
        scaleMultiplier: 1.08,
      },
    },
    {
      id: "master",
      stageNumber: 4,
      name: "プロフェッショナル",
      title: "理想の自分になった",
      minLevel: 10,
      minAchievementRate: 80,
      description: "続けてきた努力が実を結んだ、理想の自分。最後の段階です。",
      visualTraits: {
        auraColor: "#fbbf24",
        auraIntensity: 1.0,
        hasCrownOrHalo: true,
        hasShoulderArmor: true,
        hasFloatingOrbs: true,
        scaleMultiplier: 1.12,
      },
    },
  ],
};

export type LevelProgress = ReturnType<typeof growthLevel> & {
  progressPercent: number;
  currentStage: EvolutionStageDefinition;
  nextStage: EvolutionStageDefinition | null;
};

export function calculateLevelProgress(totalExp: number, config = PROGRESSION_CONFIG): LevelProgress {
  const result = growthLevel(totalExp);
  const currentStage = getEvolutionStage(result.level, config);
  return {
    ...result,
    progressPercent: result.nextLevelExp === null ? 100 : Math.floor(100 * result.currentLevelExp / result.nextLevelExp),
    currentStage,
    nextStage: config.evolutionStages.find(s => s.minLevel > currentStage.minLevel) ?? null,
  };
}

/**
 * レベルに対応する進化段階を返す
 */
export function getEvolutionStage(
  level: number,
  config: ProgressionConfig = PROGRESSION_CONFIG
): EvolutionStageDefinition {
  const sorted = [...config.evolutionStages].sort((a, b) => a.minLevel - b.minLevel);
  let matched = sorted[0];
  for (const stage of sorted) {
    if (level >= stage.minLevel) {
      matched = stage;
    }
  }
  return matched;
}

/** 資料03とアバター契約に共通のレベル進捗。余剰EXPは上限後も保持する。 */
export function growthLevel(totalExp: number) {
  if (!Number.isSafeInteger(totalExp) || totalExp < 0) throw new Error("INVALID_TOTAL_EXP");
  let currentLevelExp = totalExp;
  for (let level = 1; level < 100; level++) {
    const nextLevelExp = Math.min(200 + 50 * (level - 1), 1000);
    if (currentLevelExp < nextLevelExp) {
      return { totalExp, level, currentLevelExp, nextLevelExp, remainingToNext: nextLevelExp - currentLevelExp };
    }
    currentLevelExp -= nextLevelExp;
  }
  return { totalExp, level: 100, currentLevelExp: 0, nextLevelExp: null, remainingToNext: null };
}
