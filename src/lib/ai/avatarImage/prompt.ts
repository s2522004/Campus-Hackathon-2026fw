/**
 * 画像生成AIに渡すプロンプトを組み立てる。
 *
 * 本番は D1「3Dアニメ映画風」（animated3d）：テンプレートを使わず、写真から直接描く。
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
import { AVATAR_HAIR_COLORS, AVATAR_SKIN_TONES, describeAvatarConfig, getIdealRatio } from "@/domain/avatar/rules";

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
  /** 画像の作り方（開発中の比較用。既定 template-first） */
  variant?: AvatarPromptVariant;
}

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
  // テンプレートを使わない作り方：image 0 = 写真, image 1 = 段階1の画像
  return photo ? [photo, baseImage].filter((v): v is string => v !== null) : [];
}

/** テンプレートを使わない作り方の絵柄（イラストらしさ：painted < animated3d ≒ webtoon < chibiLikeness < chibi） */
const DIRECT_STYLES: Record<Exclude<AvatarPromptVariant, "template-first">, string> = {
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
  if (variant !== "template-first" && !hasPhoto) {
    // 写真がないときは 3D アバターの設定を手がかりに描く
    lines.push(
      DIRECT_STYLES[variant].replaceAll("the person in image 0", "a young adult"),
      `They look like this: ${describeAvatarConfig(avatarConfig)}.`,
      `Head and shoulders from the chest up, facing the viewer, centered, face large. ${outfit} Plain flat light gray background.`,
    );
  } else if (variant !== "template-first") {
    lines.push(
      DIRECT_STYLES[variant],
      `Make it clearly recognizable as this person: keep their ${fromPhoto.join(", ")}, hair length, apparent gender and age. Like a caricature artist, keep their most distinctive features, but stay flattering.`,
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
