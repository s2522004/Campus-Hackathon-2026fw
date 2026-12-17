import { authorizeAI } from "@/lib/supabase/authorize";
import { NextResponse } from "next/server";
import { questionsRequestSchema } from "@/lib/ai/schemas";
import { generateFollowUpQuestions } from "@/lib/ai/planner";

export async function POST(request: Request) {
  try {
    if (!(await authorizeAI(request))) {
      return NextResponse.json({ error: "Googleログインが必要です" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = questionsRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "入力内容が正しくありません", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await generateFollowUpQuestions(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/ai/questions error:", err);
    return NextResponse.json(
      { error: "質問の生成に失敗しました" },
      { status: 500 }
    );
  }
}
