import { createClient } from "@supabase/supabase-js";
import { localDemo } from "./client";

export async function authorizeAI(request: Request) {
  if (localDemo) return true;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!url || !key || !token) return false;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.getUser(token);
  return !error && data.user?.app_metadata.provider === "google";
}
