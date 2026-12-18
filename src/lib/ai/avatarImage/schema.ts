import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** 参照画像は data URL（png / jpeg / webp）、おおよそ 4MB まで */
const imageDataUrl = z
  .string()
  .max(6_000_000, "参照画像が大きすぎます")
  .regex(/^data:image\/(png|jpeg|webp);base64,/, "参照画像の形式が正しくありません");

export const avatarImageGenerateRequestSchema = z.object({
  stageId: z.string().min(1).max(50),
  style: z.enum(["portrait", "realistic", "anime", "chibi"]).default("portrait"),
  avatarConfig: z.object({
    skinColor: hexColor,
    hairStyle: z.enum(["short", "bob", "spiky", "ponytail"]),
    hairColor: hexColor,
    outfitColor: hexColor,
    eyeColor: hexColor,
    accessory: z.enum(["none", "glasses", "headphones", "cap"]),
    equippedItems: z.record(z.string(), z.string()).optional(),
  }),
  currentDescription: z.string().max(1000).default(""),
  idealDescription: z.string().max(1000).default(""),
  appearance: z
    .object({
      skinTone: z.enum(["photo", "fair", "light", "medium", "tan", "deep"]),
      hairColor: z.enum(["photo", "black", "darkBrown", "brown", "blonde", "red", "gray"]),
      hairLength: z.enum(["photo", "veryShort", "short", "bob", "medium", "long"]).optional(),
      glasses: z.enum(["photo", "on", "off"]),
      gender: z.enum(["photo", "male", "female"]).optional(),
    })
    .default({ skinTone: "photo", hairColor: "photo", hairLength: "photo", glasses: "photo", gender: "photo" }),
  referenceImage: imageDataUrl.nullable().optional(),
  templateImage: imageDataUrl.nullable().optional(),
  baseImage: imageDataUrl.nullable().optional(),
  faceCloseup: imageDataUrl.nullable().optional(),
  variant: z.enum(["template-first", "painted", "webtoon", "chibi", "animated3d", "chibiLikeness", "animated3dMatte", "toon3d", "matteLikeness", "likenessRefine", "fullBodyChibi"]).default("matteLikeness"),
});

export type AvatarImageGenerateRequestInput = z.infer<typeof avatarImageGenerateRequestSchema>;
