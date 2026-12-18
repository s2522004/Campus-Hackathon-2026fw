import { NextResponse, type NextRequest } from "next/server";
import { localDemo } from "@/lib/supabase/config";
import { landingPage } from "@/lib/supabase/authPolicy";
import { serverSession, verifiedUser, initializeAccount } from "@/lib/supabase/server";

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const login = pathname === "/login";
  const api = pathname.startsWith("/api/");
  if (pathname === "/auth/callback") return NextResponse.next();
  if (localDemo) return login || pathname === "/onboarding"
    ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();

  const { client, finish } = serverSession(request);
  const next = () => finish(NextResponse.next({ request: { headers: request.headers } }));
  const go = (path: string) => finish(NextResponse.redirect(new URL(path, request.url), 303));
  const reject = (status: 401 | 403 | 503, code: string, error: string) =>
    finish(NextResponse.json({ code, error }, { status }));
  if (!client) return api ? reject(503, "AUTH_CONFIG", "Supabaseの接続設定を確認してください。") : login ? next() : go("/login?error=config");
  if (login && searchParams.has("error")) return next();
  try {
    const user = await verifiedUser(client);
    if (!user) return api ? reject(401, "SESSION_REQUIRED", "ログインを確認できません。同じブラウザで /login を開いてください。") : login ? next() : go("/login");
    const { data, error } = await client.from("profiles").select("onboarding_completed,account_created_at")
      .eq("id", user.id).maybeSingle();
    if (error) throw new Error("PROFILE_UNAVAILABLE");
    // Also covers confirmed development email logins and pre-migration sessions.
    const completed = data?.account_created_at ? data.onboarding_completed === true : await initializeAccount(client);
    if (api) return completed ? next() : reject(403, "ONBOARDING_REQUIRED", "先に /onboarding で初期設定を完了してください。");
    if (login || (!completed && pathname !== "/onboarding") ||
        (completed && pathname === "/onboarding")) return go(landingPage(completed));
    return next();
  } catch {
    return api ? reject(503, "ACCOUNT_UNAVAILABLE", "アカウントの確認に失敗しました。通信と初期設定を確認してください。") : go("/login?error=setup");
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico$|avatar-templates/).*)"],
};
