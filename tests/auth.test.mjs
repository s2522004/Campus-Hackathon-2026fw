import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

for (const [mode, flag, expected] of [["development","1",true],["development","0",false],["production","1",false]]) {
  test(`認証ポリシー ${mode} / DEV_EMAIL=${flag}`, () => {
    const response = execFileSync(process.execPath, ["-e", `
      const { acceptsUser } = require("./out/tests/lib/supabase/authPolicy.js");
      const user = { app_metadata: { provider: "email" }, email_confirmed_at: "2026-12-17" };
      console.log(JSON.stringify([null, user, {...user, is_anonymous:true},
        {...user, email_confirmed_at:undefined}, {app_metadata:{provider:"google"}},
        {app_metadata:{provider:"other"}}].map(acceptsUser)));
    `], { env: { NODE_ENV: mode, NEXT_PUBLIC_DEV_EMAIL: flag } });
    assert.deepEqual(JSON.parse(response), [false, expected, false, false, true, false]);
  });
}

test("AUTH-14/15/16/20 コールバックと初期設定の遷移先は固定", async () => {
  const { callbackError, landingPage } = await import("../out/tests/lib/supabase/authPolicy.js");
  const next = "next=https://example.invalid";
  assert.equal(callbackError(new URLSearchParams(next)), "/login?error=missing");
  assert.equal(callbackError(new URLSearchParams("code=x&code=y")), "/login?error=missing");
  assert.equal(callbackError(new URLSearchParams("error=access_denied&" + next)), "/login?error=cancelled");
  assert.equal(callbackError(new URLSearchParams("code=x&" + next)), null);
  assert.equal(landingPage(false), "/onboarding");
  assert.equal(landingPage(true), "/");
});
