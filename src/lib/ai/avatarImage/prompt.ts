/**
 * 画像生成AIに渡すプロンプトを組み立てる。
 *
 * 本番は F1「ツヤを抑えた3Dアニメ映画風＋似せる指示」（matteLikeness）：テンプレートを使わず、写真から直接描く。
 *  （AI 生成っぽいツヤ・作り込みを抑え、顔のパーツを細かく指定して美化しないようにしたもの）
 *  - image 0 = 本人の顔写真、image 1 = 段階1で描いた画像（段階2〜4のみ。顔と絵柄をそろえる）
 *  - 段階ごとの違いは服装（STAGE_OUTFITS）と表情で表す。絵柄と背景は全員共通
 *
 * 以下は比較用に残しているテンプレート方式（template-first）の説明：
 *
 *  - image 0 = その段階のテンプレート。全員共通の「絵柄・背景・構図」と、段階ごとの「服装」の見本
 *  - image 1 = 本人の顔写真（顔を切り抜き済み。任意）
 *  （開発中の比較用に、テンプレートを使わず写真から直接描く painted / webtoon / chibi もある）
 *  テンプレートの絵柄で本人を描く。輪郭・目・眉・鼻・口・髪型・髪の色・肌の色・メガネは写真から取り、
 *  テンプレートの顔と髪は使わない（顔まで共通にすると全員同じに見えてしまうため）。
 *
 * テンプレートを image 0 にすると構図や服がテンプレートどおりに保たれやすい（写真を先にすると写真の構図に引っ張られる）。
 * 段階ごとの演出（オーラなど）は 2.5D 表示の 3D 側で付けるので、画像には描かせない。
 * 指示文は英語のほうが安定するため英語、ユーザー入力はそのまま埋め込む。
 */
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import type { AvatarAppearance, AvatarPromptVariant } from "@/domain/avatar/types";
import {
  AVATAR_GENDER_OPTIONS,
  AVATAR_HAIR_LENGTHS,
  AVATAR_HAIR_COLORS,
  AVATAR_SKIN_TONES,
  describeAvatarConfig,
  getIdealRatio,
} from "@/domain/avatar/rules";

export interface BuildAvatarImagePromptInput {
  stage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
  appearance: AvatarAppearance;
  currentDescription: string;
  idealDescription: string;
  /** 本人の顔写真を渡しているか */
  hasPhoto: boolean;
  /** 段階1で描いた画像を渡しているか（テンプレートを使わない作り方の段階2〜4） */
  hasBaseImage?: boolean;
  /** 顔のアップを何番目の画像として渡しているか（渡していなければ undefined） */
  closeupImageIndex?: number;
  /** 画像の作り方（開発中の比較用。既定 template-first） */
  variant?: AvatarPromptVariant;
}

/** 似せることを最優先にするときに、写真から写す顔の特徴（F1〜F3） */
const LIKENESS_DETAILS =
  "face shape and jawline, cheek fullness, eye shape (eyelid type, eye size, distance between the eyes), eyebrow shape, thickness and angle, nose width and length, lip shape and thickness, hairline, hair part, bangs and hair length, and apparent age, gender and ethnicity";

/** テンプレートを使わないときに文章で伝える、段階ごとの服装（段階が上がるほどきちんとした服に） */
const STAGE_OUTFITS: Record<string, string> = {
  seedling: "a plain gray casual hoodie",
  challenger: "a navy zip-up sports jacket over a white t-shirt",
  achiever: "a smart navy blazer over a crisp white collared shirt",
  master: "an elegant dark tailored jacket with gold trim and a small gold emblem pin",
};

/** variant に合わせて、AI に渡す画像の順番（= プロンプトの image 0, image 1）を決める */
export function orderReferenceImages(
  variant: AvatarPromptVariant,
  { templateImage, photo, baseImage }: { templateImage: string | null; photo: string | null; baseImage: string | null },
): string[] {
  if (variant === "template-first") {
    return [templateImage, photo].filter((v): v is string => v !== null);
  }
  if (variant === "fullBodyChibi") {
    // image 0 = その段階のアバター画像（全身にする元）, image 1 = 写真（似せる補助）
    return [baseImage, photo].filter((v): v is string => v !== null);
  }
  // テンプレートを使わない作り方：image 0 = 写真, image 1 = 段階1の画像
  return photo ? [photo, baseImage].filter((v): v is string => v !== null) : [];
}

