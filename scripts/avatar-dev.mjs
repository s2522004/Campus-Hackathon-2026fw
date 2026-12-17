import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const result = spawnSync(process.execPath, [next, "dev", "-H", "127.0.0.1", "-p", "3100"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_AVATAR_DEMO: "1", AVATAR_IMAGE_PROVIDER: "local-mock" },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
