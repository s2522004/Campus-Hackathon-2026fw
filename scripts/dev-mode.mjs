import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const email = process.argv[2] === "email";
const video = process.argv[2] === "video";
const offline = process.argv[2] === "offline";
const demo = offline || process.argv[2] === "demo";
const avatar = !email && !demo && !video;
const result = spawnSync(process.execPath, [next, "dev", "-H", avatar ? "127.0.0.1" : "localhost", "-p", avatar ? "3100" : offline ? "3200" : "3000"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_AVATAR_DEMO: avatar ? "1" : "0",
    NEXT_PUBLIC_VIDEO_DEMO: offline ? "1" : "0",
    NEXT_PUBLIC_LOCAL_DEMO: demo ? "1" : "0",
    NEXT_PUBLIC_DEV_EMAIL: email ? "1" : "0",
    // Real recordings use the same server-side provider settings as normal login.
    ...(!video && { AVATAR_IMAGE_PROVIDER: "local-mock" }),
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
