import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let cachedClient: SupabaseClient | null = null;

/**
 * 環境変数が設定されている場合のみ Supabase クライアントを返す。
 * 未設定の場合は null を返し、ローカル永続化モードへフォールバックする。
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (localDemo || !supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, { auth: { flowType: "pkce" } });
  }
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export const localDemo = process.env.NODE_ENV === "development" &&
  (process.env.NEXT_PUBLIC_AVATAR_DEMO === "1" || (!supabaseUrl && !supabaseAnonKey));

export async function aiHeaders() {
  const session = (await getSupabaseClient()?.auth.getSession())?.data.session;
  const headers = new Headers({ "Content-Type": "application/json" });
  if (session) headers.set("Authorization", "Bearer " + session.access_token);
  return headers;
}
