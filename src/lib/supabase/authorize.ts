import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { config, localDemo } from "./config";
import { verifiedUser } from "./server";

export async function authorizeAI() {
  return (await authorizedAIUser()) !== null;
}

/**
 * AI を使ってよい人の ID（使えなければ null）。回数制限など「誰が使ったか」が必要なときに使う。
 * ログインなしの開発モードでは、全員を "local-demo" として扱う。
 */
export async function authorizedAIUser(): Promise<string | null> {
  if (localDemo) return "local-demo";
  if (!config) return null;
  const jar = await cookies();
  const client = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(changes) {
        for (const { name, value, options } of changes) jar.set(name, value, options);
      },
    },
  });
  return (await verifiedUser(client))?.id ?? null;
}
