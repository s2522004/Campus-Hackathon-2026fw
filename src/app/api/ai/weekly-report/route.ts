import { NextResponse } from "next/server";
import { weeklyInput } from "@/domain/progression/weeklyReport";
import { generateWeeklyReport } from "@/lib/ai/planner";
import { authorizeAI } from "@/lib/supabase/authorize";

export async function POST(request: Request) {
  if (!(await authorizeAI())) return NextResponse.json({}, { status: 401 });
  const parsed = weeklyInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({}, { status: 400 });
  return NextResponse.json(await generateWeeklyReport(parsed.data), { headers: { "Cache-Control": "no-store" } });
}
