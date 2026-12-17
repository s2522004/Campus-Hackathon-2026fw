/**
 * 進化段階ごとのアバターのテンプレート画像を作る（開発者が1回だけ実行する）。
 *
 * テンプレート = 全ユーザー共通の「絵柄・背景・構図」と、段階ごとの「服装」を決める見本。
 * ユーザーごとの生成では、この絵柄で本人を描く（輪郭・目・鼻・口・眉・髪型・肌の色・メガネは写真から）。
 * テンプレートの顔と髪は使わない。
 *
 * 使い方:
 *   node --env-file=.env.local scripts/generate-avatar-templates.mjs            # 4段階すべて
 *   node --env-file=.env.local scripts/generate-avatar-templates.mjs master     # 指定した段階だけ作り直す
 *
 * 出力: public/avatar-templates/{stageId}.jpg
 * 段階2〜4は段階1のテンプレートを手本にして、同じキャラクターに見えるようにする。
 * 無料枠の消費は1枚あたり約30 Neurons。
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "avatar-templates");
const MODEL = process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || "@cf/black-forest-labs/flux-2-klein-4b";

const COMMON = [
  "Modern 2D digital illustration, webtoon style character portrait, clean line art, soft cel shading, expressive detailed eyes, defined nose and lips.",
  "One gender-neutral young adult, head and shoulders from the chest up, facing the viewer, centered, the face fills the upper half of the image.",
  "Short neutral hairstyle.",
  "Plain flat light gray background. No text, no aura, no glow, no halo, no wings, no particles.",
].join("\n");

const STAGES = [
  { id: "seedling", outfit: "Wearing a plain gray casual hoodie. Calm, slightly shy gentle smile." },
  { id: "challenger", outfit: "Wearing a navy zip-up sports jacket over a white t-shirt. Small motivated smile." },
  { id: "achiever", outfit: "Wearing a smart navy blazer over a crisp white collared shirt. Confident smile." },
  { id: "master", outfit: "Wearing an elegant dark tailored jacket with gold trim and a small gold emblem pin. Proud bright confident smile." },
];

async function generate(prompt, referencePath) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !token) throw new Error(".env.local に CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN を設定してください");

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", "512");
  form.append("height", "512");
  if (referencePath) {
    form.append("input_image_0", new Blob([await readFile(referencePath)], { type: "image/jpeg" }), "template.jpg");
  }
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Cloudflare エラー (${res.status}): ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  const b64 = data.result?.image ?? data.image;
  if (!b64) throw new Error(`画像がありません: ${text.slice(0, 300)}`);
  return Buffer.from(b64, "base64");
}

const only = process.argv[2];
await mkdir(OUT_DIR, { recursive: true });
const basePath = path.join(OUT_DIR, "seedling.jpg");

for (const [index, stage] of STAGES.entries()) {
  if (only && stage.id !== only) continue;
  const useBase = index > 0;
  const prompt = useBase
    ? `Image 0 is the base character. Draw the exact same character (same face, hairstyle, art style, framing and background as image 0), only change the outfit and expression.\n${COMMON}\n${stage.outfit}`
    : `${COMMON}\n${stage.outfit}`;
  const image = await generate(prompt, useBase ? basePath : null);
  const out = path.join(OUT_DIR, `${stage.id}.jpg`);
  await writeFile(out, image);
  console.log(`saved ${path.relative(process.cwd(), out)}`);
}
