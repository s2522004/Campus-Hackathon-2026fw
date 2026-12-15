/**
 * アバター生成・進化機能のルール（純粋関数のみ・クライアント/サーバー共通）
 */
import type { AvatarAccessory, AvatarConfig, HairStyle } from "@/domain/types";
import {
  PROGRESSION_CONFIG,
  type EvolutionStageDefinition,
} from "@/domain/progression/rules";
import type { AvatarImageStyle } from "@/domain/avatar/types";

export const AVATAR_IMAGE_STYLES: { value: AvatarImageStyle; label: string; description: string }[] = [
  { value: "anime", label: "アニメ風", description: "親しみやすいイラスト調" },
  { value: "chibi", label: "デフォルメ", description: "2〜3頭身のかわいい系" },
  { value: "realistic", label: "リアル", description: "写真に近い見た目" },
];

export const DEFAULT_AVATAR_IMAGE_STYLE: AvatarImageStyle = "anime";

/** 理想の姿の入力例（目標ジャンル別） */
export const IDEAL_AVATAR_EXAMPLES: { label: string; text: string }[] = [
  { label: "ダイエット", text: "引き締まった体型で、スポーツウェアが似合う健康的な姿" },
  { label: "英語", text: "海外の街で堂々と英語で会話している、自信に満ちた姿" },
  { label: "資格", text: "スーツ姿で合格証書を手にした、知的で頼もしい姿" },
  { label: "貯金", text: "落ち着いた上品な服装で、余裕のある笑顔の姿" },
  { label: "早寝早起き", text: "朝日を浴びて爽やかに伸びをしている、活力にあふれた姿" },
];

/** 進化段階を昇順で返す */
export function getSortedStages(): EvolutionStageDefinition[] {
  return [...PROGRESSION_CONFIG.evolutionStages].sort((a, b) => a.minLevel - b.minLevel);
}

export function findStageById(stageId: string): EvolutionStageDefinition | null {
  return PROGRESSION_CONFIG.evolutionStages.find((s) => s.id === stageId) ?? null;
}

/**
 * 段階が「今の自分 → 理想の姿」のどのくらいの位置かを 0〜1 で返す。
 * 最初の段階 = 0（今の自分）、最後の段階 = 1（理想の姿）。
 */
export function getIdealRatio(stageId: string): number {
  const stages = getSortedStages();
  const index = stages.findIndex((s) => s.id === stageId);
  if (index <= 0 || stages.length <= 1) return 0;
  return index / (stages.length - 1);
}

/** ひとつ前の進化段階（最初の段階なら null） */
export function getPreviousStage(stageId: string): EvolutionStageDefinition | null {
  const stages = getSortedStages();
  const index = stages.findIndex((s) => s.id === stageId);
  return index > 0 ? stages[index - 1] : null;
}

const HAIR_STYLE_TEXT: Record<HairStyle, string> = {
  short: "short hair",
  bob: "bob haircut",
  spiky: "spiky hair",
  ponytail: "ponytail",
};

const ACCESSORY_TEXT: Record<AvatarAccessory, string | null> = {
  none: null,
  glasses: "wearing glasses",
  headphones: "wearing headphones",
  cap: "wearing a cap",
};

/**
 * 3D アバターの見た目設定（AvatarConfig）を画像生成AI向けの英文にする。
 * これにより、3D アバターと AI 画像の見た目を揃える。
 */
export function describeAvatarConfig(config: AvatarConfig): string {
  const parts = [
    `${HAIR_STYLE_TEXT[config.hairStyle]} in color ${config.hairColor}`,
    `skin tone ${config.skinColor}`,
    `eye color ${config.eyeColor}`,
    `outfit main color ${config.outfitColor}`,
  ];
  const accessory = ACCESSORY_TEXT[config.accessory];
  if (accessory) parts.push(accessory);
  return parts.join(", ");
}