/** テンプレートを使わない作り方の絵柄（イラストらしさ：painted < animated3d ≒ webtoon < chibiLikeness < chibi） */
const DIRECT_STYLES: Record<Exclude<AvatarPromptVariant, "template-first" | "likenessRefine" | "fullBodyChibi">, string> = {
  painted:
    "Digital painted illustration of the person in image 0, painterly soft brush strokes and stylized shading, like a skilled illustrator's portrait. Clearly an illustration, not a photo: slightly simplified skin texture and details.",
  webtoon:
    "Modern webtoon style character illustration of the person in image 0: clean line art, flat cel shading, simplified features, like a Korean webtoon or anime character. Clearly a drawing, not a photo.",
  chibi:
    "Cute stylized 3D-cartoon avatar of the person in image 0, like Apple Memoji or Bitmoji: big head, simplified rounded features, smooth shading. Clearly a cartoon avatar.",
  animated3d:
    "Portrait of the person in image 0 as a character in a modern 3D animated feature film: soft stylized 3D rendering, smooth skin, slightly larger expressive eyes, stylized hair, natural head proportions. Charming and friendly, clearly a 3D cartoon character, not a photo.",
  // E1・E2：AI 生成っぽさ（ツヤツヤの肌・作り込みすぎ・ドラマチックな照明）を抑える試作
  animated3dMatte:
    "Portrait of the person in image 0 as a character in a modern 3D animated feature film, with a hand-crafted, art-directed look: matte materials (no glossy or plastic skin), subtle skin texture and slight natural asymmetry, simple soft studio lighting from one side, restrained natural colors, clean simple shapes without excessive fine detail. Natural relaxed smile. Clearly a 3D cartoon character, not a photo.",
  toon3d:
    "Portrait of the person in image 0 as a cel-shaded 3D character, like a stylized anime-style video game: flat toon shading with two or three clear tones, crisp clean outlines, simple solid colors, no glossy highlights and no realistic textures. Natural head proportions, slightly larger eyes. Clearly a stylized game character, not a photo.",
  // F1：E1 のまま、デフォルメを控えめにして顔立ちを写真どおりに
  matteLikeness:
    "Portrait of the person in image 0 as a character in a modern 3D animated feature film, with a hand-crafted, art-directed look: matte materials (no glossy or plastic skin), subtle skin texture, simple soft studio lighting from one side, restrained natural colors, clean simple shapes. Only subtle stylization: natural eye size and real face proportions. Their natural expression with a slight smile. Clearly a 3D cartoon character, not a photo.",
  chibiLikeness:
    "Cute stylized 3D-cartoon avatar of the person in image 0, Memoji-like smooth shading, but with only a slightly enlarged head. Keep their real face shape, jawline, eye shape, eyebrow thickness, nose and mouth exactly like the photo, only simplified. Clearly a cartoon avatar.",
};

