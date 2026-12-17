import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { config, localDemo } from "./config";
import { verifiedUser } from "./server";

export async function authorizeAI() {
  if (localDemo) return true;
  if (!config) return false;
  const jar = await cookies();
  const client = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(changes) {
        for (const { name, value, options } of changes) jar.set(name, value, options);
      },
    },
  });
  return Boolean(await verifiedUser(client));
}
