import type { TaskDifficulty } from "@/domain/types";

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
  /** 難易度ごとのデフォルト獲得EXP（ユーザーがタスクごとに上書きすることも可能） */
  defaultExpByDifficulty: Record<TaskDifficulty, number>;
  /** レベル n -> n+1 に必要なEXPを計算するベース値（例: 60 + (level - 1) * 40） */
  baseExpPerLevel: number;
  expStepPerLevel: number;
  /** 進化段階の定義リスト（minLevel の昇順） */
  evolutionStages: EvolutionStageDefinition[];
}

/** 目標達成率の計算ルール（achievement.ts で使う） */
export const ACHIEVEMENT_RULES = {
  /** 期限のない目標で、毎日・毎週タスクの予定回数を数える期間（4週間 = 毎日28回・毎週4回） */
  defaultPeriodDays: 28,
} as const;

export const PROGRESSION_CONFIG: ProgressionConfig = {
  defaultExpByDifficulty: {
    easy: 15,
    normal: 30,
    hard: 50,
  },
  baseExpPerLevel: 60,
  expStepPerLevel: 40,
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

export interface LevelProgress {
  level: number;
  totalExp: number;
  currentLevelExp: number;
  expRequiredForNextLevel: number;
  progressPercent: number;
  currentStage: EvolutionStageDefinition;
  nextStage: EvolutionStageDefinition | null;
}

/**
 * 指定レベルから次のレベルへ上がるのに必要なEXPを返す
 */
export function getExpRequiredForLevel(
  level: number,
  config: ProgressionConfig = PROGRESSION_CONFIG
): number {
  return config.baseExpPerLevel + Math.max(0, level - 1) * config.expStepPerLevel;
}

/**
 * 合計EXPから現在レベル・進化段階・進捗率を算出する
 */
export function calculateLevelProgress(
  totalExp: number,
  config: ProgressionConfig = PROGRESSION_CONFIG
): LevelProgress {
  const safeExp = Math.max(0, Math.floor(totalExp));
  let level = 1;
  let remainingExp = safeExp;

  while (true) {
    const needed = getExpRequiredForLevel(level, config);
    if (remainingExp < needed) {
      const currentStage = getEvolutionStage(level, config);
      const nextStage =
        config.evolutionStages.find((s) => s.minLevel > currentStage.minLevel) ?? null;

      return {
        level,
        totalExp: safeExp,
        currentLevelExp: remainingExp,
        expRequiredForNextLevel: needed,
        progressPercent: Math.min(100, Math.round((remainingExp / needed) * 100)),
        currentStage,
        nextStage,
      };
    }
    remainingExp -= needed;
    level += 1;
  }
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

/**
 * 難易度に応じたデフォルトEXPを返す
 */
export function resolveDefaultExp(
  difficulty: TaskDifficulty,
  config: ProgressionConfig = PROGRESSION_CONFIG
): number {
  return config.defaultExpByDifficulty[difficulty] ?? config.defaultExpByDifficulty.normal;
}
