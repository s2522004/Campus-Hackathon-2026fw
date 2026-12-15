import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** 参照画像は data URL（png / jpeg / webp）、おおよそ 4MB まで */
const imageDataUrl = z
  .string()
  .max(6_000_000, "参照画像が大きすぎます")
  .regex(/^data:image\/(png|jpeg|webp);base64,/, "参照画像の形式が正しくありません");

export const avatarImageGenerateRequestSchema = z.object({
  stageId: z.string().min(1).max(50),
  style: z.enum(["anime", "chibi", "realistic"]).default("anime"),
  avatarConfig: z.object({
    skinColor: hexColor,
    hairStyle: z.enum(["short", "bob", "spiky", "ponytail"]),
    hairColor: hexColor,
    outfitColor: hexColor,
    eyeColor: hexColor,
    accessory: z.enum(["none", "glasses", "headphones", "cap"]),
    equippedItems: z.record(z.string()).optional(),
  }),
  currentDescription: z.string().max(1000).default(""),
  idealDescription: z.string().max(1000).default(""),
  referenceImage: imageDataUrl.nullable().optional(),
});

export type AvatarImageGenerateRequestInput = z.infer<typeof avatarImageGenerateRequestSchema>;
