import type { User } from "@supabase/supabase-js";

export const devEmailEnabled = process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_DEV_EMAIL === "1";

// For API requests, pass only the user returned by auth.getUser().
export function acceptsUser(user: Pick<User, "app_metadata" | "email_confirmed_at" | "is_anonymous"> | null) {
  if (!user || user.is_anonymous) return false;
  const provider = user.app_metadata.provider;
  return provider === "google" ||
    (devEmailEnabled && provider === "email" && Boolean(user.email_confirmed_at));
}

// All destinations are constants. OAuth input is never used as a destination.
export function landingPage(completed: boolean) {
  return completed ? "/" : "/onboarding";
}

export function callbackError(params: URLSearchParams) {
  if (params.has("error") || params.has("error_code")) return "/login?error=cancelled";
  if (params.getAll("code").length !== 1 || !params.get("code")?.trim()) return "/login?error=missing";
  return null;
}
