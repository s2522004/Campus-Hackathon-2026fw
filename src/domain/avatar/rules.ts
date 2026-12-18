/**
 * アバター生成・進化機能のルール（純粋関数のみ・クライアント/サーバー共通）
 */
import type { AvatarAccessory, AvatarConfig, HairStyle } from "@/domain/types";
import {
  PROGRESSION_CONFIG,
  type EvolutionStageDefinition,
} from "@/domain/progression/rules";
import type {
  AvatarAppearance,
  AvatarGender,
  AvatarGlasses,
  AvatarHairColor,
  AvatarHairLength,
  AvatarImageStyle,
  AvatarSkinTone,
} from "@/domain/avatar/types";

export const AVATAR_IMAGE_STYLES: { value: AvatarImageStyle; label: string; description: string }[] = [
  { value: "portrait", label: "似顔絵（おすすめ）", description: "本人の特徴を残したイラスト" },
  { value: "realistic", label: "リアル", description: "写真に近い見た目" },
  { value: "anime", label: "アニメ風", description: "親しみやすいイラスト調" },
  { value: "chibi", label: "デフォルメ", description: "2〜3頭身のかわいい系" },
];

/** 本人に似せることを優先するため、似顔絵イラストを既定にする */
export const DEFAULT_AVATAR_IMAGE_STYLE: AvatarImageStyle = "portrait";

/**
 * 本番で使う画像の作り方。F1（ツヤを抑えた3Dアニメ映画風＋似せる指示・テンプレートなし）。
 *  - 2026-12-16 D1（3Dアニメ映画風）に決定
 *  - 2026-12-17 「AI生成感を減らしたい」「もっと似せたい」で比べ直し、F1 に変更
 * 他の作り方は /avatar の開発用「作り方の比較」で試せる。
 * 変えると、前の作り方で作った画像には「作り直し」の案内が出る（isAvatarImageOutdated）。
 */
export const DEFAULT_AVATAR_PROMPT_VARIANT = "matteLikeness" as const;

/** 今の作り方より前に作った画像か（作り直しをすすめる表示に使う） */
export function isAvatarImageOutdated(image: { variant?: string }): boolean {
  return image.variant !== DEFAULT_AVATAR_PROMPT_VARIANT;
}

/** 段階ごとのテンプレート画像（全ユーザー共通。scripts/generate-avatar-templates.mjs で作る） */
export function getAvatarTemplateUrl(stageId: string): string {
  return `/avatar-templates/${stageId}.jpg`;
}

/** 見た目の調整の既定値：すべて写真に合わせる */
export const DEFAULT_AVATAR_APPEARANCE: AvatarAppearance = {
  skinTone: "photo",
  hairColor: "photo",
  hairLength: "photo",
  glasses: "photo",
  gender: "photo",
};

export const AVATAR_SKIN_TONES: { value: Exclude<AvatarSkinTone, "photo">; label: string; color: string; prompt: string }[] = [
  { value: "fair", label: "とても明るい", color: "#f6dcc8", prompt: "very fair" },
  { value: "light", label: "明るい", color: "#efc9a6", prompt: "light" },
  { value: "medium", label: "ふつう", color: "#dcae84", prompt: "medium" },
  { value: "tan", label: "小麦色", color: "#c08a5e", prompt: "tan" },
  { value: "deep", label: "濃い", color: "#8a5a3b", prompt: "deep brown" },
];

export const AVATAR_HAIR_COLORS: { value: Exclude<AvatarHairColor, "photo">; label: string; color: string; prompt: string }[] = [
  { value: "black", label: "黒", color: "#1f1a17", prompt: "black" },
  { value: "darkBrown", label: "こげ茶", color: "#4a3022", prompt: "dark brown" },
  { value: "brown", label: "茶", color: "#8a5a35", prompt: "light brown" },
  { value: "blonde", label: "金", color: "#e3c16f", prompt: "blonde" },
  { value: "red", label: "赤", color: "#a8452f", prompt: "red" },
  { value: "gray", label: "グレー", color: "#a3a3a3", prompt: "gray" },
];

/** 髪の長さの選択肢（prompt は画像生成AIへの指示） */
export const AVATAR_HAIR_LENGTHS: { value: AvatarHairLength; label: string; prompt: string | null }[] = [
  { value: "photo", label: "写真に合わせる", prompt: null },
  { value: "veryShort", label: "ベリーショート", prompt: "very short cropped hair, well above the ears" },
  { value: "short", label: "ショート", prompt: "short hair that ends around the ears" },
  { value: "bob", label: "ボブ", prompt: "a chin-length bob haircut" },
  { value: "medium", label: "ミディアム", prompt: "medium-length hair that reaches the shoulders" },
  { value: "long", label: "ロング", prompt: "long hair that falls well below the shoulders" },
];

/** 見た目の性別の選択肢（prompt は画像生成AIへの指示） */
export const AVATAR_GENDER_OPTIONS: { value: AvatarGender; label: string; prompt: string | null }[] = [
  { value: "photo", label: "写真に合わせる", prompt: null },
  {
    value: "male",
    label: "男性",
    prompt:
      "The character is clearly male: a masculine face, jaw and eyebrows like the person in the photo. Do not make the face feminine.",
  },
  {
    value: "female",
    label: "女性",
    prompt:
      "The character is clearly female: a feminine face like the person in the photo. Do not make the face masculine.",
  },
];

export const AVATAR_GLASSES_OPTIONS: { value: AvatarGlasses; label: string }[] = [
  { value: "photo", label: "写真に合わせる" },
  { value: "on", label: "かける" },
  { value: "off", label: "かけない" },
];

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
  return [...PROGRESSION_CONFIG.evolutionStages].sort((a, b) => a.stageNumber - b.stageNumber);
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
