import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({}, { status: 404 });
}

/* 審査版では自由相談を停止
import { coachInput } from "@/lib/ai/coach";
import { generateCoach } from "@/lib/ai/planner";
import { authorizeAI } from "@/lib/supabase/authorize";

export async function POST(request: Request) {
  if (!(await authorizeAI())) return NextResponse.json({}, { status: 401 });
  const parsed = coachInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({}, { status: 400 });
  return NextResponse.json(await generateCoach(parsed.data), { headers: { "Cache-Control": "no-store" } });
}
*/
