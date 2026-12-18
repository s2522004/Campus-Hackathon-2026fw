import { authorizedAIUser } from "@/lib/supabase/authorize";
import { NextResponse } from "next/server";
import type { AvatarGenerationQuota, AvatarImageGenerateResponse } from "@/domain/avatar/types";
import { findStageById } from "@/domain/avatar/rules";
import { avatarImageGenerateRequestSchema } from "@/lib/ai/avatarImage/schema";
import { buildAvatarImagePrompt, orderReferenceImages } from "@/lib/ai/avatarImage/prompt";
import { AvatarImageUserError, generateAvatarImage, getConfiguredImageProvider } from "@/lib/ai/avatarImage/providers";
import { getRemainingGenerations, releaseGeneration, reserveGeneration } from "@/lib/ai/avatarImage/rateLimit";

// 画像生成は 1 枚あたり数十秒かかることがある（Vercel のプラン上限に注意）
export const maxDuration = 60;

/** 本物の画像生成AI（無料枠を使う）のときだけ回数を数える。デモ画像（local-mock）は数えない */
function isLimited(): boolean {
  return getConfiguredImageProvider() !== "local-mock";
}

/** GET /api/avatar/generate — 今日あと何回作れるか */
export async function GET() {
  const userId = await authorizedAIUser();
  if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  const quota: AvatarGenerationQuota = {
    provider: getConfiguredImageProvider(),
    limited: isLimited(),
    ...getRemainingGenerations(userId),
  };
  return NextResponse.json(quota);
}

/**
 * POST /api/avatar/generate — 進化段階 1 つ分のアバター画像を生成する。
 * 全段階をまとめて生成するとタイムアウトしやすいので、クライアントから段階ごとに呼ぶ。
 * ログインが必要。本物の画像生成AIのときは、1人1日あたりの回数に上限がある（rateLimit.ts）。
 */
export async function POST(request: Request) {
  let reservedFor: string | null = null;
  try {
    const userId = await authorizedAIUser();
    if (!userId) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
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

    if (input.variant === "template-first" && !input.templateImage) {
      return NextResponse.json({ error: "テンプレート画像がありません" }, { status: 400 });
    }

    // 回数制限（入力が正しいと分かってから数える）
    if (isLimited()) {
      if (!reserveGeneration(userId)) {
        const { limit } = getRemainingGenerations(userId);
        return NextResponse.json(
          { error: `今日アバターを作れる回数（${limit}回）を使い切りました。明日の朝9時以降にもう一度お試しください。`, remaining: 0 },
          { status: 429 },
        );
      }
      reservedFor = userId;
    }

    const photo = input.referenceImage ?? null;
    // 渡す順番 = プロンプトの image 0, image 1, …（variant ごとに変わる）。顔のアップは最後に足す
    const referenceImages = orderReferenceImages(input.variant, {
      templateImage: input.templateImage ?? null,
      photo,
      baseImage: input.baseImage ?? null,
    });
    const closeupImageIndex =
      photo && input.faceCloseup && input.variant !== "template-first" ? referenceImages.length : undefined;
    if (closeupImageIndex !== undefined) referenceImages.push(input.faceCloseup!);
    const prompt = buildAvatarImagePrompt({
      stage,
      avatarConfig: input.avatarConfig,
      appearance: input.appearance,
      currentDescription: input.currentDescription,
      idealDescription: input.idealDescription,
      hasPhoto: photo !== null,
      hasBaseImage: photo !== null && input.baseImage != null && input.variant !== "template-first",
      variant: input.variant,
      closeupImageIndex,
    });

    const { imageDataUrl, provider } = await generateAvatarImage({
      prompt,
      referenceImages,
      stage,
      avatarConfig: input.avatarConfig,
    });

    const response: AvatarImageGenerateResponse = {
      stageId: stage.id,
      imageDataUrl,
      prompt,
      provider,
      ...(reservedFor ? { remaining: getRemainingGenerations(reservedFor).remaining } : {}),
    };
    return NextResponse.json(response);
  } catch (err) {
    // 失敗した回は数えない
    if (reservedFor) releaseGeneration(reservedFor);
    console.error("POST /api/avatar/generate error:", err);
    if (err instanceof AvatarImageUserError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json({ error: "アバター画像の生成に失敗しました" }, { status: 500 });
  }
}
