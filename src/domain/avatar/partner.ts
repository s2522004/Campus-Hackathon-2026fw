import { z } from "zod";
import type { AvatarConfigV1 } from "../../types/avatar-contract";

export const personality = z.enum(["cheer", "relaxed", "analytic", "gentle", "strategic", "steady"]);
export const species = z.enum(["dog", "cat", "owl", "rabbit", "fox", "bear"]);
export const partnerSchema = z.object({
  speciesId: species, personalityId: personality, name: z.string().trim().max(24),
}).strict();
export type Partner = z.infer<typeof partnerSchema>;

export const animals = {
  dog: ["犬","🐶","cheer"], cat: ["猫","🐱","relaxed"], owl: ["フクロウ","🦉","analytic"],
  rabbit: ["うさぎ","🐰","gentle"], fox: ["キツネ","🦊","strategic"], bear: ["クマ","🐻","steady"],
} as const;

export const voices = {
  cheer: { label:"応援", tone:"明るく前向きに、努力を具体的に認めて話してください。", greeting:"まずは小さな一歩から！ 今日は何に挑戦したい？", praise:"やったね！ 今日の一歩をしっかり積み重ねたね。" },
  relaxed: { label:"マイペース", tone:"気さくでゆったりした口調で、急かさずに話してください。", greeting:"のんびりいこう。今、気になっていることはある？", praise:"いいペースだね。ひと息つくのもいいかも。" },
  analytic: { label:"分析", tone:"事実と提案を分け、理由を簡潔に添えて話してください。", greeting:"できたことと、難しかったことを分けて考えてみよう。", praise:"今日できたことに注目しよう。何が助けになったかな？" },
  gentle: { label:"寄り添い", tone:"気持ちを受け止め、柔らかく安心できる口調で話してください。", greeting:"今の気持ちからで大丈夫。どんなことを話したい？", praise:"一歩進めたね。がんばった自分をいたわってね。" },
  strategic: { label:"戦略", tone:"優先順位を意識し、次の一手を端的に伝えてください。", greeting:"一緒に作戦を立てよう。何をいちばん進めたい？", praise:"一歩前進！ 次に時間を使いたいことは何かな？" },
  steady: { label:"安定", tone:"穏やかで落ち着いた口調で、無理なく続ける工夫を伝えてください。", greeting:"少しずつでいいよ。続けやすい方法を一緒に探そう。", praise:"着実に進んでいるね。今日の工夫を覚えておこう。" },
};

export function selectSpecies(id: Partner["speciesId"], name = ""): Partner {
  return { speciesId:id, personalityId:animals[id][2], name };
}

export function partnerConfig(value: unknown): (AvatarConfigV1["partner"] & Partner) | null {
  const result = partnerSchema.safeParse(value);
  if (!result.success) return null;
  const p = result.data;
  return { ...p, name: p.name || animals[p.speciesId][0], equipmentBySlot: {} };
}

export function partnerView(value: unknown) {
  const config = partnerConfig(value);
  if (!config) return null;
  const { name, speciesId, personalityId } = config;
  return { name, icon: animals[speciesId][1], voice: voices[personalityId], toneId: personalityId };
}
