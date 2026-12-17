import { NextResponse, type NextRequest } from "next/server";
import { callbackError, landingPage } from "@/lib/supabase/authPolicy";
import { initializeAccount, serverSession, verifiedUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { client, finish } = serverSession(request);
  const go = (path: string) => finish(NextResponse.redirect(new URL(path, request.url), 303));
  const params = request.nextUrl.searchParams;
  const failure = callbackError(params);
  if (failure) return go(failure);
  if (!client) return go("/login?error=config");
  try {
    const { error } = await client.auth.exchangeCodeForSession(params.get("code")!);
    if (error || !(await verifiedUser(client))) return go("/login?error=auth");
  } catch {
    return go("/login?error=auth");
  }
  try {
    return go(landingPage(await initializeAccount(client)));
  } catch {
    return go("/login?error=setup");
  }
}
