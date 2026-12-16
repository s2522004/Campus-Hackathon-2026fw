import { NextResponse } from "next/server";
import type { AvatarImageGenerateResponse } from "@/domain/avatar/types";
import { findStageById } from "@/domain/avatar/rules";
import { avatarImageGenerateRequestSchema } from "@/lib/ai/avatarImage/schema";
import { buildAvatarImagePrompt } from "@/lib/ai/avatarImage/prompt";
import { AvatarImageUserError, generateAvatarImage } from "@/lib/ai/avatarImage/providers";

// 画像生成は 1 枚あたり数十秒かかることがある（Vercel のプラン上限に注意）
export const maxDuration = 60;

/**
 * POST /api/avatar/generate — 進化段階 1 つ分のアバター画像を生成する。
 * 全段階をまとめて生成するとタイムアウトしやすいので、クライアントから段階ごとに呼ぶ。
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = avatarImageGenerateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "入力内容が正しくありません", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const input = parsed.data;
    const stage = findStageById(input.stageId);
    if (!stage) {
      return NextResponse.json({ error: "進化段階が見つかりません" }, { status: 400 });
    }

    const referenceImage = input.referenceImage ?? null;
    const prompt = buildAvatarImagePrompt({
      stage,
      style: input.style,
      avatarConfig: input.avatarConfig,
      currentDescription: input.currentDescription,
      idealDescription: input.idealDescription,
      hasReferenceImage: referenceImage !== null,
    });

    const { imageDataUrl, provider } = await generateAvatarImage({
      prompt,
      referenceImage,
      stage,
      avatarConfig: input.avatarConfig,
    });

    const response: AvatarImageGenerateResponse = { stageId: stage.id, imageDataUrl, prompt, provider };
    return NextResponse.json(response);
  } catch (err) {
    console.error("POST /api/avatar/generate error:", err);
    if (err instanceof AvatarImageUserError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json({ error: "アバター画像の生成に失敗しました" }, { status: 500 });
  }
}
