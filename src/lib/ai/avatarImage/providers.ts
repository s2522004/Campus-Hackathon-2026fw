/**
 * 画像生成AIの接続部分。環境変数 AVATAR_IMAGE_PROVIDER で切り替える。
 *   local-mock（既定）: 段階ごとのプレースホルダー画像。APIキー不要・無料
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
  /** data URL */
  referenceImage: string | null;
  stage: EvolutionStageDefinition;
  avatarConfig: AvatarConfig;
}

export interface ImageGenerationOutput {
  imageDataUrl: string;
  provider: AvatarImageProviderName;
}

export function getConfiguredImageProvider(): AvatarImageProviderName {
  const value = process.env.AVATAR_IMAGE_PROVIDER?.trim();
  if (value === "gemini" || value === "openai") return value;
  return "local-mock";
}

export async function generateAvatarImage(input: ImageGenerationInput): Promise<ImageGenerationOutput> {
  const provider = getConfiguredImageProvider();
  switch (provider) {
    case "gemini":
      return { imageDataUrl: await generateWithGemini(input), provider };
    case "openai":
      return { imageDataUrl: await generateWithOpenAI(input), provider };
    default:
      return { imageDataUrl: createAvatarPlaceholderDataUrl(input.avatarConfig, input.stage), provider };
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error("参照画像の形式が正しくありません");
  return { mimeType: match[1], base64: match[2] };
}

// ---------------------------------------------------------------------------
// Gemini（generateContent に画像を含めると、その人物を元に画像を生成できる）
// ---------------------------------------------------------------------------
async function generateWithGemini({ prompt, referenceImage }: ImageGenerationInput): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("AVATAR_IMAGE_PROVIDER=gemini ですが GEMINI_API_KEY が設定されていません");
  const model = process.env.GEMINI_IMAGE_MODEL?.trim() || "gemini-2.5-flash-image";

  const parts: unknown[] = [{ text: prompt }];
  if (referenceImage) {
    const { mimeType, base64 } = parseDataUrl(referenceImage);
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
async function generateWithOpenAI({ prompt, referenceImage }: ImageGenerationInput): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("AVATAR_IMAGE_PROVIDER=openai ですが OPENAI_API_KEY が設定されていません");
  const model = process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1";
  const base = "https://api.openai.com/v1/images";

  let res: Response;
  if (referenceImage) {
    const { mimeType, base64 } = parseDataUrl(referenceImage);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("size", "1024x1024");
    form.append("image[]", new Blob([bytes], { type: mimeType }), `reference.${mimeType.split("/")[1] ?? "png"}`);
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
