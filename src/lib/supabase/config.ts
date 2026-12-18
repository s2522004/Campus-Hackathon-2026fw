import { devEmailEnabled } from "./authPolicy";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function validPublicKey(value: string) {
  if (value.startsWith("sb_publishable_")) return true;
  try {
    const payload = value.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "anon";
  } catch {
    return false;
  }
}

export const config = url && key && validPublicKey(key) && /^https?:\/\/[^/?#]+\/?$/.test(url)
  ? { url, key } : null;

// Only an explicit local demo bypasses authentication.
export const localDemo = process.env.NODE_ENV === "development" &&
  !devEmailEnabled && (process.env.NEXT_PUBLIC_AVATAR_DEMO === "1" || process.env.NEXT_PUBLIC_LOCAL_DEMO === "1");

// Fictional props for the local recording. Never sent to Supabase.
export const videoDemo = process.env.NODE_ENV === "development" && localDemo &&
  process.env.NEXT_PUBLIC_VIDEO_DEMO === "1"
  ? { email: "demo@example.com", password: "GoalDemo2026!" }
  : null;
