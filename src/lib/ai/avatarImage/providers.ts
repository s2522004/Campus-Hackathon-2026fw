/**
 * 画像生成AIの接続部分。環境変数 AVATAR_IMAGE_PROVIDER で切り替える。
 *   local-mock（既定）: 段階ごとのプレースホルダー画像。APIキー不要・無料
 *   cloudflare        : Cloudflare Workers AI の FLUX.2 [klein]（無料枠 1日 10,000 Neurons）
 *   gemini            : Google Gemini の画像生成モデル（GEMINI_API_KEY を使用）
 *   openai            : OpenAI の画像生成 API（OPENAI_API_KEY を使用）
 *
 * 画像生成はテキスト生成より料金が高いので、キーがあっても自動では切り替えず、
 * AVATAR_IMAGE_PROVIDER を明示したときだけ有料APIを使う。
 * ※ gemini / openai は API 仕様が変わりやすいので、使う前に最新ドキュメントを確認すること。
 */
import type { AvatarConfig } from "@/domain/types";
import type { EvolutionStageDefinition } from "@/domain/progression/rules";
import type { AvatarImageProviderName } from "@/domain/avatar/types";
import { createAvatarPlaceholderDataUrl } from "@/domain/avatar/placeholder";

export interface ImageGenerationInput {
  prompt: string;
  /** 参照画像（data URL）。順番がプロンプトの image 0, image 1 に対応する */
  referenceImages: string[];
  stage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
}

export interface ImageGenerationOutput {
  imageDataUrl: string;
  provider: AvatarImageProviderName;
}

export function getConfiguredImageProvider(): AvatarImageProviderName {
  const value = process.env.AVATAR_IMAGE_PROVIDER?.trim();
  if (value === "cloudflare" || value === "gemini" || value === "openai") return value;
  return "local-mock";
}

export async function generateAvatarImage(input: ImageGenerationInput): Promise<ImageGenerationOutput> {
  const provider = getConfiguredImageProvider();
  switch (provider) {
    case "cloudflare":
      return { imageDataUrl: await generateWithCloudflare(input), provider };
    case "gemini":
      return { imageDataUrl: await generateWithGemini(input), provider };
    case "openai":
      return { imageDataUrl: await generateWithOpenAI(input), provider };
    default:
      return { imageDataUrl: createAvatarPlaceholderDataUrl(input.avatarConfig, input.stage), provider };
  }
}

/** 画面にそのまま出してよいエラー（無料枠の上限など）。それ以外のエラーは汎用メッセージにする */
export class AvatarImageUserError extends Error {}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error("参照画像の形式が正しくありません");
  return { mimeType: match[1], base64: match[2] };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const { mimeType, base64 } = parseDataUrl(dataUrl);
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}

/** base64 の先頭から画像形式を判定する */
function guessImageMimeType(base64: string): string {
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("iVBOR")) return "image/png";
  if (base64.startsWith("UklGR")) return "image/webp";
  return "image/png";
}

// ---------------------------------------------------------------------------
// Cloudflare Workers AI（FLUX.2 [klein]）
//   REST: POST /accounts/{ACCOUNT_ID}/ai/run/{model}（multipart/form-data）
//   参照画像は input_image_0〜3 で渡す。512x512 未満にする必要がある（クライアントで縮小済み）。
//   料金は出力 512x512 タイルごと（klein-4b: 約26 Neurons/タイル）なので、出力は 512x512 にする。
// ---------------------------------------------------------------------------
async function generateWithCloudflare({ prompt, referenceImages }: ImageGenerationInput): Promise<string> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    throw new Error("AVATAR_IMAGE_PROVIDER=cloudflare ですが CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN が設定されていません");
  }
  const model = process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || "@cf/black-forest-labs/flux-2-klein-4b";

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", "512");
  form.append("height", "512");
  referenceImages.slice(0, 4).forEach((dataUrl, i) => {
    const blob = dataUrlToBlob(dataUrl);
    form.append(`input_image_${i}`, blob, `reference${i}.${blob.type.split("/")[1] ?? "jpeg"}`);
  });

  // model は "@cf/xxx/yyy" 形式でスラッシュを含むので、エンコードしない
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`,
    { method: "POST", headers: { Authorization: `Bearer ${apiToken}` }, body: form },
  );
  const text = await res.text();
  if (!res.ok) {
    // 無料枠（1日 10,000 Neurons）を使い切ると失敗する。日本時間 9:00 にリセット
    if (res.status === 429 || /neuron/i.test(text)) {
      throw new AvatarImageUserError(
        "今日の画像生成の無料枠を使い切りました。明日の朝9時以降にもう一度お試しください",
      );
    }
    throw new Error(`Cloudflare 画像生成エラー (${res.status}): ${text}`);
  }

  let data: { result?: { image?: string }; image?: string };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Cloudflare のレスポンスを読み取れませんでした: ${text.slice(0, 200)}`);
  }
  const b64 = data.result?.image ?? data.image;
  if (!b64) throw new Error(`Cloudflare のレスポンスに画像が含まれていません: ${text.slice(0, 200)}`);
  return `data:${guessImageMimeType(b64)};base64,${b64}`;
}

// ---------------------------------------------------------------------------
// Gemini（generateContent に画像を含めると、その人物を元に画像を生成できる）
// ---------------------------------------------------------------------------
async function generateWithGemini({ prompt, referenceImages }: ImageGenerationInput): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("AVATAR_IMAGE_PROVIDER=gemini ですが GEMINI_API_KEY が設定されていません");
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";

  const parts: unknown[] = [{ text: prompt }];
  for (const dataUrl of referenceImages) {
    const { mimeType, base64 } = parseDataUrl(dataUrl);
    parts.push({ inlineData: { mimeType, data: base64 } });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini 画像生成エラー (${res.status}): ${await res.text()}`);

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
  };
  const image = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!image?.data) throw new Error("Gemini のレスポンスに画像が含まれていません");
  return `data:${image.mimeType ?? "image/png"};base64,${image.data}`;
}

// ---------------------------------------------------------------------------
// OpenAI（参照画像あり: /images/edits、なし: /images/generations）
// ---------------------------------------------------------------------------
async function generateWithOpenAI({ prompt, referenceImages }: ImageGenerationInput): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("AVATAR_IMAGE_PROVIDER=openai ですが OPENAI_API_KEY が設定されていません");
  const model = process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1";
  const base = "https://api.openai.com/v1/images";

  let res: Response;
  if (referenceImages.length > 0) {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    referenceImages.forEach((dataUrl, i) => {
      const blob = dataUrlToBlob(dataUrl);
      form.append("image[]", blob, `reference${i}.${blob.type.split("/")[1] ?? "png"}`);
    });
    res = await fetch(`${base}/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
  } else {
    res = await fetch(`${base}/generations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt, size: "1024x1024", n: 1 }),
    });
  }
  if (!res.ok) throw new Error(`OpenAI 画像生成エラー (${res.status}): ${await res.text()}`);

  const data = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI のレスポンスに画像が含まれていません");
  return `data:image/png;base64,${b64}`;
}
