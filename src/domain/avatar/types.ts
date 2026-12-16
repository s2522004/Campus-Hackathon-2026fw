/**
 * アバター生成・進化機能（担当B）の型定義。
 *
 * 進化段階そのものは src/domain/progression/rules.ts の PROGRESSION_CONFIG.evolutionStages を使う。
 * ここでは「理想の姿の設定」と「段階ごとの AI 生成画像」を扱う。
 */
import type { AvatarConfig } from "@/domain/types";

/** AI 生成画像の絵柄 */
export type AvatarImageStyle = "anime" | "chibi" | "realistic";

export type AvatarImageProviderName = "cloudflare" | "gemini" | "openai" | "local-mock";

/** 理想の姿の設定画面で入力する内容 */
export interface IdealAvatarSettings {
  /** 今の自分の見た目（3D アバター設定に加えて自由記述で補足） */
  currentDescription: string;
  /** 目標を達成した「理想の自分」 */
  idealDescription: string;
  style: AvatarImageStyle;
  updatedAt: string;
}

/** 進化段階ごとに生成した画像 */
export interface AvatarStageImage {
  /** EvolutionStageDefinition.id（seedling / challenger / achiever / master） */
  stageId: string;
  /** 圧縮済みの data URL（localStorage 保存用） */
  dataUrl: string;
  provider: AvatarImageProviderName;
  prompt: string;
  createdAt: string;
}

/** アバター機能がブラウザに保存するデータ一式 */
export interface AvatarStudioData {
  version: 1;
  ideal: IdealAvatarSettings | null;
  /** 本人写真（任意・圧縮済み data URL）。端末内にのみ保存し、生成時だけ API に送る */
  referencePhoto: string | null;
  /** stageId → 画像 */
  images: Record<string, AvatarStageImage>;
}

/** POST /api/avatar/generate のリクエスト */
export interface AvatarImageGenerateRequest {
  stageId: string;
  style: AvatarImageStyle;
  /** 3D アバターの見た目設定（AI 画像の見た目を 3D アバターと揃えるため） */
  avatarConfig: AvatarConfig;
  currentDescription: string;
  idealDescription: string;
  /** 似せるための参照画像（本人写真 or 最初の段階の画像）。data URL */
  referenceImage?: string | null;
}

/** POST /api/avatar/generate のレスポンス */
export interface AvatarImageGenerateResponse {
  stageId: string;
  /** 生成画像の data URL（未圧縮） */
  imageDataUrl: string;
  prompt: string;
  provider: AvatarImageProviderName;
}
