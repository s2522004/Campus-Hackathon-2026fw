/**
 * 画像生成AIに渡すプロンプトを組み立てる。
 * 進化段階が上がるほど「今の自分」から「理想の姿」に近づき、
 * PROGRESSION_CONFIG の visualTraits（オーラの色・王冠など）も反映する。
 * 画像モデルは英語の指示の方が安定するため指示文は英語、ユーザー入力はそのまま埋め込む。
 */
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import type { AvatarImageStyle } from "@/domain/avatar/types";
import { describeAvatarConfig, getIdealRatio } from "@/domain/avatar/rules";

const STYLE_PROMPTS: Record<AvatarImageStyle, string> = {
  anime: "Japanese anime style character illustration, clean line art, soft cel shading",
  chibi: "cute chibi style character, about 2.5 heads tall, big expressive eyes, simple shapes",
  realistic: "semi-realistic digital portrait, natural lighting, high detail",
};

export interface BuildAvatarImagePromptInput {
  stage: EvolutionStageDefinition;
  style: AvatarImageStyle;
  avatarConfig: AvatarConfig;
  currentDescription: string;
  idealDescription: string;
  hasReferenceImage: boolean;
}

export function buildAvatarImagePrompt(input: BuildAvatarImagePromptInput): string {
  const { stage, style, avatarConfig, currentDescription, idealDescription, hasReferenceImage } = input;
  const ratio = getIdealRatio(stage.id);
  const traits = stage.visualTraits;

  const lines: string[] = [
    STYLE_PROMPTS[style],
    "Single character, full body, centered, facing the viewer, square composition, plain soft background. No text, no watermark.",
  ];

  if (hasReferenceImage) {
    lines.push(
      "Keep the face, hairstyle and identity of the person in the reference image (image 0) so it is clearly the same person.",
    );
  }
  lines.push(`Appearance: ${describeAvatarConfig(avatarConfig)}.`);
  if (currentDescription.trim()) {
    lines.push(`The person now: ${currentDescription.trim()}`);
  }

  if (ratio === 0) {
    lines.push("Depict the person exactly as they are now, with a friendly, hopeful expression.");
  } else {
    if (idealDescription.trim()) {
      lines.push(`Their ideal self after achieving their goal: ${idealDescription.trim()}`);
    }
    lines.push(
      ratio >= 1
        ? "Depict the person having fully become their ideal self, radiant and proud."
        : `Depict the person about ${Math.round(ratio * 100)}% of the way from how they are now toward their ideal self, more confident than before.`,
    );
  }

  const effects = [`a ${traits.auraColor} colored aura (intensity ${traits.auraIntensity})`];
  if (traits.hasShoulderArmor) effects.push("light shoulder armor");
  if (traits.hasFloatingOrbs) effects.push("small glowing orbs floating around");
  if (traits.hasCrownOrHalo) effects.push("a golden halo above the head");
  lines.push(`Evolution stage "${stage.name}": add ${effects.join(", ")}.`);

  return lines.join("\n");
}
