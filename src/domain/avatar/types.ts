/**
 * アバター生成・進化機能（担当B）の型定義。
 *
 * 進化段階そのものは src/domain/progression/rules.ts の PROGRESSION_CONFIG.evolutionStages を使う。
 * ここでは「理想の姿の設定」と「段階ごとの AI 生成画像」を扱う。
 */
import type { AvatarConfig } from "@/domain/types";

/** AI 生成画像の絵柄 */
export type AvatarImageStyle = "portrait" | "realistic" | "anime" | "chibi";

export type AvatarImageProviderName = "cloudflare" | "gemini" | "openai" | "local-mock";

/** 肌の色。photo = 写真に合わせる */
export type AvatarSkinTone = "photo" | "fair" | "light" | "medium" | "tan" | "deep";
/** 髪の色。photo = 写真に合わせる */
export type AvatarHairColor = "photo" | "black" | "darkBrown" | "brown" | "blonde" | "red" | "gray";
/** 髪の長さ。photo = 写真に合わせる */
export type AvatarHairLength = "photo" | "veryShort" | "short" | "bob" | "medium" | "long";
/** メガネ。photo = 写真に合わせる */
export type AvatarGlasses = "photo" | "on" | "off";
/** 見た目の性別。かわいい絵柄は男性でも女性っぽく描かれやすいので、はっきり指定できるようにする */
export type AvatarGender = "photo" | "male" | "female";

/**
 * 見た目の調整。既定はすべて写真に合わせ、自分らしさを出したい人だけ変える。
 * （テンプレート方式：輪郭・体・服はテンプレート、顔のパーツと髪は写真から）
 */
export interface AvatarAppearance {
  skinTone: AvatarSkinTone;
  hairColor: AvatarHairColor;
  /** 髪の長さ（未設定 = 写真に合わせる。この項目を足す前に保存した設定のため） */
  hairLength?: AvatarHairLength;
  glasses: AvatarGlasses;
  /** 見た目の性別（未設定 = 写真に合わせる。この項目を足す前に保存した設定のため） */
  gender?: AvatarGender;
}

/**
 * 画像の作り方（開発中の比較用）
 *  - template-first : image 0 = テンプレート, image 1 = 写真（既定）
 *  以下はテンプレートを使わず、写真から直接描く（イラストらしさの強さ違い）
 *  - painted        : C1 厚塗りイラスト（写真に近い）
 *  - webtoon        : C2 Web漫画風（線画＋アニメ塗り）
 *  - chibi          : C3 デフォルメ（2.5頭身・ミー文字風）
 *  - animated3d     : D1 3Dアニメ映画風（似ているのにかわいい中間）
 *  - chibiLikeness  : D2 似せ重視のデフォルメ（頭は控えめ、顔の形などは写真どおり）
 *  - animated3dMatte: E1 D1 のAIらしさ（ツヤ・作り込みすぎ）を抑えたもの
 *  - toon3d         : E2 トゥーン調3D（ゲームのような、くっきりした塗りと輪郭線）
 *  - matteLikeness  : F1 E1 に「似せる」指示を強く入れたもの（F2 は F1 に顔のアップ写真を足したもの）
 *  - likenessRefine : F3 の2回目。F1 の画像の顔だけを写真に近づけて描き直す（baseImage = F1 の画像）
 *  - fullBodyChibi  : お部屋用の全身ちびキャラ。その段階の画像（baseImage）を全身にする（写真は似せる補助）
 *  （D3 は painted で描いた画像を chibi に変換する2段階。組み合わせなので variant はない）
 */
export type AvatarPromptVariant =
  | "template-first"
  | "painted"
  | "webtoon"
  | "chibi"
  | "animated3d"
  | "chibiLikeness"
  | "animated3dMatte"
  | "toon3d"
  | "matteLikeness"
  | "likenessRefine"
  | "fullBodyChibi";

/** 理想の姿の設定画面で入力する内容 */
export interface IdealAvatarSettings {
  /** 今の自分の見た目（3D アバター設定に加えて自由記述で補足） */
  currentDescription: string;
  /** 目標を達成した「理想の自分」 */
  idealDescription: string;
  /** テンプレート方式では使わない（絵柄はテンプレートで決まる）。以前のデータとの互換のため残す */
  style: AvatarImageStyle;
  /** 見た目の調整（未設定 = すべて写真に合わせる） */
  appearance?: AvatarAppearance;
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
  /** どの作り方で作ったか（未設定 = 作り方を記録する前の古い画像） */
  variant?: AvatarPromptVariant;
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
  /** stageId → お部屋用の全身ちびキャラ画像（試作。images より古いものは使わない） */
  bodyImages?: Record<string, AvatarStageImage>;
  /** 本人写真を外部の画像生成AIに送ることに同意した日時（未同意・取り消しは null） */
  photoConsentAt?: string | null;
  /**
   * 4段階の画像を作っている途中の記録。途中で失敗・中断したとき、同じ設定なら続きから作る（無料枠の節約）。
   * 全部できたら消す。
   */
  generationRun?: AvatarGenerationRun | null;
}

export interface AvatarGenerationRun {
  /** 作るときの設定（写真・見た目・理想の姿など）から作った目印。設定が変わったら最初から作り直す */
  key: string;
  startedAt: string;
  /** この回でできた段階 */
  doneStageIds: string[];
  /** 失敗した段階（中断しただけなら null） */
  failedStageId: string | null;
}

/** POST /api/avatar/generate のリクエスト */
export interface AvatarImageGenerateRequest {
  stageId: string;
  style: AvatarImageStyle;
  /** 3D アバターの見た目設定（AI 画像の見た目を 3D アバターと揃えるため） */
  avatarConfig: AvatarConfig;
  currentDescription: string;
  idealDescription: string;
  appearance: AvatarAppearance;
  /** 本人の顔写真（顔を切り抜き済み）。data URL */
  referenceImage?: string | null;
  /** その段階のテンプレート画像（public/avatar-templates）。template-first のときだけ使う。data URL */
  templateImage?: string | null;
  /** 段階をまたいで同じキャラクターに見せるための、段階1で描いた画像（段階2〜4で使う）。data URL */
  baseImage?: string | null;
  /** 顔のアップ（目・鼻・口を細かく見せるため。写真と一緒に渡す）。data URL */
  faceCloseup?: string | null;
  /** 画像の作り方（省略時 template-first） */
  variant?: AvatarPromptVariant;
}

/** POST /api/avatar/generate のレスポンス */
export interface AvatarImageGenerateResponse {
  stageId: string;
  /** 生成画像の data URL（未圧縮） */
  imageDataUrl: string;
  prompt: string;
  provider: AvatarImageProviderName;
  /** 今日あと何回作れるか（回数制限があるとき。デモ画像のときは数えない） */
  remaining?: number;
}

/** GET /api/avatar/generate のレスポンス（今日あと何回作れるか） */
export interface AvatarGenerationQuota {
  /** 画像を作るサービス（写真の送り先の説明に使う） */
  provider: AvatarImageProviderName;
  /** 回数を数えているか（デモ画像のときは数えない） */
  limited: boolean;
  remaining: number;
  limit: number;
}
