import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { config } from "./config";
import { acceptsUser } from "./authPolicy";

// One client per request. Forward refreshed cookies both to Next and to the browser,
// including on redirects and errors. Never cache a response that sets auth cookies.
export function serverSession(request: NextRequest) {
  const pending = new NextResponse();
  const client = config && createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const { name, value, options } of changes) {
          request.cookies.set(name, value);
          pending.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) pending.headers.set(key, value);
      },
    },
  });
  function finish(response: NextResponse) {
    for (const cookie of pending.cookies.getAll()) response.cookies.set(cookie);
    for (const name of ["cache-control", "expires", "pragma"]) {
      const value = pending.headers.get(name);
      if (value) response.headers.set(name, value);
    }
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  return { client, finish };
}

export async function verifiedUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  return !error && acceptsUser(data.user) ? data.user : null;
}

export async function initializeAccount(client: SupabaseClient) {
  const { data, error } = await client.rpc("initialize_account");
  if (error || typeof data !== "boolean") throw new Error("ACCOUNT_SETUP_FAILED");
  return data;
}
