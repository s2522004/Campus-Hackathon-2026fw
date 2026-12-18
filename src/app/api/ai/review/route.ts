import { NextResponse } from "next/server";
import { reviewInput } from "@/domain/tasks/review";
import { generateReview } from "@/lib/ai/planner";
import { authorizeAI } from "@/lib/supabase/authorize";

export async function POST(request: Request) {
  if (!(await authorizeAI())) return NextResponse.json({}, { status: 401 });
  const parsed = reviewInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({}, { status: 400 });
  return NextResponse.json(await generateReview(parsed.data), { headers: { "Cache-Control": "no-store" } });
}
