import { createBrowserClient } from "@supabase/ssr";
import { config, localDemo } from "./config";

export { localDemo };

export function getSupabaseClient() {
  if (!config || localDemo || typeof window === "undefined") return null;
  // The callback route owns the PKCE exchange. Never exchange a second time here.
  return createBrowserClient(config.url, config.key, { auth: { detectSessionInUrl: false } });
}