export function buildAvatarImagePrompt(input: BuildAvatarImagePromptInput): string {
  const { stage, avatarConfig, appearance, currentDescription, idealDescription, hasPhoto } = input;
  const lines: string[] = [];

  // 写真から取る部分と、ユーザーが指定した部分を分ける
  const fromPhoto: string[] = ["face shape", "eye shape and size", "eyebrows", "nose", "lips", "hairstyle"];
  const fixed: string[] = [];

  const hair = AVATAR_HAIR_COLORS.find((h) => h.value === appearance.hairColor);
  if (hair) fixed.push(`${hair.prompt} hair`);
  else fromPhoto.push("hair color");

  const skin = AVATAR_SKIN_TONES.find((s) => s.value === appearance.skinTone);
  if (skin) fixed.push(`${skin.prompt} skin tone`);
  else fromPhoto.push("skin tone");

  if (appearance.glasses === "on") fixed.push("wearing glasses");
  else if (appearance.glasses === "off") fixed.push("no glasses");
  else fromPhoto.push("glasses if they wear glasses");

  const variant = input.variant ?? "template-first";
  const outfit = `Wearing ${STAGE_OUTFITS[stage.id] ?? "casual clothes"}.`;
  const likenessFirst = variant === "matteLikeness" || variant === "likenessRefine";
  if (variant === "fullBodyChibi") {
    // お部屋用：その段階の画像のキャラを、同じ顔・服のまま全身のちびキャラにする
    lines.push(
      "Image 0 is a 3D animated character portrait from the chest up." + (hasPhoto ? " Image 1 is a photo of the real person it is based on." : ""),
      "Draw the same character as a cute full-body chibi figure, about 2.5 heads tall, standing straight and facing the viewer with arms relaxed. The whole body from the top of the head to the shoes must be visible, centered, with empty space around it.",
      `Keep exactly the same face, hairstyle, hair color, skin tone, glasses or no glasses, art style and matte 3D rendering as image 0, and the same top (${STAGE_OUTFITS[stage.id] ?? "casual clothes"}). Add simple matching pants and shoes.` +
        (hasPhoto ? " Use image 1 only to keep the face recognizable." : ""),
      "Plain flat light gray background, no floor, no props. Absolutely no cast shadow or ground shadow under or beside the feet: the character stands on nothing.",
    );
  } else if (variant === "likenessRefine") {
    // F3 の2回目：image 1（1回目の結果）の絵柄はそのまま、顔だけ写真に近づける
    lines.push(
      "Image 0 is a photo of a real person. Image 1 is a 3D animated character portrait of that same person.",
      "Redraw image 1 with exactly the same art style, matte rendering, lighting, outfit, framing, zoom and plain background,",
      `but correct the face so it matches the person in image 0 much more closely: ${LIKENESS_DETAILS}.`,
      "Do not beautify, do not make the face more symmetrical, do not change their ethnicity. Keep it a stylized 3D cartoon character, not a photo.",
    );
  } else if (variant !== "template-first" && !hasPhoto) {
    // 写真がないときは 3D アバターの設定を手がかりに描く
    lines.push(
      DIRECT_STYLES[variant].replaceAll("the person in image 0", "a young adult"),
      `They look like this: ${describeAvatarConfig(avatarConfig)}.`,
      `Head and shoulders from the chest up, facing the viewer, centered, face large. ${outfit} Plain flat light gray background.`,
    );
  } else if (variant !== "template-first") {
    lines.push(
      DIRECT_STYLES[variant],
      likenessFirst
        ? `Likeness is the top priority: someone who knows them must recognize them instantly. Copy exactly their ${LIKENESS_DETAILS}. Do not beautify, do not make the face more symmetrical, do not change their ethnicity or proportions; only simplify the rendering.`
        : `Make it clearly recognizable as this person: keep their ${fromPhoto.join(", ")}, hair length, apparent gender and age. Like a caricature artist, keep their most distinctive features, but stay flattering.`,
      `Head and shoulders from the chest up, facing the viewer, centered, face large. ${outfit} Plain flat light gray background.`,
    );
    if (input.hasBaseImage) {
      lines.push(
        "Image 1 is this same person already drawn as the character: keep exactly the same face, hairstyle, art style and rendering as image 1, so it is clearly the same character. Only the outfit and expression change.",
      );
    }
  } else if (hasPhoto) {
    lines.push(
      "Image 0 is a character template. Image 1 is a photo of a real person.",
      "Draw the person from image 1 as a character in the exact art style of image 0: same line art, shading, coloring, framing and zoom, outfit and plain background as image 0.",
      `Likeness to image 1 is the top priority: copy their ${fromPhoto.join(", ")}. Keep their hair length, apparent gender and age. Do not keep the template's face or hair.`,
      "They must wear exactly the same outfit as image 0.",
    );
  } else {
    // 写真がないときは 3D アバターの設定を手がかりにする
    lines.push(
      "Image 0 is a character template. Draw a character in the exact art style of image 0: same line art, shading, coloring, framing and zoom, outfit and plain background as image 0.",
      `The character looks like this: ${describeAvatarConfig(avatarConfig)}.`,
    );
  }
  if (input.closeupImageIndex !== undefined) {
    lines.push(
      `Image ${input.closeupImageIndex} is a close-up of the same person's face from the photo: use it to copy the exact shape of their eyes, eyebrows, nose and mouth.`,
    );
  }
  // 見た目の性別を選んだときは、はっきり指定する（かわいい絵柄は女性っぽく描かれやすいため）
  const gender = AVATAR_GENDER_OPTIONS.find((g) => g.value === appearance.gender)?.prompt;
  if (gender) lines.push(gender);
  // 髪の長さを選んだときは、写真や元の画像より優先する（色・質感・前髪は写真のまま）
  const hairLength = AVATAR_HAIR_LENGTHS.find((h) => h.value === appearance.hairLength)?.prompt;
  if (hairLength) {
    lines.push(
      `Hair length (this overrides the photo and the other images): ${hairLength}. Keep their hair texture, parting and bangs like the photo.`,
    );
  }
  if (fixed.length > 0) lines.push(`Also: ${fixed.join(", ")}.`);
  if (currentDescription.trim()) lines.push(`Notes about the person's look: ${currentDescription.trim()}`);

  // 最終段階だけ、理想の姿を表情で少し表す（服は段階の服のまま）
  if (getIdealRatio(stage.id) >= 1 && idealDescription.trim()) {
    lines.push(
      `This is their ideal self after achieving their goals (${idealDescription.trim()}). Show it with a proud, confident expression; keep the outfit described above.`,
    );
  }

  lines.push("No text, no aura, no glow, no halo, no wings.");
  return lines.join("\n");
}
